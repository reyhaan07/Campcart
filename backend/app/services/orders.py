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
from app.services.common import notify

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
    roles = TRANSITIONS.get((frm, to_status))
    if roles is None:
        raise conflict("invalid_transition", f"Cannot change an order from {STATUS_LABEL[frm]} to {STATUS_LABEL.get(to_status, to_status)}")
    if actor_role not in roles:
        raise forbidden(f"You cannot change this order to {STATUS_LABEL[to_status]}")

    if to_status == "confirmed" and order["payment_method"] == "online" and order["payment_status"] != "paid":
        raise conflict("payment_pending", "Wait until the buyer has paid online before accepting this order")

    if to_status == "cancelled":
        if not note or len(note.strip()) < 3:
            raise AppError(422, "reason_required", "A cancellation reason is required")
        # Release reserved stock.
        execute(conn, """update products p set stock = p.stock + oi.quantity
                         from order_items oi where oi.order_id = cast(:id as uuid) and oi.product_id = p.id""", id=order_id)
        if order["payment_status"] == "paid" and order["payment_method"] == "online":
            # Full refund through the gateway. A gateway failure is recorded for admins, never blocks the cancel.
            from app.services.payments import refund_order
            refund_order(conn, order_id, f"Order cancelled: {note.strip()}", actor_id)
        elif order["payment_method"] == "online" and order["payment_status"] == "pending":
            execute(conn, "update orders set payment_status = 'failed' where id = cast(:id as uuid)", id=order_id)

    if to_status == "completed":
        if order["payment_method"] == "pay_on_collection":
            # The seller confirms they received the money at handover; record it as a verified cash payment.
            execute(conn, """insert into payments (order_id, provider, amount_paise, status, recorded_by, verified_at)
                             values (cast(:id as uuid), 'cash_on_collection', :amt, 'paid', cast(:by as uuid), now())""",
                    id=order_id, amt=order["total_paise"], by=actor_id)
            execute(conn, "update orders set payment_status = 'paid' where id = cast(:id as uuid)", id=order_id)
        elif order["payment_status"] != "paid":
            raise conflict("payment_pending", "This order cannot be completed until payment is verified")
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
    if actor_role != "buyer":
        body = f"Reason: {note}" if to_status == "cancelled" else ""
        if to_status == "ready_for_collection":
            body = f"Collect it at: {order['pickup_location']}"
        notify(conn, str(order["buyer_id"]), "order_status", f"Order {num}: {label}", body, data)
    if actor_role != "seller":
        notify(conn, str(order["seller_id"]), "order_status", f"Order {num}: {label}",
               f"Reason: {note}" if note else "", data)
    return row(conn, "select * from orders where id = cast(:id as uuid)", id=order_id)
