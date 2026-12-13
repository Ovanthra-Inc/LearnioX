from unittest.mock import patch

import pytest
import stripe

from scripts.stripe_sandbox import verify


@pytest.mark.asyncio
async def test_sandbox_rejects_non_test_keys():
    with patch("scripts.stripe_sandbox.StripeProvider") as provider:
        with pytest.raises(ValueError):
            await verify("unconfigured")
        provider.assert_not_called()


@pytest.mark.asyncio
async def test_sandbox_adapter_retries_and_refunds(monkeypatch):
    monkeypatch.setattr(stripe, "api_key", None)
    payment = dict(id="intent", amount=100, currency="usd", status="succeeded", livemode=False)
    with (
        patch.object(stripe.PaymentIntent, "create", return_value=payment) as create,
        patch.object(stripe.PaymentIntent, "confirm", return_value=payment),
        patch.object(stripe.PaymentIntent, "retrieve", return_value=payment),
        patch.object(stripe.Refund, "create", return_value=dict(payment, id="refund")) as refund,
    ):
        await verify("sk_test_" + "fixture")
        assert create.call_args_list[0] == create.call_args_list[1]
        assert refund.call_args_list[0] == refund.call_args_list[1]
        assert refund.call_args.kwargs["amount"] == 100
        assert refund.call_args.kwargs["payment_intent"] == "intent"
