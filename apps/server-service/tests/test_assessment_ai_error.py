import uuid
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
import httpx

from app.core.exceptions import AppException
from app.models.assessment import AssessmentType
from app.services.assessment_service import AssessmentService


@pytest.fixture
def mock_db():
    session = AsyncMock()
    session.flush = AsyncMock()
    return session


@pytest.fixture
def assessment_service(mock_db):
    service = AssessmentService(db=mock_db)
    service.repo = MagicMock()
    service.curriculum_repo.get_lesson_by_id = AsyncMock(return_value=None)
    return service


@pytest.fixture
def http_client(monkeypatch):
    client = MagicMock()
    client.post = AsyncMock()
    monkeypatch.setattr("app.services.assessment_service.get_http_client", lambda: client)
    return client


@pytest.mark.asyncio
async def test_ai_grading_network_failure_raises_app_exception(assessment_service, http_client):
    assignment_id = uuid.uuid4()
    submission_id = uuid.uuid4()
    user_id = uuid.uuid4()

    fake_assignment = MagicMock()
    fake_assignment.id = assignment_id
    fake_assignment.assessment_type = AssessmentType.CODING_QUESTION
    fake_assignment.total_marks = 100
    fake_assignment.description = "Implement binary search"
    fake_assignment.rubric_guidelines = None
    fake_assignment.reference_solution = None

    fake_submission = MagicMock()
    fake_submission.id = submission_id
    fake_submission.assignment_id = assignment_id
    fake_submission.user_id = user_id
    fake_submission.content = "def binary_search(arr, x): pass"

    assessment_service.repo.get_assignment_by_id = AsyncMock(return_value=fake_assignment)
    assessment_service.repo.get_submission_by_id = AsyncMock(return_value=fake_submission)
    assessment_service.repo.grade_submission = AsyncMock()

    # Simulate httpx network failure connecting to AI service
    http_client.post.side_effect = httpx.ConnectError("Connection refused")
    with pytest.raises(AppException) as exc_info:
        await assessment_service.evaluate_submission_with_ai(submission_id, user_id)

    assert exc_info.value.status_code == 503
    assert exc_info.value.error_code == "AI_SERVICE_UNAVAILABLE"
    http_client.post.assert_awaited_once()
    assessment_service.repo.grade_submission.assert_not_called()


@pytest.mark.asyncio
async def test_ai_grading_http_error_raises_app_exception(assessment_service, http_client):
    assignment_id = uuid.uuid4()
    submission_id = uuid.uuid4()
    user_id = uuid.uuid4()

    fake_assignment = MagicMock()
    fake_assignment.id = assignment_id
    fake_assignment.assessment_type = AssessmentType.LONG_ANSWER_ESSAY
    fake_assignment.total_marks = 50
    fake_assignment.description = "Essay on LLMs"
    fake_assignment.rubric_guidelines = None
    fake_assignment.reference_solution = None

    fake_submission = MagicMock()
    fake_submission.id = submission_id
    fake_submission.assignment_id = assignment_id
    fake_submission.user_id = user_id
    fake_submission.content = "Essay content..."

    assessment_service.repo.get_assignment_by_id = AsyncMock(return_value=fake_assignment)
    assessment_service.repo.get_submission_by_id = AsyncMock(return_value=fake_submission)
    assessment_service.repo.grade_submission = AsyncMock()

    mock_resp = MagicMock()
    mock_resp.status_code = 500
    mock_resp.text = "Internal AI Error"

    http_client.post.return_value = mock_resp
    with pytest.raises(AppException) as exc_info:
        await assessment_service.evaluate_submission_with_ai(submission_id, user_id)

    assert exc_info.value.status_code == 502
    assert exc_info.value.error_code == "AI_EVALUATION_FAILED"
    http_client.post.assert_awaited_once()
    assessment_service.repo.grade_submission.assert_not_called()


@pytest.mark.asyncio
async def test_background_grading_ai_failure_does_not_fabricate_grade(assessment_service, http_client):
    """Verifies that background grading never persists an 80% fallback score if the AI service fails."""
    task_id = "task-fail-123"
    assignment_id = uuid.uuid4()
    submission_id = uuid.uuid4()

    fake_assignment = MagicMock()
    fake_assignment.id = assignment_id
    fake_assignment.assessment_type = AssessmentType.CODING_QUESTION
    fake_assignment.total_marks = 100
    fake_assignment.description = "Test problem"
    fake_assignment.rubric_guidelines = None
    fake_assignment.reference_solution = None

    fake_submission = MagicMock()
    fake_submission.id = submission_id
    fake_submission.student_id = uuid.uuid4()
    fake_submission.assignment_id = assignment_id
    fake_submission.remarks = "My code"

    mock_session = AsyncMock()
    mock_session.execute.return_value = MagicMock()
    mock_session.execute.return_value.scalars.return_value.first.return_value = None
    mock_repo = MagicMock()
    mock_repo.get_assignment_by_id = AsyncMock(return_value=fake_assignment)
    mock_repo.get_submission_by_id = AsyncMock(return_value=fake_submission)
    mock_repo.grade_submission = AsyncMock()

    mock_session_maker = MagicMock()
    mock_session_maker.return_value.__aenter__.return_value = mock_session
    mock_session_maker.return_value.__aexit__.return_value = None

    assessment_service._save_task_to_redis = AsyncMock()
    http_client.post.side_effect = httpx.ConnectError("Connection refused")

    with patch("app.services.assessment_service.AsyncSessionLocal", mock_session_maker):
        with patch("app.services.assessment_service.AssessmentRepository", return_value=mock_repo):
            await assessment_service._process_submission_ai_evaluation_task(task_id, submission_id, fake_submission.student_id)

    # Database grade_submission must NOT have been called with fabricated score
    http_client.post.assert_awaited_once()
    mock_repo.grade_submission.assert_not_called()
    # Task must be marked FAILED
    assessment_service._save_task_to_redis.assert_called()
    saved_task = assessment_service._save_task_to_redis.call_args[0][1]
    assert saved_task["status"] == "FAILED"
    assert "Connection refused" in saved_task["error"] or "failed or was unreachable" in saved_task["error"]
