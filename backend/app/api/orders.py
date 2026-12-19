"""Buyer side: checkout, order history, cancellation, reviews."""
import uuid
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.engine import Connection

from app.core.db import execute, get_db, row, rows, scalar
from app.core.errors import AppError, bad_request, conflict, not_found
from app.core.security import CurrentUser, get_current_user
from app.schemas.requests import CancelRequest, CheckoutRequest, ReviewIn, UpiPaymentIn
from app.services import orders as order_svc
from app.services.common import (Page, commission_rate_bps, effective_price, fetch_images, notify,
                                 notify_admins, page_params, split_commission)
from app.services import payments as pay_svc

router = APIRouter(prefix="/orders", tags=["orders"])

ORDER_COLUMNS = """
  o.id::text, o.order_number, o.checkout_id::text, o.status::text, o.payment_method::text, o.payment_status::text,
  o.subtotal_paise, o.total_paise, o.contact_name, o.contact_phone, o.buyer_note, o.pickup_location,
  o.cancel_reason, o.confirmed_at, o.ready_at, o.completed_at, o.cancelled_at, o.created_at,
  o.buyer_id::text, o.seller_id::text, s.store_name
"""


def order_detail(conn: Connection, order_id: str) -> dict:
    o = row(conn, f"select {ORDER_COLUMNS} from orders o join seller_profiles s on s.user_id = o.seller_id where o.id = cast(:id as uuid)", id=order_id)
    o["items"] = rows(conn, """select product_id::text, product_name, unit_price_paise, quantity, line_total_paise
                               from order_items where order_id = cast(:id as uuid)""", id=order_id)
    imgs = fetch_images(conn, [i["product_id"] for i in o["items"]])
    for i in o["items"]:
        lst = imgs.get(i["product_id"], [])
        i["image_url"] = lst[0]["url"] if lst else None
    o["history"] = rows(conn, """select from_status::text, to_status::text, note, created_at from order_status_history
                                 where order_id = cast(:id as uuid) order by created_at""", id=order_id)
    o["payments"] = rows(conn, """select id::text, provider, provider_payment_id as reference, proof_path is not null as has_proof, amount_paise, status::text, failure_reason,
                                         verified_at, created_at from payments
                                  where order_id = cast(:id as uuid) order by created_at""", id=order_id)
    o["refunds"] = rows(conn, """select amount_paise, status, reason, provider_refund_id as reference, created_at, updated_at
                                 from refunds where order_id = cast(:id as uuid) order by created_at""", id=order_id)
    o["upi_claim"] = pay_svc.last_upi_claim(conn, order_id) if o["payment_method"] == "admin_upi" else None
    return o


@router.post("/checkout", status_code=201)
def checkout(body: CheckoutRequest, user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    # The buyer's mobile number is compulsory (sellers call it to arrange pickup).
    if not (scalar(conn, "select phone from profiles where id = cast(:u as uuid)", u=user.id) or "").strip():
        raise conflict("phone_required", "Add your mobile number in your profile before placing an order.")
    if body.payment_method == "admin_upi":
        pay_svc.require_upi_enabled(conn)

    # Idempotency: a retried request (double tap, network retry) returns the orders already created.
    # The lock makes a second request that arrives while the first is still running wait for it,
    # then return its orders, instead of failing on the unique key.
    execute(conn, "select pg_advisory_xact_lock(hashtextextended(:k, 0))", k=f"checkout:{user.id}:{body.idempotency_key}")
    existing = rows(conn, "select id::text from orders where buyer_id = cast(:u as uuid) and idempotency_key = :k",
                    u=user.id, k=body.idempotency_key)
    if existing:
        orders = [order_detail(conn, o["id"]) for o in existing]
        return {"checkout_id": orders[0]["checkout_id"], "orders": orders, "duplicate": True}

    from_cart = body.items is None
    if from_cart:
        wanted = {r["product_id"]: r["quantity"] for r in rows(
            conn, "select product_id::text, quantity from cart_items where user_id = cast(:u as uuid)", u=user.id)}
    else:
        wanted = {}
        for it in body.items:
            wanted[str(it.product_id)] = wanted.get(str(it.product_id), 0) + it.quantity
    if not wanted:
        raise bad_request("empty_cart", "Your cart is empty")

    # Lock the product rows (in a fixed order to avoid deadlocks) so stock can't be oversold.
    products = rows(conn, """
        select p.id::text, p.name, p.price_paise, p.discount_price_paise, p.stock, p.seller_id::text,
               s.pickup_location,
               (p.status = 'approved' and s.status = 'approved' and sp.status = 'active' and c.is_active) as available
        from products p
        join seller_profiles s on s.user_id = p.seller_id
        join profiles sp on sp.id = p.seller_id
        join categories c on c.id = p.category_id
        where p.id = any(cast(:ids as uuid[])) order by p.id for update of p""", ids=list(wanted))
    by_id = {p["id"]: p for p in products}

    problems = []
    for pid, qty in wanted.items():
        p = by_id.get(pid)
        if not p or not p["available"]:
            problems.append({"product_id": pid, "issue": "unavailable"})
        elif p["seller_id"] == user.id:
            problems.append({"product_id": pid, "issue": "own_product"})
        elif p["stock"] < qty:
            problems.append({"product_id": pid, "issue": "insufficient_stock", "available": p["stock"]})
        elif qty > 99:
            problems.append({"product_id": pid, "issue": "quantity_limit"})
    if problems:
        raise AppError(409, "checkout_unavailable", "Some items can't be ordered. Review your cart.", problems)

    rate = commission_rate_bps(conn)
    checkout_id = str(uuid.uuid4())
    by_seller: dict[str, list[tuple[dict, int]]] = {}
    for pid, qty in wanted.items():
        p = by_id[pid]
        by_seller.setdefault(p["seller_id"], []).append((p, qty))

    created = []
    for seller_id, lines in by_seller.items():
        subtotal = sum(effective_price(p) * q for p, q in lines)  # prices come from the DB, never the client
        commission, earning = split_commission(subtotal, rate)
        order_id = scalar(conn, """
            insert into orders (checkout_id, idempotency_key, buyer_id, seller_id, payment_method, subtotal_paise,
                                commission_rate_bps, commission_paise, seller_earning_paise, total_paise,
                                contact_name, contact_phone, buyer_note, pickup_location)
            values (cast(:cid as uuid), :k, cast(:b as uuid), cast(:s as uuid), cast(:pm as payment_method), :sub,
                    :rate, :com, :earn, :sub, :cn, :cp, :note, :loc)
            returning id::text""",
            cid=checkout_id, k=body.idempotency_key, b=user.id, s=seller_id, pm=body.payment_method, sub=subtotal,
            rate=rate, com=commission, earn=earning, cn=body.contact_name, cp=body.contact_phone,
            note=body.buyer_note, loc=lines[0][0]["pickup_location"])
        for p, q in lines:
            price = effective_price(p)
            execute(conn, """insert into order_items (order_id, product_id, product_name, unit_price_paise, quantity, line_total_paise)
                             values (cast(:o as uuid), cast(:p as uuid), :n, :up, :q, :lt)""",
                    o=order_id, p=p["id"], n=p["name"], up=price, q=q, lt=price * q)
            n = execute(conn, "update products set stock = stock - :q where id = cast(:p as uuid) and stock >= :q", q=q, p=p["id"])
            if n != 1:  # defence in depth; the row lock above should make this impossible
                raise conflict("insufficient_stock", "Stock changed during checkout. Try again.")
        execute(conn, """insert into order_status_history (order_id, from_status, to_status, actor_id, note)
                         values (cast(:o as uuid), null, 'pending', cast(:u as uuid), 'Order placed')""", o=order_id, u=user.id)
        number = scalar(conn, "select order_number from orders where id = cast(:o as uuid)", o=order_id)
        notify(conn, seller_id, "new_order", f"New order {number}", f"{sum(q for _, q in lines)} item(s). Accept or reject it.", {"order_id": order_id})
        notify(conn, user.id, "order_placed", f"Order {number} placed", "The seller will confirm it soon.", {"order_id": order_id})
        notify_admins(conn, "new_order", f"New order {number}", "", {"order_id": order_id})
        created.append(order_id)

    if from_cart:
        execute(conn, "delete from cart_items where user_id = cast(:u as uuid) and product_id = any(cast(:ids as uuid[]))",
                u=user.id, ids=list(wanted))
    return {"checkout_id": checkout_id, "orders": [order_detail(conn, o) for o in created], "duplicate": False}


@router.get("")
def my_orders(status: Literal["pending", "confirmed", "ready_for_collection", "completed", "cancelled"] | None = None,
              pg: Page = Depends(page_params), user: CurrentUser = Depends(get_current_user),
              conn: Connection = Depends(get_db)):
    w = "and o.status = cast(:st as order_status)" if status else ""
    total = scalar(conn, f"select count(*) from orders o where o.buyer_id = cast(:u as uuid) {w}", u=user.id, st=status)
    items = rows(conn, f"""select {ORDER_COLUMNS},
                             (select count(*) from order_items oi where oi.order_id = o.id) as item_count
                           from orders o join seller_profiles s on s.user_id = o.seller_id
                           where o.buyer_id = cast(:u as uuid) {w}
                           order by o.created_at desc limit :l offset :off""",
                 u=user.id, st=status, l=pg.page_size, off=pg.offset)
    return pg.wrap(items, total)


@router.get("/{order_id}")
def get_order(order_id: UUID, user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    owns = scalar(conn, "select exists(select 1 from orders where id = cast(:id as uuid) and buyer_id = cast(:u as uuid))",
                  id=str(order_id), u=user.id)
    if not owns:
        raise not_found("Order")  # 404 rather than 403 so order ids can't be probed
    o = order_detail(conn, str(order_id))
    o["can_cancel"] = "cancelled" in order_svc.allowed_actions(o, "buyer")
    o["upi_payment"] = pay_svc.upi_payment_block(conn, o)  # QR + UPI link when the buyer has to pay CampCart
    o["reviewed_product_ids"] = [r["product_id"] for r in rows(
        conn, "select product_id::text from reviews where order_id = cast(:id as uuid)", id=str(order_id))]
    return o


@router.post("/{order_id}/cancel")
def cancel_order(order_id: UUID, body: CancelRequest, user: CurrentUser = Depends(get_current_user),
                 conn: Connection = Depends(get_db)):
    order_svc.transition(conn, str(order_id), "cancelled", user.id, "buyer", body.reason)
    return order_detail(conn, str(order_id))


@router.post("/{order_id}/upi-payment")
def submit_upi_payment(order_id: UUID, body: UpiPaymentIn, user: CurrentUser = Depends(get_current_user),
                       conn: Connection = Depends(get_db)):
    """Buyer reports a UPI payment to CampCart (UTR + optional screenshot); an admin confirms it."""
    pay_svc.submit_upi_payment(conn, str(order_id), user.id, body.utr, body.proof_path)
    return get_order(order_id, user, conn)


@router.post("/{order_id}/reviews", status_code=201)
def add_review(order_id: UUID, body: ReviewIn, user: CurrentUser = Depends(get_current_user),
               conn: Connection = Depends(get_db)):
    ok = scalar(conn, """select exists(select 1 from orders o join order_items oi on oi.order_id = o.id
                         where o.id = cast(:o as uuid) and o.buyer_id = cast(:u as uuid) and o.status = 'completed'
                           and oi.product_id = cast(:p as uuid))""", o=str(order_id), u=user.id, p=str(body.product_id))
    if not ok:
        raise bad_request("not_reviewable", "You can review only products from your completed orders")
    exists = scalar(conn, "select exists(select 1 from reviews where order_id = cast(:o as uuid) and product_id = cast(:p as uuid))",
                    o=str(order_id), p=str(body.product_id))
    if exists:
        raise conflict("already_reviewed", "You have already reviewed this product for this order")
    execute(conn, """insert into reviews (product_id, order_id, buyer_id, rating, comment)
                     values (cast(:p as uuid), cast(:o as uuid), cast(:u as uuid), :r, :c)""",
            p=str(body.product_id), o=str(order_id), u=user.id, r=body.rating, c=body.comment)
    return {"ok": True}
