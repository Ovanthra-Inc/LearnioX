from decimal import Decimal
from types import SimpleNamespace
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.core.exceptions import ForbiddenException, ValidationException
from app.models.course import CourseAccessType, CourseStatus
from app.schemas.enrollment import EnrollRequest
from app.schemas.payment import PurchaseCourseRequest
from app.services.enrollment_service import EnrollmentService
from app.services.payment_service import PaymentService


@pytest.mark.asyncio
async def test_enroll_course_blocks_paid_and_membership_courses():
    db = MagicMock()
    svc = EnrollmentService(db)
    svc.course_repo = MagicMock()
    svc.repo = MagicMock()
    svc.repo.find_enrollment = AsyncMock(return_value=None)

    paid_course = SimpleNamespace(
        id=uuid.uuid4(),
        status=CourseStatus.PUBLISHED,
        access_type=CourseAccessType.PAID,
        price=Decimal("49.00"),
        institution_id=uuid.uuid4(),
    )
    svc.course_repo.get_course_by_id = AsyncMock(return_value=paid_course)
    with pytest.raises(ForbiddenException):
        await svc.enroll_course(uuid.uuid4(), paid_course.id, EnrollRequest())

    member_course = SimpleNamespace(
        id=uuid.uuid4(),
        status=CourseStatus.PUBLISHED,
        access_type=CourseAccessType.MEMBERSHIP,
        price=Decimal("0.00"),
        institution_id=uuid.uuid4(),
    )
    svc.course_repo.get_course_by_id = AsyncMock(return_value=member_course)
    with pytest.raises(ForbiddenException):
        await svc.enroll_course(uuid.uuid4(), member_course.id, EnrollRequest())


@pytest.mark.asyncio
async def test_initiate_course_purchase_blocks_draft_and_membership_courses():
    db = MagicMock()
    redis = MagicMock()
    svc = PaymentService(db, redis=redis)
    svc.repo = MagicMock()
    svc.repo.get_payment_by_idempotency_key = AsyncMock(return_value=None)
    svc.course_repo = MagicMock()

    with patch("app.services.payment_service.acquire_lock", new=AsyncMock(return_value=SimpleNamespace(__bool__=lambda s: True, token="tok"))), \
         patch("app.services.payment_service.release_lock", new=AsyncMock()):
        svc.course_repo.get_course_by_id = AsyncMock(
            return_value=SimpleNamespace(id=uuid.uuid4(), status=CourseStatus.DRAFT, access_type=CourseAccessType.PAID)
        )
        with pytest.raises(ValidationException):
            await svc.initiate_course_purchase(uuid.uuid4(), uuid.uuid4(), PurchaseCourseRequest())

        svc.course_repo.get_course_by_id = AsyncMock(
            return_value=SimpleNamespace(id=uuid.uuid4(), status=CourseStatus.PUBLISHED, access_type=CourseAccessType.MEMBERSHIP)
        )
        with pytest.raises(ForbiddenException):
            await svc.initiate_course_purchase(uuid.uuid4(), uuid.uuid4(), PurchaseCourseRequest())


def test_subscription_routes_use_catalog_permission():
    from pathlib import Path
    text = Path("app/api/v1/endpoints/subscriptions.py").read_text(encoding="utf-8")
    assert "institution:manage" not in text
    assert text.count("institution.settings") >= 4
