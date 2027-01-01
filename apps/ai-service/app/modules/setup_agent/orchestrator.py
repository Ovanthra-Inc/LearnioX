import asyncio
import logging
import re
import time
import uuid
from typing import Any, Dict, List, Optional
import httpx

from app.core.config import settings
from app.core.http_client import get_http_client
from app.core.redis_client import get_redis_client
from app.modules.assessments.schemas import DifficultyLevel, GenerateAssessmentRequest
from app.modules.assessments.service import assessment_module_service
from app.modules.assessments.types import AssessmentType
from app.modules.setup_agent.schemas import (
    AgentExecutionPlan,
    AgentPlanStep,
    SetupAgentResponse,
)
from app.modules.setup_agent.tools import SETUP_AGENT_SYSTEM_PROMPT, parse_llm_plan_json
from app.providers import get_llm_provider

logger = logging.getLogger("ai-service.setup_agent")


class InterServiceCircuitBreaker:
    """
    Guards downstream microservices from cascading failures during multi-step Saga execution.
    Shares open/failure state via Redis across workers with in-memory fallback.
    """
    def __init__(self, failure_threshold: int = 5, recovery_timeout: float = 30.0):
        self.failure_threshold = failure_threshold
        self.recovery_timeout = recovery_timeout
        self.failures_by_service: Dict[str, int] = {}
        self.tripped_at: Dict[str, float] = {}

    def is_tripped(self, service: str) -> bool:
        r = get_redis_client()
        if r is not None:
            try:
                if r.get(f"ai:cb:{service}:tripped"):
                    return True
                return False
            except Exception:
                pass

        opened_at = self.tripped_at.get(service)
        if opened_at is None:
            return False
        if (time.monotonic() - opened_at) >= self.recovery_timeout:
            # Allow one HALF_OPEN probe; subsequent failure re-opens immediately
            del self.tripped_at[service]
            self.failures_by_service[service] = max(0, self.failure_threshold - 1)
            return False
        return True

    def record_success(self, service: str):
        self.failures_by_service[service] = 0
        self.tripped_at.pop(service, None)
        r = get_redis_client()
        if r is not None:
            try:
                r.delete(f"ai:cb:{service}:failures", f"ai:cb:{service}:tripped")
            except Exception:
                pass

    def record_failure(self, service: str):
        r = get_redis_client()
        if r is not None:
            try:
                fail_key = f"ai:cb:{service}:failures"
                count = int(r.incr(fail_key))
                if count == 1:
                    r.expire(fail_key, max(60, int(self.recovery_timeout * 2)))
                if count >= self.failure_threshold:
                    r.setex(f"ai:cb:{service}:tripped", max(1, int(self.recovery_timeout)), "1")
                return
            except Exception:
                pass

        count = self.failures_by_service.get(service, 0) + 1
        self.failures_by_service[service] = count
        if count >= self.failure_threshold:
            self.tripped_at[service] = time.monotonic()


class SetupAgentOrchestrator:
    def __init__(self):
        self.ai_provider = get_llm_provider()
        self.assessment_service = assessment_module_service
        self.circuit_breaker = InterServiceCircuitBreaker(failure_threshold=3)


    async def generate_plan(self, prompt: str, institution_id: Optional[str] = None) -> AgentExecutionPlan:
        """
        Uses LLM (Azure OpenAI / Gemini) to compile a natural language prompt
        into a deterministic, dependency-ordered AgentExecutionPlan.
        Falls back cleanly to an intelligent rule-based planner if offline.
        """
        prompt_clean = prompt.strip()
        user_msg = f"Creator Request:\n\"{prompt_clean}\"\nInstitution ID: {institution_id or 'default-inst'}"

        try:
            raw_plan_text = await self.ai_provider.generate_text(
                system_prompt=SETUP_AGENT_SYSTEM_PROMPT,
                prompt=user_msg,
                temperature=0.2,
                max_tokens=2048,
            )
            parsed = parse_llm_plan_json(raw_plan_text)
            steps = [
                AgentPlanStep(
                    step_id=s.get("step_id", f"step_{i+1}"),
                    action=s.get("action", "PROVISION_COURSE"),
                    target_service=s.get("target_service", "server-service"),
                    title=s.get("title", f"Step {i+1}"),
                    description=s.get("description", ""),
                    parameters=s.get("parameters", {}),
                    status="PENDING",
                )
                for i, s in enumerate(parsed.get("steps", []))
            ]
            return AgentExecutionPlan(
                title=parsed.get("title", "Turnkey Coaching Academy"),
                summary=parsed.get("summary", "Complete course, community, live batch, and assessment stack."),
                estimated_steps=len(steps),
                steps=steps,
            )
        except Exception as e:
            logger.warning(f"LLM plan generation failed or offline ({e}); using deterministic planner fallback.")
            return self._build_deterministic_plan(prompt_clean, institution_id)

    def _build_deterministic_plan(self, prompt: str, institution_id: Optional[str]) -> AgentExecutionPlan:
        """Extracts key entities (weeks, price, topic) and builds a valid plan deterministically."""
        # Extract title/topic
        topic_match = re.search(r"(?:setup|create|build|launch)\s+(?:a\s+)?([0-9\-\w\s]+?)(?:bootcamp|course|class|masterclass|program|for|\.|$)", prompt, re.IGNORECASE)
        topic = topic_match.group(1).strip() if topic_match else "Modern Web & AI Engineering"
        title = f"{topic.title()} Accelerator"

        # Extract weeks
        weeks_match = re.search(r"(\d+)[\s-]*(?:week|wk)", prompt, re.IGNORECASE)
        weeks = int(weeks_match.group(1)) if weeks_match else 6

        # Extract price
        price_match = re.search(r"\$(\d+)|(\d+)\s*(?:dollars|usd)", prompt, re.IGNORECASE)
        price = float(price_match.group(1) or price_match.group(2)) if price_match else 99.0

        slug = "".join(c if c.isalnum() else "-" for c in title.lower()).strip("-")
        slug = f"{slug}-{uuid.uuid4().hex[:4]}"

        steps = [
            AgentPlanStep(
                step_id="step_1_course",
                action="PROVISION_COURSE",
                target_service="server-service",
                title=f"1. Provision Course: {title}",
                description=f"Creates {weeks}-week published course with pricing (${price}) and curriculum structure.",
                parameters={
                    "title": title,
                    "slug": slug,
                    "description": f"Comprehensive {weeks}-week {title} program with hands-on projects and certification.",
                    "price": price,
                    "currency": "USD",
                    "level": "INTERMEDIATE",
                    "weeks_count": weeks,
                    "institution_id": institution_id,
                },
                status="PENDING",
            ),
            AgentPlanStep(
                step_id="step_2_community",
                action="PROVISION_COMMUNITY",
                target_service="server-service",
                title="2. Provision Community & Doubt Desks",
                description="Creates discussion channels, peer study group, and TA debugging desks.",
                parameters={
                    "institution_id": institution_id,
                    "channels": [
                        {"title": f"#{slug}-discussions", "type": "COURSE_CHANNEL", "is_public": True},
                        {"title": "#doubt-desk-qna", "type": "DOUBT_SOLVING", "is_public": True},
                        {"title": "#announcements", "type": "ANNOUNCEMENT_ONLY", "is_public": True},
                    ],
                },
                status="PENDING",
            ),
            AgentPlanStep(
                step_id="step_3_live",
                action="SCHEDULE_LIVE",
                target_service="live-service",
                title="3. Schedule Weekly Live WebRTC Classroom Batches",
                description="Schedules recurring virtual interactive classroom sessions with whiteboard sync.",
                parameters={
                    "title": f"{title} - Weekly Live Masterclass",
                    "duration_minutes": 90,
                },
                status="PENDING",
            ),
            AgentPlanStep(
                step_id="step_4_quiz",
                action="GENERATE_QUIZ",
                target_service="ai-service",
                title="4. Generate AI Entry Assessment",
                description="Synthesizes 5 auto-graded multiple-choice questions with answer rubrics.",
                parameters={
                    "topic": topic,
                    "question_count": 5,
                    "difficulty": "MEDIUM",
                },
                status="PENDING",
            ),
        ]

        return AgentExecutionPlan(
            title=title,
            summary=f"Automated {weeks}-week coaching academy with course CMS, community channels, live WebRTC classroom, and AI assessment.",
            estimated_steps=len(steps),
            steps=steps,
        )

    async def _post_with_retry(
        self,
        client: httpx.AsyncClient,
        url: str,
        json_data: Dict[str, Any],
        headers: Dict[str, str],
        max_retries: int = 2,
    ) -> httpx.Response:
        """
        Executes an HTTP POST with bounded retries for transient connection errors and 5xx responses.
        Monitored by InterServiceCircuitBreaker to guard against cascading timeouts.
        """
        service = "server-service" if "server-service" in url else ("live-service" if "live-service" in url else "unknown")
        if self.circuit_breaker.is_tripped(service):
            raise RuntimeError(f"Downstream {service} circuit breaker is OPEN due to repeated failures.")

        last_exception = None
        for attempt in range(max_retries + 1):
            try:
                res = await client.post(url, json=json_data, headers=headers)
                if res.status_code < 500:
                    self.circuit_breaker.record_success(service)
                    return res
                self.circuit_breaker.record_failure(service)
                if attempt < max_retries:
                    await asyncio.sleep(0.1 * (2 ** attempt))
                    continue
                return res
            except (httpx.ConnectError, httpx.TimeoutException) as exc:
                self.circuit_breaker.record_failure(service)
                last_exception = exc
                if attempt < max_retries:
                    await asyncio.sleep(0.1 * (2 ** attempt))
                    continue
        if last_exception:
            raise last_exception
        return res

    async def execute_plan(
        self,
        plan: AgentExecutionPlan,
        creator_id: Optional[str] = None,
        auth_token: Optional[str] = None,
        request_id: Optional[str] = None,
        institution_id: Optional[str] = None,
    ) -> SetupAgentResponse:
        """
        Executes each step in the plan via asynchronous inter-service HTTP calls.
        Maintains honest status tracking, bounded retries, and avoids fabricating success on failure.
        """
        start_time = time.time()
        created_entities: Dict[str, Any] = {}
        headers = {
            "Content-Type": "application/json",
            "X-Request-ID": request_id or str(uuid.uuid4()),
        }
        if auth_token:
            headers["Authorization"] = f"Bearer {auth_token}"
        if creator_id:
            headers["X-User-ID"] = str(creator_id)
        if institution_id:
            headers["X-Institution-ID"] = str(institution_id)
        if settings.INTERNAL_API_KEY:
            headers["X-Internal-Key"] = settings.INTERNAL_API_KEY

        client = get_http_client()
        for step in plan.steps:
            step.status = "RUNNING"
            step.error = None
            try:
                # ── Step 1: Provision Course ───────────────────────────────
                if step.action == "PROVISION_COURSE":
                    target_inst_id = step.parameters.get("institution_id") or institution_id
                    price_val = step.parameters.get("price", 0.0)
                    payload = {
                        "title": step.parameters["title"],
                        "slug": step.parameters["slug"],
                        "description": step.parameters.get("description", ""),
                        "price": price_val,
                        "access_type": step.parameters.get(
                            "access_type", "PAID" if float(price_val or 0) > 0 else "FREE"
                        ),
                        "level": step.parameters.get("level", "BEGINNER"),
                        "institution_id": target_inst_id,
                    }
                    try:
                        res = await self._post_with_retry(
                            client,
                            f"{settings.SERVER_SERVICE_URL}/api/v1/courses",
                            json_data=payload,
                            headers=headers,
                        )
                        if res.status_code in (200, 201):
                            data = res.json().get("data", {})
                            course_id = data.get("id")
                            if course_id:
                                step.status = "COMPLETED"
                                step.result = {"course_id": course_id, "title": payload["title"]}
                                created_entities["course_id"] = course_id
                            else:
                                step.status = "FAILED"
                                step.error = "Upstream server-service response missing course id."
                        else:
                            step.status = "FAILED"
                            step.error = f"server-service returned HTTP {res.status_code}: {res.text[:200]}"
                    except Exception as conn_err:
                        step.status = "FAILED"
                        step.error = f"Failed to connect to server-service: {str(conn_err)}"

                # ── Step 2: Provision Community ───────────────────────────
                elif step.action == "PROVISION_COMMUNITY":
                    channel_ids = []
                    failed_channels = []
                    for ch in step.parameters.get("channels", []):
                        ch_payload = {
                            "title": ch["title"],
                            "type": ch.get("type", "COURSE_CHANNEL"),
                            "is_public": ch.get("is_public", True),
                            "course_id": created_entities.get("course_id"),
                            "institution_id": step.parameters.get("institution_id") or institution_id,
                        }
                        try:
                            res = await self._post_with_retry(
                                client,
                                f"{settings.SERVER_SERVICE_URL}/api/v1/community/channels",
                                json_data=ch_payload,
                                headers=headers,
                            )
                            if res.status_code in (200, 201):
                                cdata = res.json().get("data", {})
                                cid = cdata.get("id")
                                if cid:
                                    channel_ids.append(cid)
                                else:
                                    failed_channels.append(ch["title"])
                            else:
                                failed_channels.append(ch["title"])
                        except Exception:
                            failed_channels.append(ch["title"])

                    if channel_ids:
                        created_entities["channel_ids"] = channel_ids

                    if not failed_channels and channel_ids:
                        step.status = "COMPLETED"
                        step.result = {"channel_ids": channel_ids, "count": len(channel_ids)}
                    else:
                        step.status = "FAILED"
                        step.error = f"Failed to provision {len(failed_channels)} channel(s): {', '.join(failed_channels)}"
                        if channel_ids:
                            step.result = {"partial_channel_ids": channel_ids, "count": len(channel_ids)}

                # ── Step 3: Schedule Live Classroom ────────────────────────
                elif step.action == "SCHEDULE_LIVE":
                    live_payload = {
                        "institution_id": step.parameters.get("institution_id") or institution_id,
                        "title": step.parameters["title"],
                        "course_id": created_entities.get("course_id"),
                        "duration_minutes": step.parameters.get("duration_minutes", 90),
                    }
                    try:
                        res = await self._post_with_retry(
                            client,
                            f"{settings.LIVE_SERVICE_URL}/api/v1/live/classrooms",
                            json_data=live_payload,
                            headers=headers,
                        )
                        if res.status_code in (200, 201):
                            ldata = res.json().get("data", {})
                            classroom_id = ldata.get("id")
                            if classroom_id:
                                step.status = "COMPLETED"
                                step.result = {"classroom_id": classroom_id}
                                created_entities["classroom_id"] = classroom_id
                            else:
                                step.status = "FAILED"
                                step.error = "Upstream live-service response missing classroom id."
                        else:
                            step.status = "FAILED"
                            step.error = f"live-service returned HTTP {res.status_code}: {res.text[:200]}"
                    except Exception as e:
                        step.status = "FAILED"
                        step.error = f"Failed to connect to live-service: {str(e)}"

                # ── Step 4: Generate AI Assessment ─────────────────────────
                elif step.action == "GENERATE_QUIZ":
                    diff_raw = str(step.parameters.get("difficulty", "MEDIUM")).upper()
                    diff_level = DifficultyLevel.MEDIUM
                    if diff_raw in DifficultyLevel.__members__:
                        diff_level = DifficultyLevel[diff_raw]

                    req = GenerateAssessmentRequest(
                        assessment_type=AssessmentType.MCQ,
                        topic=step.parameters.get("topic", "Computer Science"),
                        count=int(step.parameters.get("question_count", 5)),
                        difficulty=diff_level,
                    )
                    quiz_data = await self.assessment_service.generate_assessments(req)
                    quiz_id = str(uuid.uuid4())
                    step.status = "COMPLETED"
                    step.result = {
                        "quiz_id": quiz_id,
                        "question_count": len(quiz_data.items),
                        "sample_question": quiz_data.items[0].title if quiz_data.items else None,
                    }
                    created_entities["quiz"] = step.result

                else:
                    step.status = "SKIPPED"

            except Exception as step_err:
                logger.error(f"Setup Agent step {step.step_id} failed: {step_err}")
                step.status = "FAILED"
                step.error = str(step_err)

        duration_ms = round((time.time() - start_time) * 1000, 2)
        completed_count = sum(1 for s in plan.steps if s.status == "COMPLETED")
        all_ok = completed_count == len(plan.steps)

        if all_ok:
            message = "Coaching academy provisioned successfully!"
        elif completed_count > 0:
            failed_steps = [s.step_id for s in plan.steps if s.status == "FAILED"]
            message = f"Academy provisioned with partial completion ({completed_count}/{len(plan.steps)} steps succeeded). Failed steps: {', '.join(failed_steps)}"
        else:
            message = "Academy provisioning failed; downstream services were unreachable or returned errors."

        return SetupAgentResponse(
            success=all_ok,
            message=message,
            plan=plan,
            created_entities=created_entities,
            execution_duration_ms=duration_ms,
        )
