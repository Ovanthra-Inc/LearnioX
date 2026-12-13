"""Run in a dedicated process using only a Stripe sandbox secret."""
import asyncio
import os
import uuid
from decimal import Decimal

from app.services.payment_provider import StripeProvider


async def verify(key: str) -> None:
    if not key.startswith("sk_test_"):
        raise ValueError("STRIPE_TEST_SECRET_KEY must be a Stripe test-mode key")
    provider = StripeProvider(secret_key=key)
    run = uuid.uuid4().hex
    amount = Decimal("1.00")
    params = dict(amount=amount, currency="usd", receipt=run, idempotency_key=run)
    order = await provider.create_order(**params)
    intent_id = order["provider_order_id"]
    if (await provider.create_order(**params))["provider_order_id"] != intent_id:
        raise RuntimeError("Order retry created a duplicate intent")

    import stripe

    confirmed = await asyncio.to_thread(
        stripe.PaymentIntent.confirm, intent_id, payment_method="pm_card_visa",
        return_url="https://example.invalid/stripe-test", idempotency_key=f"{run}-confirm",
    )
    if confirmed["livemode"] is not False or confirmed["status"] != "succeeded":
        raise RuntimeError("Expected a successful sandbox confirmation")
    try:
        paid = await provider.retrieve_payment(intent_id)
        if (paid["status"], paid["amount"], paid["currency"]) != ("succeeded", amount, "usd"):
            raise RuntimeError("Retrieved payment did not match the test order")
    finally:
        refund = await provider.create_refund(intent_id, amount, idempotency_key=f"{run}-refund")
    if refund["amount"] != amount or refund["status"] != "succeeded":
        raise RuntimeError("Sandbox refund did not succeed")
    retry = await provider.create_refund(intent_id, amount, idempotency_key=f"{run}-refund")
    if retry["refund_id"] != refund["refund_id"]:
        raise RuntimeError("Refund retry created a duplicate refund")


if __name__ == "__main__":
    asyncio.run(verify(os.environ.get("STRIPE_TEST_SECRET_KEY", "")))
    print("Stripe sandbox payment, retrieval, refund and retry checks passed.")
