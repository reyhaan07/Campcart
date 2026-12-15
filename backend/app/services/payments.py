"""Online payment integration point. ON HOLD.

No gateway is configured, so online payment is refused at checkout. Orders use pay-on-collection,
where the seller records a verified cash/UPI payment when completing the order.

To add a gateway (Cashfree sandbox recommended), implement PaymentProvider and register it in
get_provider(). Rules the implementation must follow:
  * create the gateway order on the backend with the amount from the database, never from the client;
  * mark a payment 'paid' only after verifying the gateway signature / webhook on the backend;
  * store gateway ids, use the order id as the idempotency key, and ignore duplicate webhooks;
  * never store card data or expose the gateway secret to the apps.
"""
from typing import Protocol

from app.core.config import get_settings
from app.core.errors import AppError


class PaymentProvider(Protocol):
    name: str

    def create_payment_order(self, order_id: str, amount_paise: int, customer: dict) -> dict: ...
    def verify_webhook(self, raw_body: bytes, headers: dict) -> dict: ...
    def refund(self, provider_payment_id: str, amount_paise: int, reason: str) -> dict: ...


def get_provider() -> PaymentProvider:
    name = get_settings().payment_provider
    raise AppError(503, "payments_not_configured",
                   "Online payments are not available yet. Choose pay on collection."
                   if not name else f"Payment provider '{name}' is not implemented")


def online_payments_enabled() -> bool:
    return False
