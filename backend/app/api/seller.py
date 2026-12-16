"""Seller side: application, dashboard, listings, order fulfilment, earnings and payouts."""
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.engine import Connection

from app.core.db import execute, get_db, row, rows, scalar
from app.core.errors import bad_request, conflict, forbidden, not_found
from app.core.security import CurrentUser, get_current_user, require_seller
from app.schemas.requests import (CancelRequest, CompleteOrder, ComplaintMessage, OrderNote, PayoutRequest,
                                  ProductIn, ProductPatch, SellerApplication, SellerProfileUpdate)
from app.services import orders as order_svc
from app.services.common import Page, fetch_images, notify, notify_admins, page_params, validate_upload_path
from app.api.orders import ORDER_COLUMNS, order_detail

router = APIRouter(prefix="/seller", tags=["seller"])

# ---------------------------------------------------------------- application


@router.post("/apply", status_code=201)
def apply(body: SellerApplication, user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    current = row(conn, "select status::text from seller_profiles where user_id = cast(:u as uuid)", u=user.id)
    if current and current["status"] in ("pending", "approved"):
        raise conflict("already_applied", "You already have a seller application" if current["status"] == "pending" else "You are already a seller")
    if current and current["status"] == "suspended":
        raise forbidden("Your seller account is suspended. Contact support.")
    taken = scalar(conn, "select exists(select 1 from seller_profiles where lower(store_name) = lower(:n) and user_id <> cast(:u as uuid))",
                   n=body.store_name, u=user.id)
    if taken:
        raise conflict("store_name_taken", "That store name is already taken")
    for d in body.documents:
        validate_upload_path(conn, "seller-documents", d.storage_path, user.id)

    params = dict(u=user.id, n=body.store_name, d=body.description, c=body.college_id_number, dep=body.department, loc=body.pickup_location)
    if current:  # re-applying after rejection
        execute(conn, """update seller_profiles set store_name = :n, description = :d, college_id_number = :c, department = :dep,
                         pickup_location = :loc, status = 'pending', rejection_reason = null, reviewed_by = null,
                         reviewed_at = null, accepted_terms_at = now() where user_id = cast(:u as uuid)""", **params)
        execute(conn, "delete from seller_verification_documents where seller_id = cast(:u as uuid)", u=user.id)
    else:
        execute(conn, """insert into seller_profiles (user_id, store_name, description, college_id_number, department, pickup_location, accepted_terms_at)
                         values (cast(:u as uuid), :n, :d, :c, :dep, :loc, now())""", **params)
    for d in body.documents:
        execute(conn, "insert into seller_verification_documents (seller_id, doc_type, storage_path) values (cast(:u as uuid), :t, :p)",
                u=user.id, t=d.doc_type, p=d.storage_path)
    notify_admins(conn, "seller_application", "New seller application", body.store_name, {"seller_id": user.id})
    return {"status": "pending"}


@router.get("/application")
def application(user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    s = row(conn, """select store_name, description, college_id_number, department, pickup_location, status::text,
                     rejection_reason, reviewed_at, created_at from seller_profiles where user_id = cast(:u as uuid)""", u=user.id)
    if not s:
        return {"status": "none"}
    s["documents"] = rows(conn, "select doc_type, storage_path, created_at from seller_verification_documents where seller_id = cast(:u as uuid)", u=user.id)
    return s


@router.patch("/profile")
def update_profile(body: SellerProfileUpdate, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    if body.description is not None:
        execute(conn, "update seller_profiles set description = :d where user_id = cast(:u as uuid)", d=body.description, u=user.id)
    if body.pickup_location is not None:
        execute(conn, "update seller_profiles set pickup_location = :l where user_id = cast(:u as uuid)", l=body.pickup_location, u=user.id)
    return application(user, conn)

# ---------------------------------------------------------------- dashboard & earnings


def earnings_summary(conn: Connection, seller_id: str) -> dict:
    e = row(conn, """
        select
          coalesce(sum(subtotal_paise) filter (where status = 'completed'), 0) as gross_sales_paise,
          coalesce(sum(subtotal_paise) filter (where status <> 'cancelled'), 0) as gross_transaction_value_paise,
          coalesce(sum(commission_paise) filter (where status = 'completed'), 0) as commission_paise,
          coalesce(sum(seller_earning_paise) filter (where status = 'completed' and payment_status = 'paid'), 0) as completed_earnings_paise,
          coalesce(sum(seller_earning_paise) filter (where status in ('pending','confirmed','ready_for_collection')), 0) as pending_earnings_paise
        from orders where seller_id = cast(:s as uuid)""", s=seller_id)
    e["refund_deductions_paise"] = scalar(conn, """select coalesce(sum(r.amount_paise), 0) from refunds r join orders o on o.id = r.order_id
                                                   where o.seller_id = cast(:s as uuid) and r.status = 'processed'""", s=seller_id)
    p = row(conn, """select coalesce(sum(amount_paise) filter (where status = 'paid'), 0) as paid,
                            coalesce(sum(amount_paise) filter (where status in ('requested','processing')), 0) as in_progress
                     from seller_payouts where seller_id = cast(:s as uuid)""", s=seller_id)
    e["net_earnings_paise"] = e["completed_earnings_paise"] - e["refund_deductions_paise"]
    e["completed_payouts_paise"] = p["paid"]
    e["pending_payouts_paise"] = p["in_progress"]
    e["available_for_payout_paise"] = max(0, e["net_earnings_paise"] - p["paid"] - p["in_progress"])
    return e


@router.get("/dashboard")
def dashboard(user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    products = row(conn, """
        select count(*) as total,
               count(*) filter (where status = 'approved') as active,
               count(*) filter (where status in ('submitted','under_review')) as pending_approval,
               count(*) filter (where status = 'rejected') as rejected,
               count(*) filter (where status = 'draft') as drafts,
               count(*) filter (where status = 'approved' and stock = 0) as out_of_stock
        from products where seller_id = cast(:s as uuid)""", s=user.id)
    orders = row(conn, """
        select count(*) as total,
               count(*) filter (where status in ('pending','confirmed','ready_for_collection')) as pending,
               count(*) filter (where status = 'pending') as awaiting_acceptance,
               count(*) filter (where status = 'completed') as completed,
               count(*) filter (where status = 'cancelled') as cancelled
        from orders where seller_id = cast(:s as uuid)""", s=user.id)
    recent = rows(conn, """
        (select 'order' as kind, order_number as ref, status::text as status, updated_at as at, id::text as id
           from orders where seller_id = cast(:s as uuid) order by updated_at desc limit 8)
        union all
        (select 'product', name, status::text, updated_at, id::text
           from products where seller_id = cast(:s as uuid) order by updated_at desc limit 8)
        order by at desc limit 10""", s=user.id)
    return {"products": products, "orders": orders, "earnings": earnings_summary(conn, user.id), "recent_activity": recent}


@router.get("/earnings")
def earnings(pg: Page = Depends(page_params), user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    total = scalar(conn, "select count(*) from orders where seller_id = cast(:s as uuid) and status = 'completed'", s=user.id)
    tx = rows(conn, """select id::text, order_number, subtotal_paise, commission_rate_bps, commission_paise,
                              seller_earning_paise, payment_status::text, completed_at
                       from orders where seller_id = cast(:s as uuid) and status = 'completed'
                       order by completed_at desc limit :l offset :o""", s=user.id, l=pg.page_size, o=pg.offset)
    payouts = rows(conn, """select id::text, amount_paise, status::text, reference, note, processed_at, created_at
                            from seller_payouts where seller_id = cast(:s as uuid) order by created_at desc limit 50""", s=user.id)
    return {"summary": earnings_summary(conn, user.id), "transactions": pg.wrap(tx, total), "payouts": payouts}


@router.post("/payouts", status_code=201)
def request_payout(body: PayoutRequest, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    # Serialise payout requests per seller so two parallel requests can't both pass the balance check.
    execute(conn, "select 1 from seller_profiles where user_id = cast(:s as uuid) for update", s=user.id)
    available = earnings_summary(conn, user.id)["available_for_payout_paise"]
    if body.amount_paise > available:
        raise bad_request("insufficient_balance", f"You can request at most ₹{available / 100:.2f}")
    pid = scalar(conn, """insert into seller_payouts (seller_id, amount_paise, note) values (cast(:s as uuid), :a, :n)
                          returning id::text""", s=user.id, a=body.amount_paise, n=body.note)
    notify_admins(conn, "payout_request", "Payout requested", f"₹{body.amount_paise / 100:.2f}", {"payout_id": pid, "seller_id": user.id})
    return {"id": pid, "status": "requested"}

# ---------------------------------------------------------------- products

CONTENT_FIELDS = {"name", "description", "category_id", "attributes", "image_paths"}


def _own_product(conn: Connection, product_id: str, seller_id: str, lock: bool = False) -> dict:
    p = row(conn, f"select * from products where id = cast(:id as uuid) and seller_id = cast(:s as uuid) {'for update' if lock else ''}",
            id=product_id, s=seller_id)
    if not p:
        raise not_found("Product")
    return p


def _check_category(conn: Connection, category_id) -> None:
    if not scalar(conn, "select exists(select 1 from categories where id = cast(:c as uuid) and is_active)", c=str(category_id)):
        raise bad_request("invalid_category", "Choose an active category")


def _save_children(conn: Connection, product_id: str, seller_id: str, attributes=None, image_paths=None) -> None:
    if image_paths is not None:
        if len(set(image_paths)) != len(image_paths):
            raise bad_request("duplicate_images", "The same image was added twice")
        for p in image_paths:
            validate_upload_path(conn, "product-images", p, seller_id)
        execute(conn, "delete from product_images where product_id = cast(:id as uuid)", id=product_id)
        for i, p in enumerate(image_paths):
            execute(conn, "insert into product_images (product_id, storage_path, position) values (cast(:id as uuid), :p, :i)", id=product_id, p=p, i=i)
    if attributes is not None:
        execute(conn, "delete from product_attributes where product_id = cast(:id as uuid)", id=product_id)
        for a in attributes:
            execute(conn, "insert into product_attributes (product_id, name, value) values (cast(:id as uuid), :n, :v)", id=product_id, n=a.name, v=a.value)


def _moderation_event(conn: Connection, product_id: str, frm: str | None, to: str, actor: str, reason: str | None = None) -> None:
    execute(conn, """insert into product_moderation_events (product_id, from_status, to_status, actor_id, reason)
                     values (cast(:p as uuid), cast(:f as product_status), cast(:t as product_status), cast(:a as uuid), :r)""",
            p=product_id, f=frm, t=to, a=actor, r=reason)


def seller_product(conn: Connection, product_id: str) -> dict:
    p = row(conn, """select p.id::text, p.name, p.description, p.category_id::text, c.name as category_name, p.price_paise,
                            p.discount_price_paise, p.stock, p.status::text, p.rejection_reason, p.required_corrections,
                            p.reviewed_at, p.submitted_at, p.sold_count, p.is_featured, p.created_at, p.updated_at
                     from products p join categories c on c.id = p.category_id where p.id = cast(:id as uuid)""", id=product_id)
    p["images"] = fetch_images(conn, [product_id]).get(product_id, [])
    p["attributes"] = rows(conn, "select name, value from product_attributes where product_id = cast(:id as uuid) order by name", id=product_id)
    p["history"] = rows(conn, """select from_status::text, to_status::text, reason, created_at from product_moderation_events
                                 where product_id = cast(:id as uuid) order by created_at desc""", id=product_id)
    return p


@router.get("/products")
def my_products(status: Literal["draft", "submitted", "under_review", "approved", "rejected", "suspended", "inactive"] | None = None,
                q: str | None = None, pg: Page = Depends(page_params),
                user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    where = ["p.seller_id = cast(:s as uuid)"]
    params = {"s": user.id}
    if status:
        where.append("p.status = cast(:st as product_status)"); params["st"] = status
    if q:
        where.append("p.name ilike :q"); params["q"] = f"%{q.replace('%', '')}%"
    w = " and ".join(where)
    total = scalar(conn, f"select count(*) from products p where {w}", **params)
    items = rows(conn, f"""select p.id::text, p.name, p.price_paise, p.discount_price_paise, p.stock, p.status::text,
                                  p.rejection_reason, p.sold_count, p.updated_at, c.name as category_name
                           from products p join categories c on c.id = p.category_id where {w}
                           order by p.updated_at desc limit :l offset :o""", l=pg.page_size, o=pg.offset, **params)
    imgs = fetch_images(conn, [i["id"] for i in items])
    for i in items:
        lst = imgs.get(i["id"], [])
        i["image_url"] = lst[0]["url"] if lst else None
    return pg.wrap(items, total)


@router.post("/products", status_code=201)
def create_product(body: ProductIn, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    _check_category(conn, body.category_id)
    pid = scalar(conn, """insert into products (seller_id, category_id, name, description, price_paise, discount_price_paise, stock)
                          values (cast(:s as uuid), cast(:c as uuid), :n, :d, :p, :dp, :st) returning id::text""",
                 s=user.id, c=str(body.category_id), n=body.name, d=body.description, p=body.price_paise,
                 dp=body.discount_price_paise, st=body.stock)
    _save_children(conn, pid, user.id, body.attributes, body.image_paths)
    _moderation_event(conn, pid, None, "draft", user.id)
    return seller_product(conn, pid)


@router.get("/products/{product_id}")
def get_my_product(product_id: UUID, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    _own_product(conn, str(product_id), user.id)
    return seller_product(conn, str(product_id))


@router.patch("/products/{product_id}")
def update_product(product_id: UUID, body: ProductPatch, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    pid = str(product_id)
    p = _own_product(conn, pid, user.id, lock=True)
    if p["status"] in ("submitted", "under_review"):
        raise conflict("in_review", "This product is being reviewed. Wait for the decision before editing.")
    if p["status"] == "suspended":
        raise forbidden("This product was suspended by an administrator")
    changed = body.model_dump(exclude_unset=True)
    if body.category_id:
        _check_category(conn, body.category_id)

    price = body.price_paise or p["price_paise"]
    discount = None if body.clear_discount else (body.discount_price_paise if "discount_price_paise" in changed else p["discount_price_paise"])
    if discount is not None and discount >= price:
        raise bad_request("invalid_discount", "Discount price must be lower than the price")

    sets, params = ["price_paise = :price", "discount_price_paise = :disc"], {"price": price, "disc": discount, "id": pid}
    for f in ("name", "description", "stock"):
        if f in changed and changed[f] is not None:
            sets.append(f"{f} = :{f}"); params[f] = changed[f]
    if "category_id" in changed and body.category_id:
        sets.append("category_id = cast(:cat as uuid)"); params["cat"] = str(body.category_id)

    # Editing what buyers see (text, photos, category) on a live/rejected listing sends it back to draft
    # so it is re-reviewed. Price and stock can change without review.
    content_changed = bool(CONTENT_FIELDS & {k for k, v in changed.items() if v is not None})
    new_status = p["status"]
    if content_changed and p["status"] in ("approved", "inactive", "rejected"):
        new_status = "draft"
        sets.append("status = 'draft'")
    execute(conn, f"update products set {', '.join(sets)} where id = cast(:id as uuid)", **params)
    _save_children(conn, pid, user.id, body.attributes, body.image_paths)
    if new_status != p["status"]:
        _moderation_event(conn, pid, p["status"], new_status, user.id, "Edited by seller; needs review again")
    return seller_product(conn, pid)


@router.post("/products/{product_id}/submit")
def submit_product(product_id: UUID, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    pid = str(product_id)
    p = _own_product(conn, pid, user.id, lock=True)
    if p["status"] not in ("draft", "rejected"):
        raise conflict("invalid_transition", "Only drafts and rejected products can be submitted")
    if not scalar(conn, "select exists(select 1 from product_images where product_id = cast(:id as uuid))", id=pid):
        raise bad_request("image_required", "Add at least one photo before submitting")
    if len(p["description"].strip()) < 10:
        raise bad_request("description_required", "Add a description of at least 10 characters before submitting")
    _check_category(conn, p["category_id"])
    execute(conn, """update products set status = 'submitted', submitted_at = now(), rejection_reason = null,
                     required_corrections = null where id = cast(:id as uuid)""", id=pid)
    _moderation_event(conn, pid, p["status"], "submitted", user.id)
    notify_admins(conn, "product_submitted", "Product awaiting approval", p["name"], {"product_id": pid})
    return seller_product(conn, pid)


@router.post("/products/{product_id}/deactivate")
def deactivate_product(product_id: UUID, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    pid = str(product_id)
    p = _own_product(conn, pid, user.id, lock=True)
    if p["status"] != "approved":
        raise conflict("invalid_transition", "Only live products can be deactivated")
    execute(conn, "update products set status = 'inactive' where id = cast(:id as uuid)", id=pid)
    _moderation_event(conn, pid, "approved", "inactive", user.id, "Deactivated by seller")
    return seller_product(conn, pid)


@router.post("/products/{product_id}/activate")
def activate_product(product_id: UUID, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    pid = str(product_id)
    p = _own_product(conn, pid, user.id, lock=True)
    if p["status"] != "inactive":
        raise conflict("invalid_transition", "Only deactivated products can be reactivated")
    # Content edits on an inactive product send it to draft, so an inactive product is unchanged since approval.
    execute(conn, "update products set status = 'approved' where id = cast(:id as uuid)", id=pid)
    _moderation_event(conn, pid, "inactive", "approved", user.id, "Reactivated by seller")
    return seller_product(conn, pid)


@router.delete("/products/{product_id}")
def delete_draft(product_id: UUID, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    p = _own_product(conn, str(product_id), user.id, lock=True)
    if p["status"] != "draft" or p["reviewed_at"] is not None:
        raise conflict("not_deletable", "Only never-reviewed drafts can be deleted. Deactivate the product instead.")
    if scalar(conn, "select exists(select 1 from order_items where product_id = cast(:id as uuid))", id=str(product_id)):
        raise conflict("not_deletable", "This product has orders and cannot be deleted")
    execute(conn, "delete from products where id = cast(:id as uuid)", id=str(product_id))
    return {"ok": True}

# ---------------------------------------------------------------- orders


@router.get("/orders")
def seller_orders(status: Literal["pending", "confirmed", "ready_for_collection", "completed", "cancelled"] | None = None,
                  q: str | None = None, pg: Page = Depends(page_params),
                  user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    from app.services.payments import expire_unpaid_orders
    expire_unpaid_orders(conn)
    where, params = ["o.seller_id = cast(:s as uuid)"], {"s": user.id}
    if status:
        where.append("o.status = cast(:st as order_status)"); params["st"] = status
    if q:
        where.append("(o.order_number ilike :q or o.contact_name ilike :q)"); params["q"] = f"%{q.replace('%', '')}%"
    w = " and ".join(where)
    total = scalar(conn, f"select count(*) from orders o where {w}", **params)
    items = rows(conn, f"""select {ORDER_COLUMNS}, o.seller_earning_paise,
                             (select count(*) from order_items oi where oi.order_id = o.id) as item_count
                           from orders o join seller_profiles s on s.user_id = o.seller_id where {w}
                           order by o.created_at desc limit :l offset :off""", l=pg.page_size, off=pg.offset, **params)
    return pg.wrap(items, total)


@router.get("/orders/{order_id}")
def seller_order(order_id: UUID, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    if not scalar(conn, "select exists(select 1 from orders where id = cast(:id as uuid) and seller_id = cast(:s as uuid))",
                  id=str(order_id), s=user.id):
        raise not_found("Order")
    o = order_detail(conn, str(order_id))
    o.update(row(conn, "select commission_paise, seller_earning_paise, commission_rate_bps from orders where id = cast(:id as uuid)", id=str(order_id)))
    o["allowed_actions"] = order_svc.allowed_actions(o, "seller")
    return o


def _move(conn, order_id, to, user, note=None):
    order_svc.transition(conn, str(order_id), to, user.id, "seller", note)
    return seller_order(order_id, user, conn)


@router.post("/orders/{order_id}/accept")
def accept(order_id: UUID, body: OrderNote | None = None, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    return _move(conn, order_id, "confirmed", user, body.note if body else None)


@router.post("/orders/{order_id}/reject")
def reject(order_id: UUID, body: CancelRequest, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    return _move(conn, order_id, "cancelled", user, body.reason)


@router.post("/orders/{order_id}/ready")
def ready(order_id: UUID, body: OrderNote | None = None, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    return _move(conn, order_id, "ready_for_collection", user, body.note if body else None)


@router.post("/orders/{order_id}/complete")
def complete(order_id: UUID, body: CompleteOrder, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    return _move(conn, order_id, "completed", user, "Handed over; payment received")


@router.post("/orders/{order_id}/cancel")
def cancel(order_id: UUID, body: CancelRequest, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    return _move(conn, order_id, "cancelled", user, body.reason)

# ---------------------------------------------------------------- complaints against this seller


@router.get("/complaints")
def complaints_against_me(user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    items = rows(conn, """
        select c.id::text, c.complaint_number, c.type::text, c.subject, c.description, c.status::text, c.created_at,
               o.order_number
        from complaints c left join orders o on o.id = c.order_id
        where c.against_user_id = cast(:s as uuid) or o.seller_id = cast(:s as uuid)
           or c.product_id in (select id from products where seller_id = cast(:s as uuid))
        order by c.created_at desc limit 100""", s=user.id)
    for c in items:
        c["messages"] = rows(conn, """select n.note, n.created_at, n.author_id = cast(:s as uuid) as mine
                                      from complaint_notes n where n.complaint_id = cast(:c as uuid) and not n.is_internal
                                      order by n.created_at""", c=c["id"], s=user.id)
    return items


@router.post("/complaints/{complaint_id}/reply")
def reply_complaint(complaint_id: UUID, body: ComplaintMessage, user: CurrentUser = Depends(require_seller), conn: Connection = Depends(get_db)):
    c = row(conn, """select c.id, c.raised_by::text, c.status::text from complaints c left join orders o on o.id = c.order_id
                     where c.id = cast(:c as uuid) and (c.against_user_id = cast(:s as uuid) or o.seller_id = cast(:s as uuid)
                       or c.product_id in (select id from products where seller_id = cast(:s as uuid)))""", c=str(complaint_id), s=user.id)
    if not c:
        raise not_found("Complaint")
    if c["status"] in ("resolved", "rejected"):
        raise conflict("complaint_closed", "This complaint is closed")
    execute(conn, """insert into complaint_notes (complaint_id, author_id, note, is_internal)
                     values (cast(:c as uuid), cast(:a as uuid), :n, false)""", c=str(complaint_id), a=user.id, n=f"[Seller] {body.message}")
    notify(conn, c["raised_by"], "complaint_update", "The seller replied to your complaint", body.message[:120], {"complaint_id": str(complaint_id)})
    return {"ok": True}
