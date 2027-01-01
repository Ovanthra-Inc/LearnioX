from datetime import datetime, timezone
from types import SimpleNamespace
import uuid
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.api.v1.endpoints.certificates import download_certificate
from app.schemas.certificate import CertificateVerifyResponse
from app.services.assessment_service import AssessmentService


@pytest.mark.asyncio
async def test_download_certificate_returns_html_attachment():
    cert = CertificateVerifyResponse(
        valid=True,
        certificate_number="CERT-2026-XYZ",
        recipient_name="Alice Learner",
        course_title="Distributed Systems",
        institution_name="LearnioX Academy",
        issued_at=datetime.now(timezone.utc),
    )
    mock_service = MagicMock()
    mock_service.verify_certificate = AsyncMock(return_value=cert)

    response = await download_certificate(certificate_number="CERT-2026-XYZ", service=mock_service)
    assert response.status_code == 200
    assert response.headers["content-type"] == "text/html; charset=utf-8"
    assert response.headers["content-disposition"].endswith('certificate-CERT-2026-XYZ.html"')
    assert b"Alice Learner" in response.body
    assert b"CERT-2026-XYZ" in response.body


@pytest.mark.asyncio
async def test_assessment_service_resolves_institution_id_and_builds_header():
    inst_id = uuid.uuid4()
    module_id = uuid.uuid4()
    course_id = uuid.uuid4()
    user_id = uuid.uuid4()

    svc = AssessmentService.__new__(AssessmentService)
    svc.curriculum_repo = MagicMock()
    svc.curriculum_repo.get_module_by_id = AsyncMock(return_value=SimpleNamespace(id=module_id, course_id=course_id))
    svc.course_repo = MagicMock()
    svc.course_repo.get_course_by_id = AsyncMock(return_value=SimpleNamespace(id=course_id, institution_id=inst_id))

    resolved = await svc._resolve_institution_id_for_lesson(SimpleNamespace(module_id=module_id))
    assert resolved == str(inst_id)

    headers = svc._build_ai_headers(user_id=user_id, institution_id=resolved)
    assert headers["X-User-ID"] == str(user_id)
    assert headers["X-Institution-ID"] == str(inst_id)
