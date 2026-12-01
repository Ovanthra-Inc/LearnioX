from fastapi import APIRouter, Request, status
from fastapi.responses import StreamingResponse
from app.schemas.response import APIResponse
from app.modules.tutor.schemas import DoubtQueryRequest, TutorAnswerResponse
from app.modules.tutor.service import tutor_module_service

router = APIRouter(prefix="/tutor", tags=["AI Tutor & Doubt Resolver"])


@router.post(
    "/ask/stream",
    summary="Ask In-Classroom AI Tutor with Real-Time SSE Token Streaming",
)
async def ask_tutor_stream(request: DoubtQueryRequest, http_request: Request):
    """
    Evaluates student questions using course lecture context and streams
    the response tokens in real-time via Server-Sent Events (SSE).
    """
    async def _disconnect_aware_stream():
        async for chunk in tutor_module_service.stream_doubt(request):
            if await http_request.is_disconnected():
                break
            yield chunk

    return StreamingResponse(
        _disconnect_aware_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post(
    "/ask",
    summary="Ask In-Classroom AI Tutor a Question",
    response_model=APIResponse[TutorAnswerResponse],
    status_code=status.HTTP_200_OK,
)
async def ask_tutor(request: DoubtQueryRequest):
    """
    Evaluates student questions using course lecture context and provides
    contextual, Socratic, pedagogical explanations.
    """
    result = await tutor_module_service.answer_doubt(request)
    return APIResponse.ok(data=result, message="Tutor response generated successfully")


@router.post(
    "/draft-answer",
    summary="Draft Instructor Answer to a Discussion Thread",
    response_model=APIResponse[TutorAnswerResponse],
    status_code=status.HTTP_200_OK,
)
async def draft_doubt_answer(request: DoubtQueryRequest):
    """
    Assists instructors by drafting a high-quality suggested response to a student's public discussion doubt.
    """
    result = await tutor_module_service.answer_doubt(request)
    return APIResponse.ok(data=result, message="Draft answer generated")
