import json
import uuid
import pytest
from decimal import Decimal
from unittest.mock import AsyncMock, MagicMock, patch

from app.core.exceptions import ForbiddenException, ValidationException
from app.models.payment import PaymentStatus
from app.services.payment_service import PaymentService


@pytest.fixture
def mock_db():
    session = AsyncMock()
    session.flush = AsyncMock()
    return session


@pytest.fixture
def payment_service(mock_db):
    service = PaymentService(db=mock_db, redis=None)
    service.repo = MagicMock()
    service.course_repo = MagicMock()
    service.enrollment_repo = MagicMock()
    return service


@pytest.mark.asyncio
async def test_process_webhook_razorpay_paid_activates_enrollment(payment_service):
    user_id = uuid.uuid4()
    course_id = uuid.uuid4()
    inst_id = uuid.uuid4()
    payment_id = uuid.uuid4()

    fake_payment = MagicMock()
    fake_payment.id = payment_id
    fake_payment.amount = Decimal("99.00")
    fake_payment.currency = "INR"
    fake_payment.status = PaymentStatus.PENDING
    fake_payment.metadata_json = json.dumps({
        "user_id": str(user_id),
        "course_id": str(course_id),
    })

    fake_course = MagicMock()
    fake_course.institution_id = inst_id

    payment_service.repo.get_payment_by_provider_order_id = AsyncMock(return_value=fake_payment)
    payment_service.repo.confirm_payment = AsyncMock()
    payment_service.course_repo.get_course_by_id = AsyncMock(return_value=fake_course)
    payment_service.repo.create_course_purchase = AsyncMock()
    payment_service.enrollment_repo.find_enrollment = AsyncMock(return_value=None)
    payment_service.enrollment_repo.create_enrollment = AsyncMock()

    payload_dict = {
        "event": "order.paid",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_test_123",
                    "order_id": "order_test_123",
                }
            }
        }
    }
    payload_bytes = json.dumps(payload_dict).encode("utf-8")

    with patch("app.services.payment_service.settings.RAZORPAY_WEBHOOK_SECRET", "test_secret"):
        with patch("app.services.payment_service.get_payment_provider") as mock_get_prov:
            mock_prov = MagicMock()
            mock_prov.verify_signature = AsyncMock(return_value=True)
            mock_get_prov.return_value = mock_prov

            res = await payment_service.process_webhook("razorpay", payload_bytes, "valid_sig")
            assert res["status"] == "ok"
            payment_service.repo.confirm_payment.assert_called_once_with(payment_id, provider_payment_id="pay_test_123")
            payment_service.enrollment_repo.create_enrollment.assert_called_once()


@pytest.mark.asyncio
async def test_process_webhook_refund_cancels_enrollment(payment_service):
    user_id = uuid.uuid4()
    course_id = uuid.uuid4()
    payment_id = uuid.uuid4()

    fake_payment = MagicMock()
    fake_payment.id = payment_id
    fake_payment.status = PaymentStatus.SUCCESS
    fake_payment.metadata_json = json.dumps({
        "user_id": str(user_id),
        "course_id": str(course_id),
    })

    payment_service.repo.get_payment_by_provider_payment_id = AsyncMock(return_value=fake_payment)
    payment_service.repo.refund_payment = AsyncMock()
    payment_service.repo.update_purchase_status_by_payment = AsyncMock()
    payment_service.enrollment_repo.cancel_enrollment = AsyncMock(return_value=True)

    payload_dict = {
        "event": "refund.processed",
        "payload": {
            "refund": {
                "entity": {
                    "payment_id": "pay_test_refund_123",
                }
            }
        }
    }
    payload_bytes = json.dumps(payload_dict).encode("utf-8")

    with patch("app.services.payment_service.settings.RAZORPAY_WEBHOOK_SECRET", "test_secret"):
        with patch("app.services.payment_service.get_payment_provider") as mock_get_prov:
            mock_prov = MagicMock()
            mock_prov.verify_signature = AsyncMock(return_value=True)
            mock_get_prov.return_value = mock_prov

            res = await payment_service.process_webhook("razorpay", payload_bytes, "valid_sig")
            assert res["status"] == "ok"
            payment_service.repo.refund_payment.assert_called_once_with(payment_id)
            payment_service.repo.update_purchase_status_by_payment.assert_called_once_with(payment_id, PaymentStatus.REFUNDED)
            payment_service.enrollment_repo.cancel_enrollment.assert_called_once_with(user_id, course_id)


@pytest.mark.asyncio
async def test_process_webhook_invalid_signature_raises_forbidden(payment_service):
    payload_bytes = b'{"event": "order.paid"}'
    with patch("app.services.payment_service.settings.RAZORPAY_WEBHOOK_SECRET", "test_secret"):
        with patch("app.services.payment_service.get_payment_provider") as mock_get_prov:
            mock_prov = MagicMock()
            mock_prov.verify_signature = AsyncMock(return_value=False)
            mock_get_prov.return_value = mock_prov

            with pytest.raises(ForbiddenException):
                await payment_service.process_webhook("razorpay", payload_bytes, "bad_signature")


@pytest.mark.asyncio
async def test_distributed_lock_token_ownership_release():
    """Verify that only the holder of the matching lock token can release the lock via atomic Lua."""
    from app.cache.redis_client import acquire_lock, release_lock

    mock_redis = AsyncMock()
    # Mock redis.set NX EX
    # First acquire succeeds
    mock_redis.set = AsyncMock(return_value=True)
    res_a = await acquire_lock(mock_redis, "order_123", ttl=15)
    assert bool(res_a) is True
    token_a = res_a.token
    assert len(token_a) > 0

    # Mock eval to simulate Lua script behavior: return 1 only if token matches
    async def mock_eval(script, numkeys, key, token):
        if token == token_a:
            return 1
        return 0

    mock_redis.eval = AsyncMock(side_effect=mock_eval)

    # Alien client tries to release lock with wrong token -> fails
    released_alien = await release_lock(mock_redis, "order_123", token="alien_token_999")
    assert released_alien is False

    # Legitimate owner releases lock with matching token -> succeeds
    released_owner = await release_lock(mock_redis, "order_123", token=token_a)
    assert released_owner is True


@pytest.mark.asyncio
async def test_process_webhook_concurrent_duplicate_locked(payment_service):
    """Verify that concurrent duplicate webhooks return in_progress without double reconciliation."""
    from app.cache.redis_client import LockResult

    user_id = uuid.uuid4()
    course_id = uuid.uuid4()
    payment_id = uuid.uuid4()

    fake_payment = MagicMock()
    fake_payment.id = payment_id
    fake_payment.status = PaymentStatus.PENDING
    fake_payment.metadata_json = json.dumps({"user_id": str(user_id), "course_id": str(course_id)})

    payment_service.repo.get_payment_by_provider_order_id = AsyncMock(return_value=fake_payment)
    payment_service.course_repo.get_course_by_id = AsyncMock(return_value=None)
    payment_service.redis = AsyncMock()

    payload_dict = {
        "event": "order.paid",
        "payload": {"payment": {"entity": {"id": "pay_dup_123", "order_id": "order_dup_123"}}},
    }
    payload_bytes = json.dumps(payload_dict).encode("utf-8")

    with patch("app.services.payment_service.settings.RAZORPAY_WEBHOOK_SECRET", "test_secret"), \
         patch("app.services.payment_service.get_payment_provider") as mock_get_prov, \
         patch("app.services.payment_service.acquire_lock", new_callable=AsyncMock) as mock_lock:

        mock_prov = MagicMock()
        mock_prov.verify_signature = AsyncMock(return_value=True)
        mock_get_prov.return_value = mock_prov

        # Simulate lock collision: another worker is currently reconciling
        mock_lock.return_value = LockResult(False, "")

        res = await payment_service.process_webhook("razorpay", payload_bytes, "valid_sig")
        assert res["status"] == "in_progress"
        assert res["received"] is True

        # Database confirmation must NOT be called concurrently
        payment_service.repo.confirm_payment.assert_not_called()
        payment_service.repo.create_course_purchase.assert_not_called()


@pytest.mark.asyncio
async def test_process_webhook_requires_non_empty_secret(payment_service):
    from app.core.exceptions import ValidationException

    payload_bytes = json.dumps({"event": "order.paid"}).encode("utf-8")
    with (
        patch("app.services.payment_service.settings.RAZORPAY_WEBHOOK_SECRET", ""),
        patch("app.services.payment_service.get_payment_provider"),
    ):
        with pytest.raises(ValidationException) as exc_info:
            await payment_service.process_webhook("razorpay", payload_bytes, "sig")
        assert exc_info.value.error_code == "WEBHOOK_NOT_CONFIGURED"


@pytest.mark.asyncio
async def test_process_webhook_refund_is_idempotent(payment_service):
    fake_payment = MagicMock()
    fake_payment.id = uuid.uuid4()
    fake_payment.status = PaymentStatus.REFUNDED
    fake_payment.metadata_json = json.dumps({"user_id": str(uuid.uuid4()), "course_id": str(uuid.uuid4())})

    payment_service.repo.get_payment_by_provider_payment_id = AsyncMock(return_value=fake_payment)
    payment_service.repo.refund_payment = AsyncMock()
    payment_service.repo.update_purchase_status_by_payment = AsyncMock()
    payment_service.enrollment_repo.cancel_enrollment = AsyncMock()

    payload_bytes = json.dumps(
        {
            "event": "refund.processed",
            "payload": {"refund": {"entity": {"payment_id": "pay_already_refunded"}}},
        }
    ).encode("utf-8")

    with patch("app.services.payment_service.settings.RAZORPAY_WEBHOOK_SECRET", "test_secret"), \
         patch("app.services.payment_service.get_payment_provider") as mock_get_prov:
        mock_prov = MagicMock()
        mock_prov.verify_signature = AsyncMock(return_value=True)
        mock_get_prov.return_value = mock_prov

        res = await payment_service.process_webhook("razorpay", payload_bytes, "valid_sig")

    assert res["idempotent"] is True
    assert res["action"] == "refunded"
    payment_service.repo.refund_payment.assert_not_called()
    payment_service.enrollment_repo.cancel_enrollment.assert_not_called()


@pytest.mark.asyncio
async def test_payment_endpoints_tenant_scoping_auth_and_webhook_error_propagation():
    import httpx
    from app.main import app
    from app.api.deps import get_current_active_user, get_db, get_payment_service
    from app.api.v1.endpoints.payments import list_payment_history, get_payment_statistics

    inst_id = uuid.uuid4()
    user_id = uuid.uuid4()
    other_user_id = uuid.uuid4()

    mock_user = MagicMock()
    mock_user.id = user_id
    mock_user.role = "USER"

    mock_service = MagicMock()
    mock_service.repo = MagicMock()
    mock_service.repo.list_all_payments = AsyncMock(return_value=([], 0))
    mock_service.get_payment_statistics = AsyncMock(
        return_value={"successful": 0, "failed": 0, "refunded": 0, "revenue": 0.0}
    )

    async def _fake_db():
        yield MagicMock()

    # 1. Unauthenticated /payments/purchase must return 401 (no mock_initiated bypass)
    app.dependency_overrides[get_db] = _fake_db
    app.dependency_overrides[get_payment_service] = lambda: mock_service
    try:
        with patch("app.api.deps._resolve_request_institution_id", new_callable=AsyncMock, return_value=None):
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
                base_url="http://testserver",
            ) as client:
                unauth_resp = await client.post(
                    "/api/v1/payments/purchase",
                    json={"course_id": str(uuid.uuid4()), "provider": "MOCK"},
                )
                assert unauth_resp.status_code == 401

                # 2. History & statistics require institution_id & pass it to repo/service
                app.dependency_overrides[get_current_active_user] = lambda: mock_user

                await list_payment_history(
                    institution_id=inst_id, page=1, limit=20, _=mock_user, service=mock_service
                )
                mock_service.repo.list_all_payments.assert_awaited_once_with(
                    page=1, limit=20, institution_id=inst_id
                )

                await get_payment_statistics(
                    institution_id=inst_id, _=mock_user, service=mock_service
                )
                mock_service.get_payment_statistics.assert_awaited_once_with(institution_id=inst_id)

                # 3. GET /payments/{id} denies access when payment belongs to another user or has no owner
                other_payment = MagicMock()
                other_payment.id = uuid.uuid4()
                other_payment.user_id = None
                other_payment.metadata_json = json.dumps({"user_id": str(other_user_id)})
                mock_service.repo.get_payment_by_id = AsyncMock(return_value=other_payment)

                idor_resp = await client.get(f"/api/v1/payments/{other_payment.id}")
                assert idor_resp.status_code == 403

                # 4. POST /payments/webhook propagates DB failure (500) instead of swallowing
                mock_service.repo.confirm_payment = AsyncMock(side_effect=RuntimeError("DB unavailable"))
                webhook_body = json.dumps({"type": "payment.success", "payment_id": str(uuid.uuid4())}).encode("utf-8")
                with patch("app.api.v1.endpoints.payments.settings.WEBHOOK_SECRET", ""):
                    wh_resp = await client.post("/api/v1/payments/webhook", content=webhook_body)
                assert wh_resp.status_code == 500
    finally:
        app.dependency_overrides.clear()

