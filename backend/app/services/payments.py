"""Online payments (Razorpay).

Off unless PAYMENT_PROVIDER=razorpay and RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are set. Test-mode keys
(rzp_test_...) work without KYC; switching to live keys needs no code change.

Rules this module enforces:
  * the gateway order is created on the backend with the amount from the database, never from the client;
  * a payment is marked 'paid' only after verifying Razorpay's signature (checkout callback) or the
    webhook signature, and only if the gateway amount matches;
  * marking paid is idempotent (callback and webhook can both arrive, in any order);
  * a payment that arrives after its order was cancelled is refunded automatically;
  * card/UPI details never touch our servers, and the key secret never leaves the backend.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging

import httpx
from sqlalchemy.engine import Connection

from app.core.config import get_settings
from app.core.db import execute, row, rows
from app.core.errors import AppError
from app.services.common import notify, notify_admins

log = logging.getLogger("campcart.payments")

RAZORPAY_API = "https://api.razorpay.com/v1"
# Unpaid online orders hold stock; release it if the buyer hasn't paid within this many minutes.
UNPAID_EXPIRY_MINUTES = 30

# Tests replace this with an httpx.MockTransport.
_transport: httpx.BaseTransport | None = None


class RazorpayProvider:
    name = "razorpay"

    def __init__(self, key_id: str, key_secret: str, webhook_secret: str):
        self.key_id, self._secret, self._webhook_secret = key_id, key_secret, webhook_secret

    def _client(self) -> httpx.Client:
        return httpx.Client(base_url=RAZORPAY_API, auth=(self.key_id, self._secret), timeout=15, transport=_transport)

    def _call(self, method: str, path: str, body: dict | None = None) -> dict:
        try:
            with self._client() as c:
                r = c.request(method, path, json=body)
        except httpx.HTTPError as e:
            log.warning("razorpay unreachable: %s", e)
            raise AppError(502, "payment_gateway_unavailable", "The payment service is not responding. Try again in a minute.") from e
        if r.status_code >= 400:
            desc = (r.json().get("error") or {}).get("description", "") if r.headers.get("content-type", "").startswith("application/json") else ""
            log.warning("razorpay %s %s -> %s %s", method, path, r.status_code, desc)
            raise AppError(502, "payment_gateway_error", f"The payment service refused the request. {desc}".strip())
        return r.json()

    def create_order(self, amount_paise: int, receipt: str, notes: dict) -> dict:
        return self._call("POST", "/orders", {"amount": amount_paise, "currency": "INR", "receipt": receipt[:40], "notes": notes})

    def refund(self, payment_id: str, amount_paise: int, notes: dict) -> dict:
        return self._call("POST", f"/payments/{payment_id}/refund", {"amount": amount_paise, "notes": notes})

    def verify_payment_signature(self, order_id: str, payment_id: str, signature: str) -> bool:
        expected = hmac.new(self._secret.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, signature or "")

    def verify_webhook_signature(self, raw_body: bytes, signature: str) -> bool:
        if not self._webhook_secret:
            return False
        expected = hmac.new(self._webhook_secret.encode(), raw_body, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, signature or "")


def online_payments_enabled() -> bool:
    s = get_settings()
    return s.payment_provider == "razorpay" and bool(s.razorpay_key_id and s.razorpay_key_secret)


def get_provider() -> RazorpayProvider:
    if not online_payments_enabled():
        raise AppError(503, "payments_not_configured", "Online payments are not available yet. Choose pay on collection.")
    s = get_settings()
    return RazorpayProvider(s.razorpay_key_id, s.razorpay_key_secret, s.razorpay_webhook_secret)


# ---------------------------------------------------------------- order payment state


def start_payment(conn: Connection, order: dict) -> dict:
    """Return the pending Razorpay order for this CampCart order, creating it if needed (idempotent)."""
    existing = row(conn, """select provider_order_id, amount_paise from payments
                            where order_id = cast(:o as uuid) and provider = 'razorpay' and status = 'pending'
                              and provider_order_id is not null
                            order by created_at desc limit 1""", o=str(order["id"]))
    if existing and existing["amount_paise"] == order["total_paise"]:
        return existing
    gw = get_provider().create_order(order["total_paise"], order["order_number"],
                                     {"campcart_order_id": str(order["id"]), "order_number": order["order_number"]})
    execute(conn, """insert into payments (order_id, provider, provider_order_id, amount_paise, status)
                     values (cast(:o as uuid), 'razorpay', :po, :amt, 'pending')""",
            o=str(order["id"]), po=gw["id"], amt=order["total_paise"])
    return {"provider_order_id": gw["id"], "amount_paise": order["total_paise"]}


def mark_paid(conn: Connection, provider_order_id: str, provider_payment_id: str,
              gateway_amount_paise: int | None, source: str, raw: dict | None = None) -> dict | None:
    """Record a verified payment. Safe to call repeatedly (checkout callback + webhook)."""
    pay = row(conn, """select * from payments where provider = 'razorpay' and provider_order_id = :po
                       order by created_at desc limit 1 for update""", po=provider_order_id)
    if not pay:
        log.warning("payment for unknown razorpay order %s", provider_order_id)
        return None
    if pay["status"] in ("paid", "refunded"):
        return pay
    order = row(conn, "select * from orders where id = :id for update", id=pay["order_id"])
    if gateway_amount_paise is not None and gateway_amount_paise != pay["amount_paise"]:
        execute(conn, "update payments set status = 'failed', failure_reason = :r, raw_event = cast(:raw as jsonb) where id = :id",
                r=f"Amount mismatch: gateway {gateway_amount_paise}, expected {pay['amount_paise']}",
                raw=json.dumps(raw or {}), id=pay["id"])
        notify_admins(conn, "payment_mismatch", f"Payment amount mismatch on {order['order_number']}",
                      "Check this payment in the Razorpay dashboard.", {"order_id": str(order["id"])})
        return None

    execute(conn, """update payments set status = 'paid', provider_payment_id = :pp, verified_at = now(),
                     failure_reason = null, raw_event = cast(:raw as jsonb) where id = :id""",
            pp=provider_payment_id, raw=json.dumps({"source": source, **(raw or {})}), id=pay["id"])
    num = order["order_number"]

    if order["status"] == "cancelled":
        # Paid after the order was cancelled (e.g. after it expired): give the money back.
        execute(conn, "update orders set payment_status = 'paid' where id = :id", id=order["id"])
        refund_order(conn, str(order["id"]), "Order was cancelled before payment completed", None)
        return pay

    execute(conn, "update orders set payment_status = 'paid' where id = :id", id=order["id"])
    data = {"order_id": str(order["id"])}
    notify(conn, str(order["buyer_id"]), "payment_received", f"Payment received for {num}", "The seller will confirm your order soon.", data)
    notify(conn, str(order["seller_id"]), "order_paid", f"Order {num} is paid", "The buyer paid online. Accept the order.", data)
    return pay


def mark_failed(conn: Connection, provider_order_id: str, reason: str, raw: dict | None = None) -> None:
    execute(conn, """update payments set failure_reason = :r, raw_event = cast(:raw as jsonb)
                     where provider = 'razorpay' and provider_order_id = :po and status = 'pending'""",
            r=reason[:500], raw=json.dumps(raw or {}), po=provider_order_id)


def refund_order(conn: Connection, order_id: str, reason: str, actor_id: str | None) -> dict | None:
    """Refund the paid online payment of an order in full. Never raises for gateway errors: a failed
    refund is recorded and admins are notified, so cancelling an order always succeeds."""
    pay = row(conn, """select * from payments where order_id = cast(:o as uuid) and provider = 'razorpay' and status = 'paid'
                       for update""", o=order_id)
    if not pay:
        return None
    order = row(conn, "select order_number, buyer_id from orders where id = cast(:o as uuid)", o=order_id)
    refund_id = row(conn, """insert into refunds (payment_id, order_id, amount_paise, status, reason, processed_by)
                             values (:p, cast(:o as uuid), :amt, 'pending', :r, cast(:by as uuid)) returning id""",
                    p=pay["id"], o=order_id, amt=pay["amount_paise"], r=reason[:500], by=actor_id)["id"]
    try:
        gw = get_provider().refund(pay["provider_payment_id"], pay["amount_paise"],
                                   {"campcart_order_id": order_id, "reason": reason[:200]})
    except AppError as e:
        execute(conn, "update refunds set status = 'failed' where id = :id", id=refund_id)
        notify_admins(conn, "refund_failed", f"Refund failed for {order['order_number']}",
                      f"{e.message} Retry it from Finance.", {"order_id": order_id})
        return {"status": "failed"}
    status = "processed" if gw.get("status") == "processed" else "pending"
    execute(conn, "update refunds set status = :s, provider_refund_id = :rid where id = :id", s=status, rid=gw.get("id"), id=refund_id)
    execute(conn, "update payments set status = 'refunded' where id = :id", id=pay["id"])
    execute(conn, "update orders set payment_status = 'refunded' where id = cast(:o as uuid)", o=order_id)
    notify(conn, str(order["buyer_id"]), "refund", f"Refund started for {order['order_number']}",
           "The money goes back to your original payment method, usually within 5–7 working days.", {"order_id": order_id})
    return {"status": status, "provider_refund_id": gw.get("id")}


def update_refund(conn: Connection, provider_refund_id: str, status: str) -> None:
    changed = execute(conn, "update refunds set status = :s where provider_refund_id = :r and status <> :s", s=status, r=provider_refund_id)
    if changed and status == "failed":
        r = row(conn, """select o.id::text, o.order_number from refunds rf join orders o on o.id = rf.order_id
                         where rf.provider_refund_id = :r""", r=provider_refund_id)
        if r:
            notify_admins(conn, "refund_failed", f"Refund failed for {r['order_number']}",
                          "Razorpay reported the refund failed. Retry it from the order page.", {"order_id": r["id"]})


def expire_unpaid_orders(conn: Connection) -> int:
    """Cancel online orders left unpaid too long and release their stock. Cheap; called on hot paths."""
    stale = rows(conn, """select id::text, order_number, buyer_id::text from orders
                          where payment_method = 'online' and payment_status = 'pending' and status = 'pending'
                            and created_at < now() - make_interval(mins => :m)
                          for update skip locked""", m=UNPAID_EXPIRY_MINUTES)
    for o in stale:
        execute(conn, """update products p set stock = p.stock + oi.quantity
                         from order_items oi where oi.order_id = cast(:id as uuid) and oi.product_id = p.id""", id=o["id"])
        execute(conn, """update orders set status = 'cancelled', cancelled_at = now(), payment_status = 'failed',
                         cancel_reason = 'Payment not completed in time' where id = cast(:id as uuid)""", id=o["id"])
        execute(conn, """insert into order_status_history (order_id, from_status, to_status, actor_id, note)
                         values (cast(:id as uuid), 'pending', 'cancelled', null, 'Payment not completed in time')""", id=o["id"])
        notify(conn, o["buyer_id"], "order_status", f"Order {o['order_number']} cancelled",
               f"It wasn't paid within {UNPAID_EXPIRY_MINUTES} minutes, so the items were released.", {"order_id": o["id"]})
    return len(stale)
