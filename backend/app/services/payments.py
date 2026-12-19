"""Payments and the seller money ledger.

Two ways to pay:
  * pay_on_collection: the buyer pays the seller in cash at pickup; the seller confirms it when completing
    the order (that confirmation is the seller's report to CampCart);
  * admin_upi: once the seller accepts, the buyer pays CampCart's UPI ID and submits the UPI reference (UTR);
    an admin checks it against the bank app and approves or rejects it.

UPI payments to a personal UPI ID can't be verified by software, so nothing is marked paid without an
admin's approval, and a UTR can only be used once.

Money between CampCart and each seller is one running balance (see seller_balance()).
"""
from __future__ import annotations

import base64
import io
import re
from urllib.parse import quote

import qrcode
from qrcode.image.pure import PyPNGImage
from sqlalchemy.engine import Connection

from app.core.db import execute, row, rows, scalar
from app.core.errors import AppError, conflict, not_found
from app.services.common import notify, notify_admins

UPI_ID_RE = re.compile(r"^[A-Za-z0-9.\-_]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$")
UTR_RE = re.compile(r"^[0-9]{12}$")
# Order states in which the buyer pays CampCart's UPI (after the seller accepted).
UPI_PAYABLE_STATUSES = ("confirmed", "ready_for_collection")


def rupees(paise: int) -> str:
    return f"₹{paise / 100:,.2f}".replace(".00", "")


# ---------------------------------------------------------------- settings


def upi_settings(conn: Connection) -> dict:
    s = {r["key"]: r["value"] for r in rows(conn, """select key, value from platform_settings
                                                     where key in ('admin_upi_id', 'admin_upi_name')""")}
    upi_id = (s.get("admin_upi_id") or "").strip()
    return {"enabled": bool(upi_id), "upi_id": upi_id, "payee_name": (s.get("admin_upi_name") or "CampCart").strip() or "CampCart"}


def require_upi_enabled(conn: Connection) -> dict:
    s = upi_settings(conn)
    if not s["enabled"]:
        raise AppError(409, "upi_not_configured", "Paying by UPI isn't available yet. Choose cash at pickup.")
    return s


def upi_uri(upi_id: str, payee: str, amount_paise: int, note: str) -> str:
    """Standard UPI deep link; every UPI app (GPay, PhonePe, Paytm, BHIM…) understands it."""
    return (f"upi://pay?pa={quote(upi_id, safe='@.-_')}&pn={quote(payee)}&am={amount_paise / 100:.2f}"
            f"&cu=INR&tn={quote(note)}")


def qr_data_uri(text: str) -> str:
    img = qrcode.make(text, image_factory=PyPNGImage, box_size=8, border=2)
    buf = io.BytesIO()
    img.save(buf)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def upi_payment_block(conn: Connection, order: dict) -> dict | None:
    """What the buyer needs to pay an admin_upi order, or None when nothing is due."""
    if order["payment_method"] != "admin_upi" or order["payment_status"] != "pending" \
            or order["status"] not in UPI_PAYABLE_STATUSES:
        return None
    s = upi_settings(conn)
    if not s["enabled"]:
        return None
    note = f"CampCart {order['order_number']}"
    uri = upi_uri(s["upi_id"], s["payee_name"], order["total_paise"], note)
    return {"upi_id": s["upi_id"], "payee_name": s["payee_name"], "amount_paise": order["total_paise"], "note": note,
            "uri": uri, "qr": qr_data_uri(uri)}


def last_upi_claim(conn: Connection, order_id: str) -> dict | None:
    return row(conn, """select provider_payment_id as utr, status::text, failure_reason, created_at from payments
                        where order_id = cast(:o as uuid) and provider = 'admin_upi'
                        order by created_at desc limit 1""", o=order_id)


# ---------------------------------------------------------------- buyer: submit a UPI payment


def submit_upi_payment(conn: Connection, order_id: str, buyer_id: str, utr: str, proof_path: str | None) -> None:
    o = row(conn, "select * from orders where id = cast(:id as uuid) and buyer_id = cast(:u as uuid) for update", id=order_id, u=buyer_id)
    if not o:
        raise not_found("Order")
    if o["payment_method"] != "admin_upi":
        raise conflict("not_upi_order", "This order is paid in cash at pickup")
    if o["payment_status"] == "paid":
        raise conflict("already_paid", "This order is already paid")
    if o["status"] == "pending":
        raise conflict("wait_for_seller", "Pay after the seller accepts your order")
    if o["status"] not in UPI_PAYABLE_STATUSES:
        raise conflict("cannot_pay", "This order can no longer be paid")
    if not UTR_RE.match(utr):
        raise AppError(422, "invalid_utr", "Enter the 12-digit UPI reference number (UTR) from your payment app")
    if proof_path and not proof_path.startswith(f"{buyer_id}/"):
        raise AppError(422, "invalid_proof", "Upload the screenshot from this account")
    if scalar(conn, """select exists(select 1 from payments where order_id = cast(:o as uuid) and provider = 'admin_upi'
                                     and status = 'pending')""", o=order_id):
        raise conflict("claim_pending", "Your payment is already waiting for CampCart to confirm it")
    if scalar(conn, "select exists(select 1 from payments where provider = 'admin_upi' and provider_payment_id = :t)", t=utr):
        raise conflict("utr_used", "This UPI reference number has already been used")
    execute(conn, """insert into payments (order_id, provider, provider_payment_id, amount_paise, status, proof_path, recorded_by)
                     values (cast(:o as uuid), 'admin_upi', :t, :a, 'pending', :p, cast(:u as uuid))""",
            o=order_id, t=utr, a=o["total_paise"], p=proof_path, u=buyer_id)
    notify_admins(conn, "upi_payment_submitted", f"Check UPI payment for {o['order_number']}",
                  f"{rupees(o['total_paise'])} · UTR {utr}. Match it in your bank app, then approve or reject.",
                  {"order_id": order_id})


# ---------------------------------------------------------------- admin: review a UPI payment


def review_upi_payment(conn: Connection, payment_id: str, admin_id: str, approve: bool, reason: str | None) -> dict:
    p = row(conn, "select * from payments where id = cast(:id as uuid) and provider = 'admin_upi' for update", id=payment_id)
    if not p:
        raise not_found("Payment")
    if p["status"] != "pending":
        raise conflict("already_reviewed", "This payment was already reviewed")
    o = row(conn, "select * from orders where id = :id for update", id=p["order_id"])
    data = {"order_id": str(o["id"])}
    num = o["order_number"]
    if approve:
        execute(conn, """update payments set status = 'paid', verified_at = now(), recorded_by = cast(:a as uuid),
                         failure_reason = null where id = :id""", a=admin_id, id=p["id"])
        execute(conn, "update orders set payment_status = 'paid' where id = :id", id=o["id"])
        if o["status"] == "cancelled":
            # Money arrived for an order that was cancelled meanwhile: it must go back to the buyer.
            create_refund(conn, o, "Order was cancelled; payment must be returned", admin_id)
        else:
            notify(conn, str(o["buyer_id"]), "payment_confirmed", f"Payment confirmed for {num}",
                   "CampCart received your payment. Collect your items at the pickup point.", data)
            notify(conn, str(o["seller_id"]), "order_paid", f"Order {num} is paid",
                   "CampCart received the buyer's payment. Hand over the items; don't collect money.", data)
    else:
        if not reason or len(reason.strip()) < 3:
            raise AppError(422, "reason_required", "Tell the buyer why the payment was rejected")
        execute(conn, "update payments set status = 'failed', failure_reason = :r, recorded_by = cast(:a as uuid) where id = :id",
                r=reason.strip()[:500], a=admin_id, id=p["id"])
        notify(conn, str(o["buyer_id"]), "payment_rejected", f"Payment not found for {num}",
               f"{reason.strip()} Check the reference number and submit it again.", data)
    return row(conn, "select id::text, status::text, failure_reason from payments where id = :id", id=p["id"])


# ---------------------------------------------------------------- refunds (manual, by the admin)


def create_refund(conn: Connection, order: dict, reason: str, actor_id: str | None) -> None:
    pay = row(conn, "select id, amount_paise from payments where order_id = :o and provider = 'admin_upi' and status = 'paid'",
              o=order["id"])
    if not pay or scalar(conn, "select exists(select 1 from refunds where payment_id = :p and status in ('pending','processed'))", p=pay["id"]):
        return
    # processed_by is set when an admin records the refund as sent.
    execute(conn, """insert into refunds (payment_id, order_id, amount_paise, status, reason)
                     values (:p, :o, :a, 'pending', :r)""",
            p=pay["id"], o=order["id"], a=pay["amount_paise"], r=reason[:500])
    notify_admins(conn, "refund_needed", f"Refund {rupees(pay['amount_paise'])} for {order['order_number']}",
                  "Send the money back to the buyer by UPI, then record the reference on the order page.",
                  {"order_id": str(order["id"])})
    notify(conn, str(order["buyer_id"]), "refund", f"Refund coming for {order['order_number']}",
           "CampCart will send your money back by UPI.", {"order_id": str(order["id"])})


def complete_refund(conn: Connection, order_id: str, admin_id: str, reference: str) -> None:
    r = row(conn, """select rf.id, rf.payment_id, rf.amount_paise, o.order_number, o.buyer_id from refunds rf
                     join orders o on o.id = rf.order_id
                     where rf.order_id = cast(:o as uuid) and rf.status = 'pending' for update of rf""", o=order_id)
    if not r:
        raise conflict("no_pending_refund", "This order has no refund waiting")
    execute(conn, "update refunds set status = 'processed', provider_refund_id = :ref, processed_by = cast(:a as uuid) where id = :id",
            ref=reference, a=admin_id, id=r["id"])
    execute(conn, "update payments set status = 'refunded' where id = :id", id=r["payment_id"])
    execute(conn, "update orders set payment_status = 'refunded' where id = cast(:o as uuid)", o=order_id)
    notify(conn, str(r["buyer_id"]), "refund", f"Refund sent for {r['order_number']}",
           f"{rupees(r['amount_paise'])} was sent back to you. UPI reference {reference}.", {"order_id": order_id})


def on_order_cancelled(conn: Connection, order: dict, reason: str, actor_id: str) -> None:
    """Called by the order state machine when an order is cancelled."""
    if order["payment_method"] != "admin_upi":
        return
    if order["payment_status"] == "paid":
        create_refund(conn, order, f"Order cancelled: {reason}", actor_id)
        return
    pending = row(conn, """select provider_payment_id from payments where order_id = :o and provider = 'admin_upi'
                           and status = 'pending'""", o=order["id"])
    if pending:
        # The buyer says they paid but nobody has checked yet: let the admin decide.
        notify_admins(conn, "check_cancelled_payment", f"{order['order_number']} cancelled with a payment to check",
                      f"UTR {pending['provider_payment_id']}. If the money arrived, approve it and a refund will be created.",
                      {"order_id": str(order["id"])})


# ---------------------------------------------------------------- seller balance


def seller_balance(conn: Connection, seller_id: str) -> dict:
    """Running balance between CampCart and a seller. Positive: CampCart owes the seller.
    Negative: the seller owes CampCart."""
    b = row(conn, """
        select
          coalesce(sum(seller_earning_paise) filter (where payment_method = 'admin_upi' and payment_status = 'paid'
                                                     and status = 'completed'), 0) as upi_earnings_paise,
          coalesce(sum(commission_paise) filter (where payment_method = 'pay_on_collection' and status = 'completed'), 0)
            as cash_commission_paise
        from orders where seller_id = cast(:s as uuid)""", s=seller_id)
    s = row(conn, """select coalesce(sum(amount_paise) filter (where direction = 'to_seller'), 0) as paid_to_seller_paise,
                            coalesce(sum(amount_paise) filter (where direction = 'from_seller'), 0) as collected_from_seller_paise
                     from seller_settlements where seller_id = cast(:s as uuid)""", s=seller_id)
    balance = b["upi_earnings_paise"] - b["cash_commission_paise"] - s["paid_to_seller_paise"] + s["collected_from_seller_paise"]
    return {**b, **s, "balance_paise": balance,
            "owed_to_seller_paise": max(balance, 0), "owed_by_seller_paise": max(-balance, 0)}


def record_settlement(conn: Connection, seller_id: str, admin_id: str, direction: str, amount_paise: int,
                      method: str, reference: str | None, note: str | None, expected_balance_paise: int | None = None) -> dict:
    # The seller row lock serialises settlements for one seller, so two admins can't both act on the same balance.
    if not row(conn, "select 1 from seller_profiles where user_id = cast(:s as uuid) for update", s=seller_id):
        raise not_found("Seller")
    if expected_balance_paise is not None and seller_balance(conn, seller_id)["balance_paise"] != expected_balance_paise:
        raise conflict("balance_changed", "This seller's balance just changed (another admin may have recorded a payment). "
                                          "Reload and check it before recording this one.")
    sid = scalar(conn, """insert into seller_settlements (seller_id, direction, amount_paise, method, reference, note, recorded_by)
                          values (cast(:s as uuid), :d, :a, :m, :r, :n, cast(:by as uuid)) returning id::text""",
                 s=seller_id, d=direction, a=amount_paise, m=method, r=reference, n=note, by=admin_id)
    text = (f"CampCart paid you {rupees(amount_paise)}" if direction == "to_seller"
            else f"CampCart recorded {rupees(amount_paise)} commission from you")
    notify(conn, seller_id, "settlement", text, f"Reference: {reference}" if reference else "", {"settlement_id": sid})
    return {"id": sid, **seller_balance(conn, seller_id)}


def list_settlements(conn: Connection, seller_id: str, limit: int = 50) -> list[dict]:
    return rows(conn, """select st.id::text, st.direction, st.amount_paise, st.method, st.reference, st.note, st.created_at,
                                p.full_name as recorded_by_name
                         from seller_settlements st join profiles p on p.id = st.recorded_by
                         where st.seller_id = cast(:s as uuid) order by st.created_at desc limit :l""", s=seller_id, l=limit)
