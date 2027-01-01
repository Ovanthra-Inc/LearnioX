import html
from typing import List
from uuid import UUID
from fastapi import APIRouter, Depends, Response, status
from weasyprint import HTML

from app.api.deps import get_certificate_service, get_current_active_user
from app.core.response import APIResponse
from app.models.user import User
from app.schemas.certificate import CertificateResponse, CertificateVerifyResponse
from app.services.certificate_service import CertificateService

router = APIRouter(prefix="/certificates", tags=["Certificates"])


@router.post(
    "/courses/{course_id}/claim",
    response_model=APIResponse[CertificateResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Claim Completion Certificate for Course",
)
async def claim_certificate(
    course_id: UUID,
    current_user: User = Depends(get_current_active_user),
    service: CertificateService = Depends(get_certificate_service),
):
    result = await service.issue_certificate(
        course_id=course_id,
        user_id=current_user.id,
    )
    return APIResponse.ok(data=result, message="Certificate claimed successfully")


@router.get(
    "/me",
    response_model=APIResponse[List[CertificateResponse]],
    summary="List Logged-in User's Certificates",
)
async def list_my_certificates(
    current_user: User = Depends(get_current_active_user),
    service: CertificateService = Depends(get_certificate_service),
):
    result = await service.list_user_certificates(user_id=current_user.id)
    return APIResponse.ok(data=result, message="Certificates retrieved")


@router.get(
    "/verify/{certificate_number}",
    response_model=APIResponse[CertificateVerifyResponse],
    summary="Public Certificate Verification",
)
async def verify_certificate(
    certificate_number: str,
    service: CertificateService = Depends(get_certificate_service),
):
    result = await service.verify_certificate(certificate_number=certificate_number)
    return APIResponse.ok(data=result, message="Certificate is valid")


@router.get(
    "/{certificate_number}/download",
    summary="Download Certificate Document",
)
async def download_certificate(
    certificate_number: str,
    service: CertificateService = Depends(get_certificate_service),
):
    cert = await service.verify_certificate(certificate_number=certificate_number)
    safe_name = html.escape(cert.recipient_name or "Learner")
    safe_course = html.escape(cert.course_title or "Course")
    safe_inst = html.escape(cert.institution_name or "LearnioX")
    safe_num = html.escape(cert.certificate_number)
    issued = html.escape(str(cert.issued_at))
    doc = (
        "<!DOCTYPE html><html><head><meta charset='utf-8'>"
        f"<title>Certificate {safe_num}</title></head>"
        "<body style='font-family:sans-serif;text-align:center;padding:48px;'>"
        f"<h1>Certificate of Completion</h1><h2>{safe_inst}</h2>"
        f"<p>Presented to <strong>{safe_name}</strong></p>"
        f"<p>For completing <strong>{safe_course}</strong></p>"
        f"<p>Certificate ID: <code>{safe_num}</code> | Issued: {issued}</p>"
        "</body></html>"
    )
    pdf = HTML(string=doc).write_pdf()
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="certificate-{cert.certificate_number}.pdf"'
        },
    )
