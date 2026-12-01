import pytest
import respx
import httpx
from httpx import AsyncClient, Response
from app.core.config import settings
from app.modules.setup_agent.orchestrator import SetupAgentOrchestrator
from app.modules.setup_agent.schemas import SetupAgentRequest, ExecutePlanRequest, AgentExecutionPlan, AgentPlanStep


@pytest.mark.asyncio
async def test_setup_agent_generate_plan_api(async_client: AsyncClient):
    """Verifies that the /setup-agent/plan endpoint synthesizes a valid 4-step execution plan."""
    payload = {
        "prompt": "Launch a 8-week Fullstack AI Engineer Bootcamp with hands-on projects for $149",
        "institution_id": "inst-test-456",
        "execute_immediately": False,
    }
    response = await async_client.post("/api/v1/ai/setup-agent/plan", json=payload)
    assert response.status_code == 200

    data = response.json()
    assert data["success"] is True
    plan = data["data"]
    assert "Fullstack Ai Engineer" in plan["title"] or "Bootcamp" in plan["title"]
    assert len(plan["steps"]) >= 4

    step_actions = [s["action"] for s in plan["steps"]]
    assert "PROVISION_COURSE" in step_actions
    assert "PROVISION_COMMUNITY" in step_actions
    assert "SCHEDULE_LIVE" in step_actions
    assert "GENERATE_QUIZ" in step_actions

    course_step = next(s for s in plan["steps"] if s["action"] == "PROVISION_COURSE")
    assert course_step["parameters"]["weeks_count"] == 8
    assert course_step["parameters"]["price"] == 149.0
    assert course_step["parameters"]["institution_id"] == "inst-test-456"


@respx.mock
@pytest.mark.asyncio
async def test_setup_agent_generate_and_execute_success(async_client: AsyncClient):
    """Verifies end-to-end execution when downstream services successfully provision resources."""
    respx.post(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        return_value=Response(201, json={"success": True, "data": {"id": "real-course-123"}})
    )
    respx.post(f"{settings.SERVER_SERVICE_URL}/api/v1/community/channels").mock(
        return_value=Response(201, json={"success": True, "data": {"id": "real-chan-456"}})
    )
    respx.post(f"{settings.LIVE_SERVICE_URL}/api/v1/live/classrooms").mock(
        return_value=Response(201, json={"success": True, "data": {"id": "real-live-789"}})
    )

    payload = {
        "prompt": "Create a 4-week Python Data Science Mastery course for $79",
        "institution_id": "inst-ds-789",
        "execute_immediately": True,
    }
    response = await async_client.post("/api/v1/ai/setup-agent/generate-and-execute", json=payload)
    assert response.status_code == 200

    data = response.json()
    assert data["success"] is True
    result = data["data"]
    assert result["success"] is True
    assert result["created_entities"]["course_id"] == "real-course-123"
    assert "real-chan-456" in result["created_entities"]["channel_ids"]
    assert result["created_entities"]["classroom_id"] == "real-live-789"
    assert "quiz" in result["created_entities"]

    plan = result["plan"]
    for step in plan["steps"]:
        assert step["status"] == "COMPLETED"


@respx.mock
@pytest.mark.asyncio
async def test_setup_agent_execute_prebuilt_plan_api(async_client: AsyncClient):
    """Verifies executing an explicit, reviewed plan with successful downstream responses."""
    respx.post(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        return_value=Response(201, json={"success": True, "data": {"id": "rust-course-999"}})
    )

    plan = {
        "title": "Custom Rust Systems Academy",
        "summary": "Rust programming masterclass",
        "estimated_steps": 2,
        "steps": [
            {
                "step_id": "step_1_course",
                "action": "PROVISION_COURSE",
                "target_service": "server-service",
                "title": "Provision Rust Course",
                "description": "Create course entry",
                "parameters": {
                    "title": "Rust Systems Programming",
                    "slug": "rust-systems-101",
                    "price": 99.0,
                    "level": "ADVANCED",
                },
                "status": "PENDING",
            },
            {
                "step_id": "step_2_quiz",
                "action": "GENERATE_QUIZ",
                "target_service": "ai-service",
                "title": "Synthesize Rust Assessment",
                "description": "Rust memory safety quiz",
                "parameters": {
                    "topic": "Rust Ownership and Borrowing",
                    "question_count": 3,
                    "difficulty": "HARD",
                },
                "status": "PENDING",
            },
        ],
    }
    payload = {
        "plan": plan,
        "institution_id": "inst-rust-1",
    }
    response = await async_client.post("/api/v1/ai/setup-agent/execute", json=payload)
    assert response.status_code == 200

    data = response.json()
    assert data["success"] is True
    result = data["data"]
    assert result["success"] is True
    assert result["created_entities"]["course_id"] == "rust-course-999"
    assert "quiz" in result["created_entities"]


@respx.mock
@pytest.mark.asyncio
async def test_setup_agent_partial_failure_honest_reporting(async_client: AsyncClient):
    """Verifies that when some services fail, errors are honestly reported and partial entities tracked without fake UUIDs."""
    # Course succeeds
    respx.post(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        return_value=Response(201, json={"success": True, "data": {"id": "real-course-123"}})
    )
    # Community fails with HTTP 500
    respx.post(f"{settings.SERVER_SERVICE_URL}/api/v1/community/channels").mock(
        return_value=Response(500, text="Internal Database Lockout")
    )
    # Live service fails with connection timeout
    respx.post(f"{settings.LIVE_SERVICE_URL}/api/v1/live/classrooms").mock(
        side_effect=httpx.TimeoutException("Connection timed out to live-service")
    )

    payload = {
        "prompt": "Create a 4-week Python Data Science Mastery course for $79",
        "institution_id": "inst-ds-789",
        "execute_immediately": True,
    }
    response = await async_client.post("/api/v1/ai/setup-agent/generate-and-execute", json=payload)
    assert response.status_code == 200
    result = response.json()["data"]

    # Overall success MUST be False on partial failure
    assert result["success"] is False
    assert "partial completion" in result["message"].lower()

    # Entities: course_id is real, channel_ids and classroom_id are NOT fabricated
    assert result["created_entities"]["course_id"] == "real-course-123"
    assert "classroom_id" not in result["created_entities"]
    assert "quiz" in result["created_entities"]

    steps = {s["action"]: s for s in result["plan"]["steps"]}
    assert steps["PROVISION_COURSE"]["status"] == "COMPLETED"
    assert steps["PROVISION_COMMUNITY"]["status"] == "FAILED"
    assert "Failed to provision" in steps["PROVISION_COMMUNITY"]["error"]
    assert steps["SCHEDULE_LIVE"]["status"] == "FAILED"
    assert "timed out" in steps["SCHEDULE_LIVE"]["error"].lower()
    assert steps["GENERATE_QUIZ"]["status"] == "COMPLETED"


@respx.mock
@pytest.mark.asyncio
async def test_setup_agent_upstream_http_error():
    """Verifies that 400 Bad Request from upstream marks the step FAILED and does not fabricate a course ID."""
    orchestrator = SetupAgentOrchestrator()
    respx.post(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        return_value=Response(400, json={"message": "Course slug already exists"})
    )

    plan = await orchestrator.generate_plan("Launch a 2-week Rust crash course for $49")
    resp = await orchestrator.execute_plan(plan)

    assert resp.success is False
    assert "course_id" not in resp.created_entities
    course_step = next(s for s in resp.plan.steps if s.action == "PROVISION_COURSE")
    assert course_step.status == "FAILED"
    assert "400" in course_step.error


@respx.mock
@pytest.mark.asyncio
async def test_setup_agent_upstream_connection_failure():
    """Verifies that connection refusal to downstream marks step FAILED without fabricating IDs."""
    orchestrator = SetupAgentOrchestrator()
    respx.post(f"{settings.SERVER_SERVICE_URL}/api/v1/courses").mock(
        side_effect=httpx.ConnectError("Connection refused on port 8000")
    )

    plan = await orchestrator.generate_plan("Launch a 3-week Go Systems Bootcamp for $120")
    resp = await orchestrator.execute_plan(plan)

    assert resp.success is False
    assert "course_id" not in resp.created_entities
    course_step = next(s for s in resp.plan.steps if s.action == "PROVISION_COURSE")
    assert course_step.status == "FAILED"
    assert "Connection refused" in course_step.error


@pytest.mark.asyncio
async def test_setup_agent_generate_plan_accepts_system_prompt():
    """All BaseLLMProvider implementations accept system_prompt without TypeError."""
    import json
    from unittest.mock import AsyncMock
    from app.providers.mock import MockLLMProvider

    provider = MockLLMProvider()
    llm_plan = {
        "title": "LLM Synthesized Bootcamp",
        "estimated_duration_seconds": 3,
        "steps": [
            {
                "step_id": "step_1",
                "action": "PROVISION_COURSE",
                "title": "Create Bootcamp Course",
                "description": "Provisions course via LLM plan",
                "payload": {"title": "LLM Bootcamp", "price": 99},
                "depends_on": [],
            }
        ],
    }
    provider.generate_text = AsyncMock(wraps=provider.generate_text, return_value=json.dumps(llm_plan))

    orchestrator = SetupAgentOrchestrator()
    orchestrator.ai_provider = provider
    plan = await orchestrator.generate_plan("Create LLM Bootcamp", institution_id="inst-1")

    provider.generate_text.assert_awaited_once()
    assert provider.generate_text.call_args.kwargs.get("system_prompt")
    assert plan.title == "LLM Synthesized Bootcamp"
    assert len(plan.steps) == 1

