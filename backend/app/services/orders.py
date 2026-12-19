"""Order lifecycle (campus pickup model).

    pending ──seller accepts──▶ confirmed ──seller──▶ ready_for_collection ──seller, payment received──▶ completed
       │                           │                          │
       └────────── cancelled ◀─────┴──────────────────────────┘

Who may move an order along each edge is fixed here; the API never accepts a free-form status.
Stock is reserved when the order is placed and released if it is cancelled.
"""
from sqlalchemy.engine import Connection

from app.core.db import execute, row
from app.core.errors import AppError, conflict, forbidden, not_found
from app.services.common import notify, notify_admins

# (from, to) -> roles allowed. "buyer"/"seller" mean the buyer/seller of that specific order.
TRANSITIONS: dict[tuple[str, str], set[str]] = {
    ("pending", "confirmed"): {"seller"},
    ("pending", "cancelled"): {"buyer", "seller", "admin"},
    ("confirmed", "ready_for_collection"): {"seller"},
    ("confirmed", "cancelled"): {"seller", "admin"},
    ("ready_for_collection", "completed"): {"seller"},
    ("ready_for_collection", "cancelled"): {"seller", "admin"},
}

STATUS_LABEL = {
    "pending": "Pending", "confirmed": "Confirmed", "ready_for_collection": "Ready for collection",
    "completed": "Completed", "cancelled": "Cancelled",
}

_TIMESTAMP = {"confirmed": "confirmed_at", "ready_for_collection": "ready_at",
              "completed": "completed_at", "cancelled": "cancelled_at"}


def allowed_actions(order: dict, actor: str) -> list[str]:
    return [to for (frm, to), roles in TRANSITIONS.items() if frm == order["status"] and actor in roles]


def transition(conn: Connection, order_id: str, to_status: str, actor_id: str, actor_role: str,
               note: str | None = None) -> dict:
    order = row(conn, "select * from orders where id = cast(:id as uuid) for update", id=order_id)
    if not order:
        raise not_found("Order")
    if actor_role == "buyer" and str(order["buyer_id"]) != actor_id:
        raise not_found("Order")
    if actor_role == "seller" and str(order["seller_id"]) != actor_id:
        raise not_found("Order")

    frm = order["status"]
    if actor_role == "buyer" and to_status == "cancelled" and frm in ("confirmed", "ready_for_collection"):
        raise conflict("seller_accepted", "The seller has already accepted this order, so it can't be cancelled from the app. "
                                          "Contact the seller, or report a problem from the order page.")
    roles = TRANSITIONS.get((frm, to_status))
    if roles is None:
        raise conflict("invalid_transition", f"Cannot change an order from {STATUS_LABEL[frm]} to {STATUS_LABEL.get(to_status, to_status)}")
    if actor_role not in roles:
        raise forbidden(f"You cannot change this order to {STATUS_LABEL[to_status]}")

    if to_status == "cancelled":
        if not note or len(note.strip()) < 3:
            raise AppError(422, "reason_required", "A cancellation reason is required")
        # Release reserved stock.
        execute(conn, """update products p set stock = p.stock + oi.quantity
                         from order_items oi where oi.order_id = cast(:id as uuid) and oi.product_id = p.id""", id=order_id)
        # UPI orders: a confirmed payment becomes a refund for the admin to send; an unchecked one is flagged.
        from app.services.payments import on_order_cancelled
        on_order_cancelled(conn, order, note.strip(), actor_id)

    if to_status == "completed":
        if order["payment_method"] == "pay_on_collection":
            # The seller confirms they received the money at handover; record it as a verified cash payment.
            execute(conn, """insert into payments (order_id, provider, amount_paise, status, recorded_by, verified_at)
                             values (cast(:id as uuid), 'cash_on_collection', :amt, 'paid', cast(:by as uuid), now())""",
                    id=order_id, amt=order["total_paise"], by=actor_id)
            execute(conn, "update orders set payment_status = 'paid' where id = cast(:id as uuid)", id=order_id)
        elif order["payment_status"] != "paid":
            raise conflict("payment_pending", "Wait until CampCart confirms the buyer's UPI payment before completing this order")
        execute(conn, """update products p set sold_count = p.sold_count + oi.quantity
                         from order_items oi where oi.order_id = cast(:id as uuid) and oi.product_id = p.id""", id=order_id)

    ts = _TIMESTAMP[to_status]
    execute(conn, f"""update orders set status = cast(:to as order_status), {ts} = now(),
                      cancel_reason = case when :to = 'cancelled' then :note else cancel_reason end,
                      cancelled_by = case when :to = 'cancelled' then cast(:by as uuid) else cancelled_by end
                      where id = cast(:id as uuid)""", to=to_status, note=note, by=actor_id, id=order_id)
    execute(conn, """insert into order_status_history (order_id, from_status, to_status, actor_id, note)
                     values (cast(:id as uuid), cast(:f as order_status), cast(:t as order_status), cast(:by as uuid), :note)""",
            id=order_id, f=frm, t=to_status, by=actor_id, note=note)

    label = STATUS_LABEL[to_status]
    num = order["order_number"]
    data = {"order_id": order_id, "status": to_status}
    upi = order["payment_method"] == "admin_upi"
    total = f"₹{order['total_paise'] / 100:,.2f}".replace(".00", "")
    if actor_role != "buyer":
        body = f"Reason: {note}" if to_status == "cancelled" else ""
        if to_status == "confirmed" and upi:
            body = f"Pay {total} to CampCart's UPI now and enter the reference number in the app."
        if to_status == "ready_for_collection":
            body = f"Collect it at: {order['pickup_location']}"
        notify(conn, str(order["buyer_id"]), "order_status", f"Order {num}: {label}", body, data)
    if actor_role != "seller":
        notify(conn, str(order["seller_id"]), "order_status", f"Order {num}: {label}",
               f"Reason: {note}" if note else "", data)

    # Admins see every step. A cash completion is the seller's report of the money received.
    if to_status == "completed" and order["payment_method"] == "pay_on_collection":
        commission = f"₹{order['commission_paise'] / 100:,.2f}".replace(".00", "")
        notify_admins(conn, "cash_reported", f"Cash received for {num}",
                      f"The seller collected {total} in cash and owes {commission} commission.", data)
    elif actor_role != "admin":
        who = "Buyer" if actor_role == "buyer" else "Seller"
        notify_admins(conn, "order_status", f"Order {num}: {label}",
                      f"{who} action{f'. Reason: {note}' if to_status == 'cancelled' and note else ''}", data)
    return row(conn, "select * from orders where id = cast(:id as uuid)", id=order_id)
