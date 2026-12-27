import asyncio
import json
import logging
import re
from typing import Optional

from app.core.config import settings
from app.modules.tutor.prompts import build_tutor_system_prompt, retrieve_materials
from app.modules.tutor.schemas import DoubtQueryRequest, TutorAnswerResponse
from app.providers import get_llm_provider
from app.providers.base import BaseLLMProvider

logger = logging.getLogger("learniox.ai.modules.tutor.service")


class TutorModuleService:
    def __init__(self, provider: Optional[BaseLLMProvider] = None):
        self._provider = provider or get_llm_provider()

    async def answer_doubt(self, req: DoubtQueryRequest) -> TutorAnswerResponse:
        materials = retrieve_materials(req)
        unavailable = TutorAnswerResponse(
            doubt_id=req.doubt_id,
            answer="I cannot find enough supporting course material to answer this question. Try a more specific question or ask your instructor.",
            confidence=0,
        )
        if not materials:
            return unavailable
        if not self._provider.is_configured or self._provider.provider_name == "mock":
            return unavailable.model_copy(update={"answer": "The AI tutor is currently unavailable. Please try again later."})
        try:
            data = await asyncio.wait_for(
                self._provider.generate_json(build_tutor_system_prompt(req, materials)),
                timeout=settings.AI_STREAMING_TIMEOUT_SECONDS,
            )
            source_ids = data.get("source_ids", [])
            used = [m for m in materials if m.id in source_ids]
            answer = data.get("answer")
            if not isinstance(answer, str) or not answer.strip() or not used:
                return unavailable
            source_text = " ".join(m.text for m in used)
            answer = re.sub(
                r"\[\d{1,3}:\d{2}(?::\d{2})?\]",
                lambda match: match.group() if match.group().strip("[]") in source_text else "",
                answer,
            )
            return TutorAnswerResponse(
                doubt_id=req.doubt_id,
                answer=answer,
                confidence=max(0, min(1, float(data.get("confidence", 0)))),
                suggested_followups=[s for s in data.get("suggested_followups", []) if isinstance(s, str)][:3],
                citations=list(dict.fromkeys(m.title for m in used)),
            )
        except Exception as exc:
            logger.warning("Tutor generation failed: %s", type(exc).__name__)
            return unavailable.model_copy(update={"answer": "The AI tutor is currently unavailable. Please try again later."})

    async def stream_doubt(self, req: DoubtQueryRequest):
        result = await self.answer_doubt(req)
        for word in re.findall(r"\S+\s*", result.answer):
            yield f"data: {json.dumps({'type': 'token', 'content': word})}\n\n"
        yield f"data: {json.dumps({'type': 'done', 'confidence': result.confidence, 'citations': result.citations, 'suggested_followups': result.suggested_followups})}\n\n"


tutor_module_service = TutorModuleService()
