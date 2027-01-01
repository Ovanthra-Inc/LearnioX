import json
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException

from app.core.exceptions import ForbiddenException, NotFoundException, UnauthorizedException, ValidationException
from app.models.course import CourseStatus, CourseVisibility
from app.models.member import MemberStatus
from app.models.payment import PaymentStatus
from app.models.user import User
from app.schemas.payment import PaymentVerifyRequest
from app.services.access_service import AccessService
from app.services.course_service import CourseService
from app.services.curriculum_service import CurriculumService
from app.services.payment_service import PaymentService
from app.services.storage_provider import LocalStorageProvider
from app.services.storage_service import StorageService


@pytest.mark.asyncio
async def test_active_institution_member_without_course_permission_is_denied():
    service = CourseService(AsyncMock())
    institution_id, user_id = uuid.uuid4(), uuid.uuid4()
    institution = MagicMock(owner_id=uuid.uuid4())
    member = MagicMock(id=uuid.uuid4(), status=MemberStatus.ACTIVE)
    service.inst_repo.get_by_id = AsyncMock(return_value=institution)
    service.member_repo.get_member_by_user_and_inst = AsyncMock(return_value=member)
    service.role_repo.get_member_effective_permissions = AsyncMock(return_value={"institution.view"})

    with pytest.raises(ForbiddenException):
        await service._check_institution_access(institution_id, user_id)


@pytest.mark.asyncio
async def test_course_read_hides_draft_from_non_staff():
    service = CourseService(AsyncMock())
    course = MagicMock()
    course.status = CourseStatus.DRAFT
    course.visibility = CourseVisibility.PUBLIC
    course.id = uuid.uuid4()
    course.institution_id = uuid.uuid4()
    service.repo.get_course_by_id = AsyncMock(return_value=course)
    service.inst_repo.get_by_id = AsyncMock(return_value=MagicMock(owner_id=uuid.uuid4()))
    service.member_repo.get_member_by_user_and_inst = AsyncMock(return_value=None)

    with pytest.raises(NotFoundException):
        await service.get_course(course.id, user_id=uuid.uuid4())


@pytest.mark.asyncio
async def test_public_course_structure_hides_locked_lesson_content():
    service = CurriculumService(AsyncMock())
    course_id = uuid.uuid4()
    now = datetime.now(timezone.utc)
    course = MagicMock(
        status=CourseStatus.PUBLISHED,
        visibility=CourseVisibility.PUBLIC,
    )
    module = MagicMock(
        id=uuid.uuid4(), course_id=course_id, title="Module", description=None,
        position=1, is_free=False, is_published=True, created_at=now,
    )
    lesson = MagicMock(
        id=uuid.uuid4(), module_id=module.id, title="Locked lesson", description=None,
        lesson_type="VIDEO", duration=30, visibility="ENROLLED", status="PUBLISHED",
        scheduled_at=None, is_preview=False, position=1, created_at=now,
    )
    service.course_repo.get_course_by_id = AsyncMock(return_value=course)
    service.repo.list_modules = AsyncMock(return_value=[module])
    service.repo.list_lessons = AsyncMock(return_value=[lesson])
    service.repo.get_lesson_content = AsyncMock()
    service.repo.list_resources = AsyncMock()
    access_service = MagicMock()
    access_service.can_access_lesson = AsyncMock(return_value=MagicMock(allowed=False))

    with patch("app.services.access_service.AccessService", return_value=access_service):
        result = await service.get_course_structure(course_id)

    result_lesson = result.modules[0].lessons[0]
    assert result_lesson.content is None
    assert result_lesson.resources == []
    service.repo.get_lesson_content.assert_not_called()
    service.repo.list_resources.assert_not_called()


@pytest.mark.asyncio
async def test_access_service_rejects_unpublished_courses():
    service = AccessService(AsyncMock())
    course = MagicMock(status=CourseStatus.DRAFT, access_type="FREE", visibility=CourseVisibility.PUBLIC)
    service.course_repo.get_course_by_id = AsyncMock(return_value=course)

    result = await service.can_access_course(uuid.uuid4(), user_id=uuid.uuid4())

    assert result.allowed is False


@pytest.mark.asyncio
async def test_payment_verification_requires_payment_owner():
    service = PaymentService(AsyncMock())
    payment = MagicMock(
        status=PaymentStatus.SUCCESS,
        metadata_json=json.dumps({"user_id": str(uuid.uuid4()), "course_id": str(uuid.uuid4())}),
    )
    service.repo.get_payment_by_id = AsyncMock(return_value=payment)

    with pytest.raises(ForbiddenException):
        await service.verify_course_payment(
            uuid.uuid4(), PaymentVerifyRequest(payment_id=uuid.uuid4(), provider_payment_id="forged")
        )


@pytest.mark.asyncio
async def test_razorpay_verification_rejects_client_order_override():
    service = PaymentService(AsyncMock())
    user_id, course_id = uuid.uuid4(), uuid.uuid4()
    payment = MagicMock(
        id=uuid.uuid4(), status=PaymentStatus.PENDING, provider="RAZORPAY",
        provider_order_id="stored_order", amount=Decimal("25.00"), currency="INR",
        metadata_json=json.dumps({"user_id": str(user_id), "course_id": str(course_id)}),
    )
    service.repo.get_payment_by_id = AsyncMock(return_value=payment)
    service.course_repo.get_course_by_id = AsyncMock(return_value=MagicMock(institution_id=uuid.uuid4()))

    with patch("app.services.payment_service.get_payment_provider", return_value=MagicMock()):
        with pytest.raises(ValidationException) as exc_info:
            await service.verify_course_payment(
                user_id,
                PaymentVerifyRequest(
                    payment_id=payment.id,
                    provider_payment_id="provider_payment",
                    provider_order_id="attacker_order",
                    signature="signature",
                ),
            )

    assert exc_info.value.error_code == "PAYMENT_ORDER_MISMATCH"


@pytest.mark.asyncio
async def test_razorpay_verification_rejects_wrong_provider_amount():
    service = PaymentService(AsyncMock())
    user_id, course_id = uuid.uuid4(), uuid.uuid4()
    payment = MagicMock(
        id=uuid.uuid4(), status=PaymentStatus.PENDING, provider="RAZORPAY",
        provider_order_id="stored_order", amount=Decimal("25.00"), currency="INR",
        metadata_json=json.dumps({"user_id": str(user_id), "course_id": str(course_id)}),
    )
    service.repo.get_payment_by_id = AsyncMock(return_value=payment)
    service.course_repo.get_course_by_id = AsyncMock(return_value=MagicMock(institution_id=uuid.uuid4()))
    provider = MagicMock()
    provider.verify_payment_signature.return_value = True
    provider.retrieve_payment = AsyncMock(return_value={
        "status": "captured", "order_id": "stored_order", "amount": 24.0, "currency": "INR",
    })

    with patch("app.services.payment_service.get_payment_provider", return_value=provider):
        with pytest.raises(ValidationException) as exc_info:
            await service.verify_course_payment(
                user_id,
                PaymentVerifyRequest(
                    payment_id=payment.id,
                    provider_payment_id="provider_payment",
                    provider_order_id="stored_order",
                    signature="signature",
                ),
            )

    assert exc_info.value.error_code == "PAYMENT_DETAILS_MISMATCH"


def test_generic_upload_rejects_active_html_payloads():
    service = StorageService.__new__(StorageService)

    with pytest.raises(ValidationException):
        service._validate_file("stored-xss.html", 20, category="attachment")


def test_generic_upload_accepts_shared_voice_note_format():
    service = StorageService.__new__(StorageService)
    assert service._validate_file("voice.webm", 20, category="attachment") == "webm"


@pytest.mark.asyncio
async def test_hls_stream_checks_authorization_before_serving_playlist(tmp_path):
    service = StorageService.__new__(StorageService)
    service.base_upload_dir = tmp_path
    file_id = uuid.uuid4()
    record = MagicMock(id=file_id, path="videos/source.mp4", uploaded_by=uuid.uuid4(), is_public=False)
    service.repo = MagicMock()
    service.repo.get_file_by_id = AsyncMock(return_value=record)
    hls_dir = tmp_path / "hls" / str(file_id)
    hls_dir.mkdir(parents=True)
    (hls_dir / "master.m3u8").write_text("#EXTM3U", encoding="utf-8")
    service._authorize_file_access = AsyncMock(side_effect=ForbiddenException("denied"))

    with pytest.raises(ForbiddenException):
        await service.get_hls_stream(file_id)

    service._authorize_file_access.assert_awaited_once_with(record, file_id, None)


@pytest.mark.asyncio
async def test_hls_stream_rejects_path_traversal(tmp_path):
    service = StorageService.__new__(StorageService)
    service.base_upload_dir = tmp_path
    file_id = uuid.uuid4()
    service.repo = MagicMock()
    service.repo.get_file_by_id = AsyncMock(return_value=MagicMock(id=file_id))
    service._authorize_file_access = AsyncMock()

    with pytest.raises(ValidationException):
        await service.get_hls_stream(file_id, segment="..\\private\\secret.ts")
    service._authorize_file_access.assert_not_awaited()


@pytest.mark.asyncio
async def test_local_storage_does_not_issue_public_static_urls(tmp_path):
    provider = LocalStorageProvider(base_dir=tmp_path)
    assert await provider.get_download_url("private/file.pdf") is None


@pytest.mark.asyncio
async def test_purchase_details_require_owner():
    from app.api.v1.endpoints.purchases import get_purchase_by_id

    user = User(id=uuid.uuid4(), email="buyer@example.com", name="Buyer")
    purchase = MagicMock(user_id=uuid.uuid4())
    service = MagicMock()
    service.repo.get_course_purchase_by_id = AsyncMock(return_value=purchase)

    with pytest.raises(ForbiddenException):
        await get_purchase_by_id(uuid.uuid4(), current_user=user, service=service)


@pytest.mark.asyncio
async def test_cached_authentication_rechecks_database_active_status():
    from app.api.deps import get_current_user
    from app.core.security import create_access_token
    from fastapi.security import HTTPAuthorizationCredentials

    user_id = uuid.uuid4()
    token, _ = create_access_token(str(user_id), "user@example.com")
    request = MagicMock()
    request.cookies.get.return_value = None
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
    redis = AsyncMock()
    cached = {"id": str(user_id), "name": "User", "email": "user@example.com", "is_active": True}
    inactive_user = MagicMock(is_active=False)
    user_repo = MagicMock()
    user_repo.get_by_id = AsyncMock(return_value=inactive_user)

    with patch("app.api.deps.cache_get", new_callable=AsyncMock, return_value=cached), \
         patch("app.api.deps.cache_delete", new_callable=AsyncMock) as delete_cache, \
         patch("app.api.deps.UserRepository", return_value=user_repo):
        with pytest.raises(UnauthorizedException):
            await get_current_user(request, credentials, AsyncMock(), redis)

    delete_cache.assert_awaited_once()


@pytest.mark.asyncio
async def test_worker_persists_retry_and_processes_other_work_during_backoff():
    import asyncio
    from app import worker

    failing_env = worker.TaskEnvelope("retry_task", args=("value",), max_retries=3)
    success_env = worker.TaskEnvelope("success_task", args=(), max_retries=3)
    raw_payload = failing_env.to_json()
    mock_redis = AsyncMock()
    mock_redis.rpoplpush = AsyncMock(return_value=None)
    mock_redis.llen = AsyncMock(return_value=0)
    mock_redis.blmove = AsyncMock(
        side_effect=[raw_payload, success_env.to_json(), asyncio.CancelledError()]
    )
    mock_redis.lrem = AsyncMock(return_value=1)
    mock_redis.aclose = AsyncMock()

    pipelines = []

    def make_pipeline(transaction=True):
        pipeline = MagicMock()
        pipeline.execute = AsyncMock(return_value=[])
        pipelines.append(pipeline)
        return pipeline

    mock_redis.pipeline = MagicMock(side_effect=make_pipeline)

    async def fail_task(_value):
        raise RuntimeError("temporary failure")

    success_task = AsyncMock()

    async def pause_until_cancelled(_delay):
        await asyncio.Event().wait()

    worker._running = True
    with patch("app.worker.Redis.from_url", return_value=mock_redis), \
         patch("app.worker.start_http_server"), \
         patch("app.core.telemetry.setup_telemetry"), \
         patch(
             "app.worker.get_registered_task",
             side_effect=lambda name: fail_task if name == "retry_task" else success_task,
         ), \
         patch("app.worker.asyncio.sleep", side_effect=pause_until_cancelled):
        await worker.run_worker()

    retry_payload = worker.TaskEnvelope.from_json(pipelines[0].rpush.call_args.args[1])
    assert pipelines[0].lrem.call_args.args == (worker.PROCESSING_QUEUE_NAME, 1, raw_payload)
    assert pipelines[0].rpush.call_args.args[0] == worker.PROCESSING_QUEUE_NAME
    assert retry_payload.task_id == failing_env.task_id
    assert retry_payload.retries == 1
    success_task.assert_awaited_once()
    assert len(pipelines) == 1
    mock_redis.aclose.assert_awaited_once()


@pytest.mark.asyncio
async def test_worker_cancels_retry_timer_before_recovering_processing_queue():
    import asyncio
    from app import worker

    failing_env = worker.TaskEnvelope("retry_task", args=("value",), max_retries=3)
    raw_payload = failing_env.to_json()
    mock_redis = AsyncMock()
    mock_redis.llen = AsyncMock(return_value=0)
    mock_redis.aclose = AsyncMock()

    retry_started = asyncio.Event()
    retry_cancelled = asyncio.Event()
    retry_payload = []
    recovery_calls = 0
    blmove_calls = 0

    async def blmove(*_args, **_kwargs):
        nonlocal blmove_calls
        blmove_calls += 1
        if blmove_calls == 1:
            return raw_payload
        if blmove_calls == 2:
            await retry_started.wait()
            raise RuntimeError("temporary Redis error")
        raise asyncio.CancelledError()

    mock_redis.blmove = AsyncMock(side_effect=blmove)

    async def recover(source, destination):
        nonlocal recovery_calls
        recovery_calls += 1
        assert (source, destination) == (worker.PROCESSING_QUEUE_NAME, worker.QUEUE_NAME)
        if recovery_calls == 1:
            return None
        assert retry_cancelled.is_set()
        if recovery_calls == 2:
            return retry_payload[0]
        return None

    mock_redis.rpoplpush = AsyncMock(side_effect=recover)
    pipelines = []

    def make_pipeline(transaction=True):
        pipeline = MagicMock()
        pipeline.execute = AsyncMock(return_value=[])
        pipelines.append(pipeline)
        return pipeline

    mock_redis.pipeline = MagicMock(side_effect=make_pipeline)

    async def fail_task(_value):
        raise RuntimeError("temporary task failure")

    async def hold_retry(_client, payload, _delay):
        retry_payload.append(payload)
        retry_started.set()
        try:
            await asyncio.Event().wait()
        except asyncio.CancelledError:
            retry_cancelled.set()
            raise

    worker._running = True
    with patch("app.worker.Redis.from_url", return_value=mock_redis), \
         patch("app.worker.start_http_server"), \
         patch("app.core.telemetry.setup_telemetry"), \
         patch("app.worker.get_registered_task", return_value=fail_task), \
         patch("app.worker._delayed_retry", side_effect=hold_retry), \
         patch("app.worker.asyncio.sleep", new_callable=AsyncMock):
        await worker.run_worker()

    assert recovery_calls == 4
    assert len(pipelines) == 1
    mock_redis.aclose.assert_awaited_once()


def test_logging_correlation_redis_masking_and_task_envelope_traceparent():
    import json
    import logging
    from app.core.logging_config import LearnioxJsonFormatter, reset_request_id, set_request_id
    from app.core.task_queue import TaskEnvelope
    from app.worker import _mask_redis_url

    assert _mask_redis_url("redis://:s3cr3tPass@redis:6379/0") == "redis://:***@redis:6379/0"

    token = set_request_id("req-corr-999")
    try:
        formatter = LearnioxJsonFormatter("server-service")
        record = logging.LogRecord(
            name="test",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="hello",
            args=(),
            exc_info=None,
        )
        formatted = json.loads(formatter.format(record))
        assert formatted["request_id"] == "req-corr-999"
        assert "trace_id" in formatted
        assert "span_id" in formatted

        env = TaskEnvelope("send_verification_email", traceparent="00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")
        roundtrip = TaskEnvelope.from_json(env.to_json())
        assert roundtrip.request_id == "req-corr-999"
        assert roundtrip.traceparent == "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"
    finally:
        reset_request_id(token)


@pytest.mark.asyncio
async def test_async_bcrypt_and_cache_invalidation():
    from app.core.security import get_password_hash_async, verify_password_async
    from app.cache import redis_client as rc

    hashed = await get_password_hash_async("StrongPass#2026")
    assert await verify_password_async("StrongPass#2026", hashed) is True
    assert await verify_password_async("WrongPass", hashed) is False

    inst_id = uuid.uuid4()
    user_id = uuid.uuid4()
    mock_redis = AsyncMock()
    with patch("app.cache.redis_client.get_redis", new_callable=AsyncMock, return_value=mock_redis), \
         patch("app.cache.redis_client.cache_delete", new_callable=AsyncMock) as mock_del, \
         patch("app.cache.redis_client.cache_delete_pattern", new_callable=AsyncMock) as mock_del_pat:
        await rc.invalidate_member_perms(inst_id, user_id)
        await rc.invalidate_member_perms(inst_id)
        await rc.invalidate_institution_profile(inst_id)

    mock_del.assert_any_await(mock_redis, f"inst:{inst_id}:member:{user_id}:perms")
    mock_del.assert_any_await(mock_redis, f"inst:{inst_id}:profile")
    mock_del_pat.assert_awaited_once_with(mock_redis, f"inst:{inst_id}:member:*:perms")


def test_long_and_multibyte_passwords_do_not_truncate_at_72_bytes():
    import bcrypt
    from app.core.security import get_password_hash, verify_password

    prefix = "a" * 72
    pw_one = f"{prefix}-alpha-secret"
    pw_two = f"{prefix}-beta-secret"

    hashed = get_password_hash(pw_one)
    assert verify_password(pw_one, hashed) is True
    assert verify_password(pw_two, hashed) is False
    assert verify_password(prefix, hashed) is False

    # Multi-byte UTF-8 boundary (>72 bytes even when <72 chars)
    emoji_prefix = "🔐" * 18  # 72 UTF-8 bytes
    pw_utf8_one = f"{emoji_prefix}one"
    pw_utf8_two = f"{emoji_prefix}two"
    utf8_hash = get_password_hash(pw_utf8_one)
    assert verify_password(pw_utf8_one, utf8_hash) is True
    assert verify_password(pw_utf8_two, utf8_hash) is False

    # Legacy $2b$ hashes stored prior to bcrypt-sha256 upgrade remain verifiable
    legacy_hash = bcrypt.hashpw(b"LegacyPass#2026", bcrypt.gensalt()).decode("utf-8")
    assert verify_password("LegacyPass#2026", legacy_hash) is True
    assert verify_password("WrongLegacyPass", legacy_hash) is False



