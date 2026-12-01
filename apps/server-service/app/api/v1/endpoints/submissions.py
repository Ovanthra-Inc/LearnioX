from typing import List
from uuid import UUID
from fastapi import APIRouter, Depends, status

from app.api.deps import get_current_active_user, get_assessment_service
from app.core.response import APIResponse
from app.models.user import User
from app.schemas.assessment import (
    AIGradeSubmissionResponse,
    AssessmentTaskStatusResponse,
    GradeSubmissionRequest,
    SubmissionResponse,
    SubmitAssignmentRequest,
)
from app.services.assessment_service import AssessmentService

router = APIRouter(tags=["Assignment Submissions & Grading"])


@router.post(
    "/assignments/{assignment_id}/submit",
    summary="Submit Assignment File & Remarks",
    response_model=APIResponse[SubmissionResponse],
    status_code=status.HTTP_201_CREATED,
)
async def submit_assignment(
    assignment_id: UUID,
    body: SubmitAssignmentRequest,
    current_user: User = Depends(get_current_active_user),
    service: AssessmentService = Depends(get_assessment_service),
):
    result = await service.submit_assignment(
        assignment_id=assignment_id, user_id=current_user.id, payload=body
    )
    return APIResponse.ok(data=result, message="Assignment submitted successfully")


@router.get(
    "/assignments/{assignment_id}/submissions",
    summary="List Student Submissions for Assignment (Instructor)",
    response_model=APIResponse[List[SubmissionResponse]],
)
async def list_assignment_submissions(
    assignment_id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: AssessmentService = Depends(get_assessment_service),
):
    result = await service.list_assignment_submissions(
        assignment_id=assignment_id, user_id=current_user.id
    )
    return APIResponse.ok(data=result, message="Submissions listed")


@router.get(
    "/submissions/{submission_id}",
    summary="Get Submission Details",
    response_model=APIResponse[SubmissionResponse],
)
async def get_submission_by_id(
    submission_id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: AssessmentService = Depends(get_assessment_service),
):
    resp = await service.get_submission(submission_id=submission_id, user_id=current_user.id)
    return APIResponse.ok(data=resp, message="Submission details retrieved")


@router.patch(
    "/submissions/{submission_id}/grade",
    summary="Grade Submission with Marks & Feedback (Instructor)",
    response_model=APIResponse[SubmissionResponse],
)
async def grade_submission(
    submission_id: UUID,
    body: GradeSubmissionRequest,
    current_user: User = Depends(get_current_active_user),
    service: AssessmentService = Depends(get_assessment_service),
):
    result = await service.grade_submission(
        submission_id=submission_id, user_id=current_user.id, payload=body
    )
    return APIResponse.ok(data=result, message="Submission graded successfully")


@router.patch(
    "/submissions/{submission_id}/review",
    summary="Mark Submission Under Review (Instructor)",
    response_model=APIResponse[SubmissionResponse],
)
async def review_submission(
    submission_id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: AssessmentService = Depends(get_assessment_service),
):
    result = await service.review_submission(
        submission_id=submission_id, user_id=current_user.id
    )
    return APIResponse.ok(data=result, message="Submission marked under review")


@router.post(
    "/submissions/{submission_id}/evaluate-ai",
    summary="Evaluate Submission with AI Model (Async Task Queue)",
    response_model=APIResponse[AssessmentTaskStatusResponse],
    status_code=status.HTTP_202_ACCEPTED,
)
async def evaluate_submission_with_ai(
    submission_id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: AssessmentService = Depends(get_assessment_service),
):
    """
    Queues student submission for asynchronous evaluation using the AI Assessment Engine.
    Returns HTTP 202 Accepted with a task_id for client polling.
    """
    result = await service.queue_submission_ai_evaluation(
        submission_id=submission_id, user_id=current_user.id
    )
    return APIResponse.ok(
        data=result,
        message="AI assessment evaluation task queued successfully",
    )


@router.get(
    "/users/me/assignments",
    summary="Get Learner Assignment Submissions History",
    response_model=APIResponse[List[SubmissionResponse]],
)
async def get_user_assignments(
    current_user: User = Depends(get_current_active_user),
    service: AssessmentService = Depends(get_assessment_service),
):
    result = await service.get_user_assignments(user_id=current_user.id)
    return APIResponse.ok(data=result, message="User assignments retrieved")
