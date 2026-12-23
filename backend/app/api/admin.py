"""Administrator API. Every route requires an active admin; every sensitive action is written to
admin_activity_logs with the admin id, action, target and timestamp."""
import csv
import io
from datetime import date, timedelta
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.engine import Connection

from app.core.db import execute, get_db, row, rows, scalar
from app.core.errors import bad_request, conflict, forbidden, not_found
from app.core.security import CurrentUser, require_admin
from app.schemas.requests import (AdminCancel, CategoryIn, CategoryPatch, CommissionIn, ComplaintUpdate, FeatureIn, PaymentReview, PayoutUpdate, ProductRejection, ReasonIn, RefundSent, SettlementIn, UpiSettingsIn)
from app.services import orders as order_svc
from app.services import payments as pay_svc
from app.services.common import Page, fetch_images, log_admin, notify, page_params, public_url
from app.services import common
from app.services import accounts as account_svc
from app.api.orders import order_detail
from app.api.seller import earnings_summary

router = APIRouter(prefix="/admin", tags=["admin"])


def like(q: str) -> str:
    return f"%{q.replace('%', '').replace('_', '')}%"


@router.post("/session")
def record_login(request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    log_admin(conn, request, admin.id, "admin_login", "admin", admin.id)
    return {"ok": True, "id": admin.id, "email": admin.email, "full_name": admin.full_name}

# ---------------------------------------------------------------- dashboard


@router.get("/dashboard")
def dashboard(admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    users = row(conn, """
        select count(*) as total_users,
          count(*) filter (where exists(select 1 from user_roles r where r.user_id = p.id and r.role = 'buyer')) as buyers,
          count(*) filter (where exists(select 1 from user_roles r where r.user_id = p.id and r.role = 'seller')) as sellers,
          count(*) filter (where p.status = 'suspended') as suspended
        from profiles p""")
    sellers = row(conn, """select count(*) filter (where status = 'approved') as verified_sellers,
                                  count(*) filter (where status = 'pending') as pending_seller_verification
                           from seller_profiles""")
    products = row(conn, """select count(*) as total_products,
                                   count(*) filter (where status in ('submitted','under_review')) as pending_product_approvals,
                                   count(*) filter (where status = 'approved') as approved_products,
                                   count(*) filter (where status = 'rejected') as rejected_products
                            from products""")
    orders = row(conn, """select count(*) as total_orders,
                                 count(*) filter (where status in ('pending','confirmed','ready_for_collection')) as active_orders,
                                 count(*) filter (where status = 'completed') as completed_orders,
                                 count(*) filter (where status = 'cancelled') as cancelled_orders,
                                 coalesce(sum(total_paise) filter (where status = 'completed'), 0) as total_transaction_value_paise,
                                 coalesce(sum(commission_paise) filter (where status = 'completed'), 0) as platform_commission_paise
                          from orders""")
    money = row(conn, """select count(*) filter (where status = 'paid') as successful_payments,
                                count(*) filter (where status = 'failed') as failed_payments,
                                (select count(*) from refunds) as refunds,
                                (select coalesce(sum(amount_paise), 0) from seller_payouts where status in ('requested','processing')) as pending_payouts_paise,
                                (select count(*) from complaints where status in ('open','investigating')) as open_disputes,
                                count(*) filter (where provider = 'admin_upi' and status = 'pending') as upi_payments_to_check,
                                (select count(*) from refunds where status = 'pending') as refunds_to_send
                         from payments""")
    metrics = {**users, **sellers, **products, **orders, **money}

    days = 30
    daily = rows(conn, """
        with d as (select generate_series(current_date - (:n - 1), current_date, interval '1 day')::date as day)
        select d.day,
          (select coalesce(sum(total_paise), 0) from orders o where o.status = 'completed' and o.completed_at::date = d.day) as revenue_paise,
          (select coalesce(sum(commission_paise), 0) from orders o where o.status = 'completed' and o.completed_at::date = d.day) as commission_paise,
          (select count(*) from orders o where o.created_at::date = d.day) as orders,
          (select count(*) from profiles p where p.created_at::date = d.day) as registrations
        from d order by d.day""", n=days)
    by_category = rows(conn, """select c.name, count(p.id) filter (where p.status = 'approved') as products
                                from categories c left join products p on p.category_id = c.id
                                group by c.id order by products desc, c.name limit 12""")
    recent = rows(conn, """select l.action, l.entity_type, l.entity_id, l.created_at, p.full_name as admin_name
                           from admin_activity_logs l join profiles p on p.id = l.admin_id
                           order by l.created_at desc limit 10""")
    recent_orders = rows(conn, """select o.id::text, o.order_number, o.status::text, o.total_paise, o.created_at, s.store_name
                                  from orders o join seller_profiles s on s.user_id = o.seller_id order by o.created_at desc limit 8""")
    return {"metrics": metrics, "daily": daily, "products_by_category": by_category,
            "user_distribution": [{"name": "Buyers only", "value": users["buyers"] - users["sellers"]},
                                  {"name": "Sellers", "value": users["sellers"]}],
            "recent_admin_activity": recent, "recent_orders": recent_orders,
            "pending": {"sellers": sellers["pending_seller_verification"], "products": products["pending_product_approvals"],
                        "complaints": money["open_disputes"]}}

# ---------------------------------------------------------------- users


@router.get("/users")
def users(q: str | None = None, role: Literal["buyer", "seller", "admin"] | None = None,
          status: Literal["active", "suspended"] | None = None, missing_phone: bool = False, pg: Page = Depends(page_params),
          admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    where, params = ["true"], {}
    if missing_phone:
        where.append("(p.phone is null or btrim(p.phone) = '') and p.deleted_at is null")
    if q:
        where.append("(p.full_name ilike :q or p.email ilike :q or p.phone ilike :q)"); params["q"] = like(q)
    if role:
        where.append("exists(select 1 from user_roles r where r.user_id = p.id and r.role = cast(:role as app_role))"); params["role"] = role
    if status:
        where.append("p.status = cast(:st as account_status)"); params["st"] = status
    w = " and ".join(where)
    total = scalar(conn, f"select count(*) from profiles p where {w}", **params)
    items = rows(conn, f"""select p.id::text, p.full_name, p.email, p.phone,
                             case when p.deleted_at is not null then 'deleted' else p.status::text end as status, p.created_at,
                             array(select role::text from user_roles r where r.user_id = p.id order by role) as roles,
                             (select count(*) from orders o where o.buyer_id = p.id) as order_count,
                             (select count(*) from complaints c where c.against_user_id = p.id) as reports_against
                           from profiles p where {w} order by p.created_at desc limit :l offset :o""",
                 l=pg.page_size, o=pg.offset, **params)
    return pg.wrap(items, total)


@router.get("/users/missing-phone")
def users_missing_phone(admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    """Active users with no mobile number (compulsory for buyers), for the reminder banner."""
    items = rows(conn, """select p.id::text, p.full_name, p.email, p.created_at,
                             exists(select 1 from notifications n where n.user_id = p.id and n.type = :t and n.read_at is null) as reminded
                          from profiles p where (p.phone is null or btrim(p.phone) = '') and p.status = 'active'
                          order by p.created_at desc""", t=common.PHONE_REMINDER_TYPE)
    return {"count": len(items), "items": items}


@router.post("/users/remind-missing-phone")
def remind_users_missing_phone(request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    sent = common.remind_missing_phone(conn)
    log_admin(conn, request, admin.id, "phone_reminders_sent", "user", None, {"sent": sent})
    return {"sent": sent}


@router.get("/users/{user_id}")
def user_detail(user_id: UUID, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    uid = str(user_id)
    u = row(conn, """select id::text, full_name, email, phone, avatar_path,
                            case when deleted_at is not null then 'deleted' else status::text end as status,
                            suspended_reason, accepted_terms_at, created_at, updated_at, deleted_at
                     from profiles where id = cast(:id as uuid)""", id=uid)
    if not u:
        raise not_found("User")
    u["avatar_url"] = public_url("avatars", u.pop("avatar_path"))
    u["roles"] = [r["role"] for r in rows(conn, "select role::text from user_roles where user_id = cast(:id as uuid)", id=uid)]
    u["seller"] = row(conn, "select store_name, status::text from seller_profiles where user_id = cast(:id as uuid)", id=uid)
    u["orders"] = rows(conn, """select o.id::text, o.order_number, o.status::text, o.payment_status::text, o.total_paise, o.created_at, s.store_name
                                from orders o join seller_profiles s on s.user_id = o.seller_id
                                where o.buyer_id = cast(:id as uuid) order by o.created_at desc limit 50""", id=uid)
    u["transactions"] = rows(conn, """select pm.id::text, pm.provider, pm.amount_paise, pm.status::text, pm.created_at, o.order_number
                                      from payments pm join orders o on o.id = pm.order_id
                                      where o.buyer_id = cast(:id as uuid) order by pm.created_at desc limit 50""", id=uid)
    u["complaints_raised"] = rows(conn, """select id::text, complaint_number, subject, status::text, created_at from complaints
                                           where raised_by = cast(:id as uuid) order by created_at desc limit 50""", id=uid)
    u["complaints_against"] = rows(conn, """select id::text, complaint_number, subject, status::text, type::text, created_at from complaints
                                            where against_user_id = cast(:id as uuid) order by created_at desc limit 50""", id=uid)
    u["account_history"] = rows(conn, """select l.action, l.details, l.created_at, p.full_name as admin_name
                                         from admin_activity_logs l join profiles p on p.id = l.admin_id
                                         where l.entity_id = :id order by l.created_at desc limit 50""", id=uid)
    return u


@router.post("/users/{user_id}/suspend")
def suspend_user(user_id: UUID, body: ReasonIn, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    uid = str(user_id)
    if uid == admin.id:
        raise bad_request("self_action", "You cannot suspend your own account")
    target = row(conn, "select status::text from profiles where id = cast(:id as uuid) for update", id=uid)
    if not target:
        raise not_found("User")
    if scalar(conn, "select exists(select 1 from user_roles where user_id = cast(:id as uuid) and role = 'admin')", id=uid):
        raise forbidden("Administrator accounts cannot be suspended from the portal")
    if target["status"] == "suspended":
        raise conflict("already_suspended", "This account is already suspended")
    execute(conn, "update profiles set status = 'suspended', suspended_reason = :r where id = cast(:id as uuid)", r=body.reason, id=uid)
    log_admin(conn, request, admin.id, "user_suspended", "user", uid, {"reason": body.reason})
    return user_detail(user_id, admin, conn)


@router.post("/users/{user_id}/reactivate")
def reactivate_user(user_id: UUID, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    uid = str(user_id)
    n = execute(conn, """update profiles set status = 'active', suspended_reason = null
                         where id = cast(:id as uuid) and status = 'suspended' and deleted_at is null""", id=uid)
    if not n:
        raise conflict("not_suspended", "This account is not suspended")
    log_admin(conn, request, admin.id, "user_reactivated", "user", uid)
    notify(conn, uid, "account", "Your account has been reactivated")
    return user_detail(user_id, admin, conn)



@router.get("/users/{user_id}/deletion-check")
def account_deletion_check(user_id: UUID, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    """What stops this account being deleted right now (empty list: it can be deleted)."""
    if not scalar(conn, "select exists(select 1 from profiles where id = cast(:id as uuid))", id=str(user_id)):
        raise not_found("User")
    return {"blockers": account_svc.deletion_blockers(conn, str(user_id))}


@router.post("/users/{user_id}/delete-account")
def delete_account(user_id: UUID, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    """Delete an account at the person's request. Returns the storage files the admin portal should remove."""
    uid = str(user_id)
    if uid == admin.id:
        raise bad_request("self_action", "You cannot delete your own account from the portal")
    result = account_svc.delete_account(conn, uid)
    log_admin(conn, request, admin.id, "account_deleted", "user", uid,
              {"files": {b: len(p) for b, p in result["files"].items()}})
    return result

# ---------------------------------------------------------------- sellers


@router.get("/sellers")
def sellers(status: Literal["pending", "approved", "rejected", "suspended"] | None = None, q: str | None = None,
            pg: Page = Depends(page_params), admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    where, params = ["true"], {}
    if status:
        where.append("s.status = cast(:st as seller_status)"); params["st"] = status
    if q:
        where.append("(s.store_name ilike :q or p.full_name ilike :q or p.email ilike :q or s.college_id_number ilike :q)"); params["q"] = like(q)
    w = " and ".join(where)
    total = scalar(conn, f"select count(*) from seller_profiles s join profiles p on p.id = s.user_id where {w}", **params)
    items = rows(conn, f"""select s.user_id::text as id, s.store_name, s.status::text, s.college_id_number, s.department, s.created_at,
                             s.reviewed_at, p.full_name, p.email, p.phone,
                             (select count(*) from products pr where pr.seller_id = s.user_id and pr.status = 'approved') as live_products,
                             (select count(*) from orders o where o.seller_id = s.user_id and o.status = 'completed') as completed_orders
                           from seller_profiles s join profiles p on p.id = s.user_id where {w}
                           order by (s.status = 'pending') desc, s.created_at desc limit :l offset :o""",
                 l=pg.page_size, o=pg.offset, **params)
    return pg.wrap(items, total)


@router.get("/sellers/{seller_id}")
def seller_detail(seller_id: UUID, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    sid = str(seller_id)
    s = row(conn, """select s.user_id::text as id, s.store_name, s.description, s.college_id_number, s.department, s.pickup_location, s.payout_upi_id,
                            s.status::text, s.rejection_reason, s.reviewed_at, s.created_at, s.accepted_terms_at,
                            p.full_name, p.email, p.phone, p.status::text as account_status, rv.full_name as reviewed_by_name
                     from seller_profiles s join profiles p on p.id = s.user_id left join profiles rv on rv.id = s.reviewed_by
                     where s.user_id = cast(:id as uuid)""", id=sid)
    if not s:
        raise not_found("Seller")
    # Paths only: the admin portal turns them into short-lived signed URLs with the admin's own session,
    # so verification documents are never public.
    s["documents"] = rows(conn, "select id::text, doc_type, storage_path, created_at from seller_verification_documents where seller_id = cast(:id as uuid)", id=sid)
    s["products"] = rows(conn, "select id::text, name, status::text, price_paise, stock, created_at from products where seller_id = cast(:id as uuid) order by created_at desc limit 100", id=sid)
    s["orders"] = rows(conn, "select id::text, order_number, status::text, total_paise, created_at from orders where seller_id = cast(:id as uuid) order by created_at desc limit 50", id=sid)
    s["complaints"] = rows(conn, """select c.id::text, c.complaint_number, c.subject, c.status::text, c.created_at from complaints c
                                    left join orders o on o.id = c.order_id
                                    where c.against_user_id = cast(:id as uuid) or o.seller_id = cast(:id as uuid)
                                    order by c.created_at desc limit 50""", id=sid)
    s["finance"] = earnings_summary(conn, sid)
    s["payouts"] = rows(conn, "select id::text, amount_paise, status::text, reference, created_at, processed_at from seller_payouts where seller_id = cast(:id as uuid) order by created_at desc limit 50", id=sid)
    s["balance"] = pay_svc.seller_balance(conn, sid)
    s["settlements"] = pay_svc.list_settlements(conn, sid)
    s["history"] = rows(conn, """select l.action, l.details, l.created_at, p.full_name as admin_name from admin_activity_logs l
                                 join profiles p on p.id = l.admin_id where l.entity_type = 'seller' and l.entity_id = :id
                                 order by l.created_at desc""", id=sid)
    return s


def _seller_status(conn, sid: str, allowed_from: tuple, to: str, admin: CurrentUser, request: Request, action: str, reason: str | None = None):
    s = row(conn, "select status::text, store_name from seller_profiles where user_id = cast(:id as uuid) for update", id=sid)
    if not s:
        raise not_found("Seller")
    if s["status"] not in allowed_from:
        raise conflict("invalid_transition", f"Seller is {s['status']}; cannot {action.split('_')[-1]}")
    execute(conn, """update seller_profiles set status = cast(:to as seller_status), reviewed_by = cast(:a as uuid), reviewed_at = now(),
                     rejection_reason = case when :to in ('rejected','suspended') then :r else null end
                     where user_id = cast(:id as uuid)""", to=to, a=admin.id, r=reason, id=sid)
    # Keep the seller role in sync: only approved sellers hold it (storage upload policies rely on it).
    if to == "approved":
        execute(conn, """insert into user_roles (user_id, role, granted_by) values (cast(:id as uuid), 'seller', cast(:a as uuid))
                         on conflict do nothing""", id=sid, a=admin.id)
    else:
        execute(conn, "delete from user_roles where user_id = cast(:id as uuid) and role = 'seller'", id=sid)
    log_admin(conn, request, admin.id, action, "seller", sid, {"from": s["status"], "to": to, "reason": reason})
    messages = {"approved": ("Your seller account is approved", "You can now list products."),
                "rejected": ("Your seller application was not approved", reason or ""),
                "suspended": ("Your seller account is suspended", reason or "")}
    if to in messages:
        notify(conn, sid, "seller_status", *messages[to], {"status": to})


@router.post("/sellers/{seller_id}/approve")
def approve_seller(seller_id: UUID, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    _seller_status(conn, str(seller_id), ("pending",), "approved", admin, request, "seller_approved")
    return seller_detail(seller_id, admin, conn)


@router.post("/sellers/{seller_id}/reject")
def reject_seller(seller_id: UUID, body: ReasonIn, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    _seller_status(conn, str(seller_id), ("pending",), "rejected", admin, request, "seller_rejected", body.reason)
    return seller_detail(seller_id, admin, conn)


@router.post("/sellers/{seller_id}/suspend")
def suspend_seller(seller_id: UUID, body: ReasonIn, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    _seller_status(conn, str(seller_id), ("approved",), "suspended", admin, request, "seller_suspended", body.reason)
    return seller_detail(seller_id, admin, conn)


@router.post("/sellers/{seller_id}/reactivate")
def reactivate_seller(seller_id: UUID, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    _seller_status(conn, str(seller_id), ("suspended",), "approved", admin, request, "seller_reactivated")
    return seller_detail(seller_id, admin, conn)

# ---------------------------------------------------------------- products


@router.get("/products")
def products(status: Literal["draft", "submitted", "under_review", "approved", "rejected", "suspended", "inactive"] | None = None,
             q: str | None = None, category_id: UUID | None = None, seller_id: UUID | None = None, reported: bool | None = None,
             pg: Page = Depends(page_params), admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    where, params = ["true"], {}
    if status:
        where.append("p.status = cast(:st as product_status)"); params["st"] = status
    if q:
        where.append("(p.name ilike :q or s.store_name ilike :q)"); params["q"] = like(q)
    if category_id:
        where.append("p.category_id = cast(:cat as uuid)"); params["cat"] = str(category_id)
    if seller_id:
        where.append("p.seller_id = cast(:sid as uuid)"); params["sid"] = str(seller_id)
    if reported:
        where.append("exists(select 1 from complaints c where c.product_id = p.id and c.status in ('open','investigating'))")
    w = " and ".join(where)
    base = "from products p join seller_profiles s on s.user_id = p.seller_id join categories c on c.id = p.category_id"
    total = scalar(conn, f"select count(*) {base} where {w}", **params)
    order = "p.submitted_at asc nulls last" if status in ("submitted", "under_review") else "p.updated_at desc"
    items = rows(conn, f"""select p.id::text, p.name, p.status::text, p.price_paise, p.discount_price_paise, p.stock, p.is_featured,
                             p.submitted_at, p.updated_at, s.store_name, s.user_id::text as seller_id, c.name as category_name,
                             (select count(*) from complaints x where x.product_id = p.id and x.status in ('open','investigating')) as open_reports
                           {base} where {w} order by {order} limit :l offset :o""", l=pg.page_size, o=pg.offset, **params)
    imgs = fetch_images(conn, [i["id"] for i in items])
    for i in items:
        lst = imgs.get(i["id"], [])
        i["image_url"] = lst[0]["url"] if lst else None
    return pg.wrap(items, total)


@router.get("/products/{product_id}")
def product_detail(product_id: UUID, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    pid = str(product_id)
    p = row(conn, """select p.id::text, p.name, p.description, p.status::text, p.price_paise, p.discount_price_paise, p.stock,
                            p.is_featured, p.rejection_reason, p.required_corrections, p.submitted_at, p.reviewed_at, p.sold_count,
                            p.created_at, p.updated_at, c.name as category_name, s.user_id::text as seller_id, s.store_name,
                            s.status::text as seller_status, pr.full_name as seller_name, pr.email as seller_email
                     from products p join categories c on c.id = p.category_id join seller_profiles s on s.user_id = p.seller_id
                     join profiles pr on pr.id = p.seller_id where p.id = cast(:id as uuid)""", id=pid)
    if not p:
        raise not_found("Product")
    p["images"] = fetch_images(conn, [pid]).get(pid, [])
    p["attributes"] = rows(conn, "select name, value from product_attributes where product_id = cast(:id as uuid) order by name", id=pid)
    p["history"] = rows(conn, """select e.from_status::text, e.to_status::text, e.reason, e.created_at, pr.full_name as actor_name
                                 from product_moderation_events e left join profiles pr on pr.id = e.actor_id
                                 where e.product_id = cast(:id as uuid) order by e.created_at desc""", id=pid)
    p["reports"] = rows(conn, """select c.id::text, c.complaint_number, c.subject, c.status::text, c.created_at from complaints c
                                 where c.product_id = cast(:id as uuid) order by c.created_at desc""", id=pid)
    return p


def _product_status(conn, pid: str, allowed_from: tuple, to: str, admin: CurrentUser, request: Request, action: str,
                    reason: str | None = None, corrections: str | None = None):
    p = row(conn, "select status::text, name, seller_id::text from products where id = cast(:id as uuid) for update", id=pid)
    if not p:
        raise not_found("Product")
    if p["status"] not in allowed_from:
        raise conflict("invalid_transition", f"Product is {p['status'].replace('_', ' ')}; this action is not allowed")
    execute(conn, """update products set status = cast(:to as product_status), reviewed_by = cast(:a as uuid), reviewed_at = now(),
                     rejection_reason = case when :to in ('rejected','suspended') then :r else null end,
                     required_corrections = case when :to = 'rejected' then :rc else null end,
                     is_featured = case when :to = 'approved' then is_featured else false end
                     where id = cast(:id as uuid)""", to=to, a=admin.id, r=reason, rc=corrections, id=pid)
    execute(conn, """insert into product_moderation_events (product_id, from_status, to_status, actor_id, reason)
                     values (cast(:p as uuid), cast(:f as product_status), cast(:t as product_status), cast(:a as uuid), :r)""",
            p=pid, f=p["status"], t=to, a=admin.id, r=reason)
    log_admin(conn, request, admin.id, action, "product", pid, {"from": p["status"], "to": to, "reason": reason})
    titles = {"approved": f"Approved: {p['name']}", "rejected": f"Rejected: {p['name']}", "suspended": f"Suspended: {p['name']}"}
    if to in titles:
        notify(conn, p["seller_id"], f"product_{to}", titles[to], reason or "Your product is now live.", {"product_id": pid})


@router.post("/products/{product_id}/start-review")
def start_review(product_id: UUID, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    _product_status(conn, str(product_id), ("submitted",), "under_review", admin, request, "product_review_started")
    return product_detail(product_id, admin, conn)


@router.post("/products/{product_id}/approve")
def approve_product(product_id: UUID, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    _product_status(conn, str(product_id), ("submitted", "under_review"), "approved", admin, request, "product_approved")
    return product_detail(product_id, admin, conn)


@router.post("/products/{product_id}/reject")
def reject_product(product_id: UUID, body: ProductRejection, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    _product_status(conn, str(product_id), ("submitted", "under_review"), "rejected", admin, request, "product_rejected",
                    body.reason, body.required_corrections)
    return product_detail(product_id, admin, conn)


@router.post("/products/{product_id}/suspend")
def suspend_product(product_id: UUID, body: ReasonIn, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    _product_status(conn, str(product_id), ("approved", "inactive"), "suspended", admin, request, "product_suspended", body.reason)
    return product_detail(product_id, admin, conn)


@router.post("/products/{product_id}/unsuspend")
def unsuspend_product(product_id: UUID, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    _product_status(conn, str(product_id), ("suspended",), "approved", admin, request, "product_unsuspended")
    return product_detail(product_id, admin, conn)


@router.post("/products/{product_id}/feature")
def feature_product(product_id: UUID, body: FeatureIn, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    n = execute(conn, "update products set is_featured = :f where id = cast(:id as uuid) and status = 'approved'", f=body.is_featured, id=str(product_id))
    if not n:
        raise conflict("not_live", "Only live products can be featured")
    log_admin(conn, request, admin.id, "product_featured" if body.is_featured else "product_unfeatured", "product", str(product_id))
    return product_detail(product_id, admin, conn)

# ---------------------------------------------------------------- categories


def slugify(name: str) -> str:
    import re
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:60] or "category"


@router.get("/categories")
def categories(admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    cats = rows(conn, """select c.id::text, c.name, c.slug, c.description, c.image_path, c.is_active, c.sort_order, c.created_at,
                                count(p.id) as product_count, count(p.id) filter (where p.status = 'approved') as live_products
                         from categories c left join products p on p.category_id = c.id
                         group by c.id order by c.sort_order, c.name""")
    for c in cats:
        c["image_url"] = public_url("category-images", c["image_path"])
    return cats


@router.post("/categories", status_code=201)
def create_category(body: CategoryIn, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    slug = body.slug or slugify(body.name)
    if scalar(conn, "select exists(select 1 from categories where lower(btrim(name)) = lower(:n) or slug = :s)", n=body.name, s=slug):
        raise conflict("duplicate_category", "A category with this name or slug already exists")
    cid = scalar(conn, """insert into categories (name, slug, description, image_path, sort_order, is_active)
                          values (:n, :s, :d, :i, :o, :a) returning id::text""",
                 n=body.name, s=slug, d=body.description, i=body.image_path, o=body.sort_order, a=body.is_active)
    log_admin(conn, request, admin.id, "category_created", "category", cid, {"name": body.name})
    return row(conn, "select id::text, name, slug, description, image_path, is_active, sort_order from categories where id = cast(:id as uuid)", id=cid)


@router.patch("/categories/{category_id}")
def update_category(category_id: UUID, body: CategoryPatch, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    cid = str(category_id)
    if not scalar(conn, "select exists(select 1 from categories where id = cast(:id as uuid))", id=cid):
        raise not_found("Category")
    changes = body.model_dump(exclude_unset=True)
    if "name" in changes and scalar(conn, "select exists(select 1 from categories where lower(btrim(name)) = lower(:n) and id <> cast(:id as uuid))", n=body.name, id=cid):
        raise conflict("duplicate_category", "A category with this name already exists")
    if not changes:
        raise bad_request("no_changes", "Nothing to update")
    sets = ", ".join(f"{k} = :{k}" for k in changes)  # keys come from the schema, not the client
    execute(conn, f"update categories set {sets} where id = cast(:id as uuid)", id=cid, **changes)
    log_admin(conn, request, admin.id, "category_updated", "category", cid, changes)
    return row(conn, "select id::text, name, slug, description, image_path, is_active, sort_order from categories where id = cast(:id as uuid)", id=cid)

# ---------------------------------------------------------------- orders


@router.get("/orders")
def orders(status: Literal["pending", "confirmed", "ready_for_collection", "completed", "cancelled"] | None = None,
           payment_status: Literal["pending", "paid", "failed", "refunded"] | None = None,
           q: str | None = None, date_from: date | None = None, date_to: date | None = None,
           pg: Page = Depends(page_params), admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    where, params = ["true"], {}
    if status:
        where.append("o.status = cast(:st as order_status)"); params["st"] = status
    if payment_status:
        where.append("o.payment_status = cast(:ps as payment_status)"); params["ps"] = payment_status
    if q:
        where.append("(o.order_number ilike :q or b.full_name ilike :q or b.email ilike :q or s.store_name ilike :q)"); params["q"] = like(q)
    if date_from:
        where.append("o.created_at >= :df"); params["df"] = date_from
    if date_to:
        where.append("o.created_at < :dt"); params["dt"] = date_to + timedelta(days=1)
    w = " and ".join(where)
    base = "from orders o join profiles b on b.id = o.buyer_id join seller_profiles s on s.user_id = o.seller_id"
    total = scalar(conn, f"select count(*) {base} where {w}", **params)
    items = rows(conn, f"""select o.id::text, o.order_number, o.status::text, o.payment_method::text, o.payment_status::text,
                             o.total_paise, o.commission_paise, o.created_at, b.full_name as buyer_name, s.store_name
                           {base} where {w} order by o.created_at desc limit :l offset :o""", l=pg.page_size, o=pg.offset, **params)
    return pg.wrap(items, total)


@router.get("/orders/{order_id}")
def order(order_id: UUID, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    if not scalar(conn, "select exists(select 1 from orders where id = cast(:id as uuid))", id=str(order_id)):
        raise not_found("Order")
    o = order_detail(conn, str(order_id))
    o.update(row(conn, "select commission_paise, seller_earning_paise, commission_rate_bps, cancel_reason from orders where id = cast(:id as uuid)", id=str(order_id)))
    o["buyer"] = row(conn, "select id::text, full_name, email, phone from profiles where id = cast(:id as uuid)", id=o["buyer_id"])
    o["seller"] = row(conn, """select s.user_id::text as id, s.store_name, p.full_name, p.email, p.phone
                               from seller_profiles s join profiles p on p.id = s.user_id where s.user_id = cast(:id as uuid)""", id=o["seller_id"])
    o["complaints"] = rows(conn, "select id::text, complaint_number, subject, status::text from complaints where order_id = cast(:id as uuid)", id=str(order_id))
    o["allowed_actions"] = order_svc.allowed_actions(o, "admin")
    return o


@router.post("/orders/{order_id}/cancel")
def cancel_order(order_id: UUID, body: AdminCancel, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    order_svc.transition(conn, str(order_id), "cancelled", admin.id, "admin", body.reason)
    log_admin(conn, request, admin.id, "order_cancelled", "order", str(order_id), {"reason": body.reason})
    return order(order_id, admin, conn)

@router.post("/orders/{order_id}/refund")
def mark_refund_sent(order_id: UUID, body: RefundSent, request: Request, admin: CurrentUser = Depends(require_admin),
                     conn: Connection = Depends(get_db)):
    """Record that the admin sent a pending refund back to the buyer by UPI."""
    pay_svc.complete_refund(conn, str(order_id), admin.id, body.reference)
    log_admin(conn, request, admin.id, "refund_sent", "order", str(order_id), {"reference": body.reference})
    return order(order_id, admin, conn)

# ---------------------------------------------------------------- UPI payments to check


@router.get("/payments/upi-pending")
def upi_pending(admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    items = rows(conn, """
        select pm.id::text, pm.provider_payment_id as utr, pm.amount_paise, pm.proof_path, pm.created_at,
               o.id::text as order_id, o.order_number, o.status::text as order_status, o.total_paise,
               b.full_name as buyer_name, b.email as buyer_email, o.contact_phone, s.store_name
        from payments pm join orders o on o.id = pm.order_id
        join profiles b on b.id = o.buyer_id join seller_profiles s on s.user_id = o.seller_id
        where pm.provider = 'admin_upi' and pm.status = 'pending'
        order by pm.created_at""")
    return {"items": items, "upi": pay_svc.upi_settings(conn)}


@router.post("/payments/{payment_id}/review")
def review_payment(payment_id: UUID, body: PaymentReview, request: Request, admin: CurrentUser = Depends(require_admin),
                   conn: Connection = Depends(get_db)):
    result = pay_svc.review_upi_payment(conn, str(payment_id), admin.id, body.action == "approve", body.reason)
    log_admin(conn, request, admin.id, f"upi_payment_{body.action}d", "payment", str(payment_id),
              {"reason": body.reason} if body.reason else {})
    return result

# ---------------------------------------------------------------- seller balances & settlements


@router.get("/finance/balances")
def seller_balances(admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    # One query for every seller (same formula as payments.seller_balance, which stays the source of truth
    # for a single seller; tests check the two agree).
    sellers = rows(conn, """
        with o as (
          select seller_id,
                 coalesce(sum(seller_earning_paise) filter (where payment_method = 'admin_upi' and payment_status = 'paid'
                                                            and status = 'completed'), 0) as upi_earnings_paise,
                 coalesce(sum(commission_paise) filter (where payment_method = 'pay_on_collection' and status = 'completed'), 0)
                   as cash_commission_paise
          from orders group by seller_id),
        t as (
          select seller_id,
                 coalesce(sum(amount_paise) filter (where direction = 'to_seller'), 0) as paid_to_seller_paise,
                 coalesce(sum(amount_paise) filter (where direction = 'from_seller'), 0) as collected_from_seller_paise
          from seller_settlements group by seller_id)
        select s.user_id::text as seller_id, s.store_name, p.full_name, p.email, s.status::text, s.payout_upi_id,
               coalesce(o.upi_earnings_paise, 0) as upi_earnings_paise, coalesce(o.cash_commission_paise, 0) as cash_commission_paise,
               coalesce(t.paid_to_seller_paise, 0) as paid_to_seller_paise,
               coalesce(t.collected_from_seller_paise, 0) as collected_from_seller_paise
        from seller_profiles s join profiles p on p.id = s.user_id
        left join o on o.seller_id = s.user_id left join t on t.seller_id = s.user_id
        order by s.store_name""")
    out = []
    for sp in sellers:
        bal = sp["upi_earnings_paise"] - sp["cash_commission_paise"] - sp["paid_to_seller_paise"] + sp["collected_from_seller_paise"]
        sp.update(balance_paise=bal, owed_to_seller_paise=max(bal, 0), owed_by_seller_paise=max(-bal, 0))
        if sp["status"] == "approved" or bal != 0:
            out.append(sp)
    out.sort(key=lambda r: -abs(r["balance_paise"]))
    return {"items": out,
            "totals": {"owed_to_sellers_paise": sum(r["owed_to_seller_paise"] for r in out),
                       "owed_by_sellers_paise": sum(r["owed_by_seller_paise"] for r in out)}}


@router.get("/sellers/{seller_id}/settlements")
def seller_settlements(seller_id: UUID, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    return {"balance": pay_svc.seller_balance(conn, str(seller_id)), "items": pay_svc.list_settlements(conn, str(seller_id))}


@router.get("/sellers/{seller_id}/payout-qr")
def payout_qr(seller_id: UUID, amount_paise: int = Query(gt=0, le=10_000_000), admin: CurrentUser = Depends(require_admin),
              conn: Connection = Depends(get_db)):
    """QR + UPI link for paying a seller their earnings: the admin scans it with their phone's UPI app."""
    s = row(conn, """select s.store_name, s.payout_upi_id, p.full_name from seller_profiles s join profiles p on p.id = s.user_id
                     where s.user_id = cast(:id as uuid)""", id=str(seller_id))
    if not s:
        raise not_found("Seller")
    if not s["payout_upi_id"]:
        raise conflict("no_payout_upi", "This seller hasn't added a UPI ID for payouts yet.")
    payee = (s["full_name"] or s["store_name"])[:60]
    uri = pay_svc.upi_uri(s["payout_upi_id"], payee, amount_paise, f"CampCart payout {s['store_name']}"[:80])
    return {"upi_id": s["payout_upi_id"], "payee_name": payee, "amount_paise": amount_paise, "uri": uri, "qr": pay_svc.qr_data_uri(uri)}


@router.post("/sellers/{seller_id}/settlements", status_code=201)
def add_settlement(seller_id: UUID, body: SettlementIn, request: Request, admin: CurrentUser = Depends(require_admin),
                   conn: Connection = Depends(get_db)):
    result = pay_svc.record_settlement(conn, str(seller_id), admin.id, body.direction, body.amount_paise,
                                       body.method, body.reference, body.note, body.expected_balance_paise)
    log_admin(conn, request, admin.id, "settlement_recorded", "seller", str(seller_id),
              {"direction": body.direction, "amount_paise": body.amount_paise, "method": body.method, "reference": body.reference})
    return result

# ---------------------------------------------------------------- finance


@router.get("/finance/summary")
def finance_summary(admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    return row(conn, """
        select
          (select count(*) from payments) as total_transactions,
          (select count(*) from payments where status = 'paid') as successful,
          (select count(*) from payments where status = 'failed') as failed,
          (select count(*) from payments where status = 'pending') as pending,
          (select coalesce(sum(amount_paise), 0) from payments where status = 'paid') as collected_paise,
          (select coalesce(sum(amount_paise), 0) from refunds where status = 'processed') as refunded_paise,
          (select coalesce(sum(commission_paise), 0) from orders where status = 'completed') as platform_commission_paise,
          (select coalesce(sum(seller_earning_paise), 0) from orders where status = 'completed') as seller_earnings_paise,
          (select coalesce(sum(amount_paise), 0) from seller_payouts where status = 'paid') as payouts_paid_paise,
          (select coalesce(sum(amount_paise), 0) from seller_payouts where status in ('requested','processing')) as payouts_pending_paise""")


@router.get("/finance/payments")
def finance_payments(status: Literal["pending", "paid", "failed", "refunded"] | None = None, q: str | None = None,
                     pg: Page = Depends(page_params), admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    where, params = ["true"], {}
    if status:
        where.append("pm.status = cast(:st as payment_status)"); params["st"] = status
    if q:
        where.append("(o.order_number ilike :q or pm.provider_payment_id ilike :q or pm.provider_order_id ilike :q)"); params["q"] = like(q)
    w = " and ".join(where)
    base = "from payments pm join orders o on o.id = pm.order_id join seller_profiles s on s.user_id = o.seller_id join profiles b on b.id = o.buyer_id"
    total = scalar(conn, f"select count(*) {base} where {w}", **params)
    items = rows(conn, f"""select pm.id::text, pm.provider, pm.provider_order_id, pm.provider_payment_id, pm.amount_paise, pm.status::text,
                             pm.failure_reason, pm.verified_at, pm.created_at, o.id::text as order_id, o.order_number,
                             b.full_name as buyer_name, s.store_name
                           {base} where {w} order by pm.created_at desc limit :l offset :o""", l=pg.page_size, o=pg.offset, **params)
    return pg.wrap(items, total)


@router.get("/finance/payouts")
def finance_payouts(status: Literal["requested", "processing", "paid", "failed", "cancelled"] | None = None,
                    pg: Page = Depends(page_params), admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    w, params = ("sp.status = cast(:st as payout_status)", {"st": status}) if status else ("true", {})
    total = scalar(conn, f"select count(*) from seller_payouts sp where {w}", **params)
    items = rows(conn, f"""select sp.id::text, sp.amount_paise, sp.status::text, sp.reference, sp.note, sp.created_at, sp.processed_at,
                             s.user_id::text as seller_id, s.store_name, p.full_name as processed_by_name
                           from seller_payouts sp join seller_profiles s on s.user_id = sp.seller_id
                           left join profiles p on p.id = sp.processed_by where {w}
                           order by (sp.status in ('requested','processing')) desc, sp.created_at desc limit :l offset :o""",
                 l=pg.page_size, o=pg.offset, **params)
    return pg.wrap(items, total)


PAYOUT_FLOW = {"requested": {"processing", "paid", "failed", "cancelled"}, "processing": {"paid", "failed"}}


@router.patch("/finance/payouts/{payout_id}")
def update_payout(payout_id: UUID, body: PayoutUpdate, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    pid = str(payout_id)
    p = row(conn, "select status::text, seller_id::text, amount_paise from seller_payouts where id = cast(:id as uuid) for update", id=pid)
    if not p:
        raise not_found("Payout")
    if body.status not in PAYOUT_FLOW.get(p["status"], set()):
        raise conflict("invalid_transition", f"Payout is {p['status']}; cannot mark it {body.status}")
    execute(conn, """update seller_payouts set status = cast(:s as payout_status), reference = coalesce(:ref, reference),
                     note = coalesce(:n, note), processed_by = cast(:a as uuid),
                     processed_at = case when :s in ('paid','failed','cancelled') then now() else processed_at end
                     where id = cast(:id as uuid)""", s=body.status, ref=body.reference, n=body.note, a=admin.id, id=pid)
    log_admin(conn, request, admin.id, f"payout_{body.status}", "payout", pid,
              {"amount_paise": p["amount_paise"], "reference": body.reference, "seller_id": p["seller_id"]})
    notify(conn, p["seller_id"], "payout_update", f"Payout {body.status}", f"₹{p['amount_paise'] / 100:.2f}" + (f" · Ref {body.reference}" if body.reference else ""), {"payout_id": pid})
    return {"ok": True}

# ---------------------------------------------------------------- complaints / disputes


@router.get("/complaints")
def complaints(status: Literal["open", "investigating", "resolved", "rejected"] | None = None,
               type: Literal["order_issue", "product_report", "seller_report", "buyer_report", "payment_issue", "other"] | None = None,
               assigned_to_me: bool = False, q: str | None = None,
               pg: Page = Depends(page_params), admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    where, params = ["true"], {}
    if status:
        where.append("c.status = cast(:st as complaint_status)"); params["st"] = status
    if type:
        where.append("c.type = cast(:t as complaint_type)"); params["t"] = type
    if assigned_to_me:
        where.append("c.assigned_admin_id = cast(:me as uuid)"); params["me"] = admin.id
    if q:
        where.append("(c.complaint_number ilike :q or c.subject ilike :q or r.full_name ilike :q)"); params["q"] = like(q)
    w = " and ".join(where)
    base = "from complaints c join profiles r on r.id = c.raised_by left join profiles a on a.id = c.assigned_admin_id"
    total = scalar(conn, f"select count(*) {base} where {w}", **params)
    items = rows(conn, f"""select c.id::text, c.complaint_number, c.type::text, c.subject, c.status::text, c.created_at, c.updated_at,
                             r.full_name as raised_by_name, a.full_name as assigned_admin_name
                           {base} where {w} order by (c.status in ('open','investigating')) desc, c.created_at desc
                           limit :l offset :o""", l=pg.page_size, o=pg.offset, **params)
    return pg.wrap(items, total)


@router.get("/complaints/{complaint_id}")
def complaint(complaint_id: UUID, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    cid = str(complaint_id)
    c = row(conn, """select c.id::text, c.complaint_number, c.type::text, c.subject, c.description, c.status::text, c.resolution,
                            c.resolved_at, c.created_at, c.updated_at, c.order_id::text, c.product_id::text, c.against_user_id::text,
                            r.id::text as raised_by_id, r.full_name as raised_by_name, r.email as raised_by_email,
                            ag.full_name as against_name, a.full_name as assigned_admin_name, c.assigned_admin_id::text,
                            o.order_number, pr.name as product_name
                     from complaints c join profiles r on r.id = c.raised_by left join profiles ag on ag.id = c.against_user_id
                     left join profiles a on a.id = c.assigned_admin_id left join orders o on o.id = c.order_id
                     left join products pr on pr.id = c.product_id where c.id = cast(:id as uuid)""", id=cid)
    if not c:
        raise not_found("Complaint")
    c["evidence"] = rows(conn, "select id::text, storage_path, created_at from complaint_evidence where complaint_id = cast(:id as uuid)", id=cid)
    c["notes"] = rows(conn, """select n.id, n.note, n.is_internal, n.status_change::text, n.created_at, p.full_name as author_name
                               from complaint_notes n join profiles p on p.id = n.author_id
                               where n.complaint_id = cast(:id as uuid) order by n.created_at""", id=cid)
    return c


@router.patch("/complaints/{complaint_id}")
def update_complaint(complaint_id: UUID, body: ComplaintUpdate, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    cid = str(complaint_id)
    c = row(conn, "select status::text, raised_by::text, complaint_number from complaints where id = cast(:id as uuid) for update", id=cid)
    if not c:
        raise not_found("Complaint")
    if body.assign_to_me:
        execute(conn, "update complaints set assigned_admin_id = cast(:a as uuid) where id = cast(:id as uuid)", a=admin.id, id=cid)
    if body.status and body.status != c["status"]:
        if c["status"] in ("resolved", "rejected") and body.status in ("resolved", "rejected"):
            raise conflict("already_closed", "This complaint is already closed")
        execute(conn, """update complaints set status = cast(:s as complaint_status), resolution = coalesce(:r, resolution),
                         resolved_at = case when :s in ('resolved','rejected') then now() else null end,
                         assigned_admin_id = coalesce(assigned_admin_id, cast(:a as uuid))
                         where id = cast(:id as uuid)""", s=body.status, r=body.resolution, a=admin.id, id=cid)
        execute(conn, """insert into complaint_notes (complaint_id, author_id, note, is_internal, status_change)
                         values (cast(:id as uuid), cast(:a as uuid), :n, false, cast(:s as complaint_status))""",
                id=cid, a=admin.id, n=body.resolution or f"Status changed to {body.status}", s=body.status)
        notify(conn, c["raised_by"], "complaint_update", f"Complaint {c['complaint_number']}: {body.status}",
               body.resolution or "", {"complaint_id": cid})
        log_admin(conn, request, admin.id, f"complaint_{body.status}", "complaint", cid, {"from": c["status"], "resolution": body.resolution})
    if body.note:
        execute(conn, "insert into complaint_notes (complaint_id, author_id, note, is_internal) values (cast(:id as uuid), cast(:a as uuid), :n, :i)",
                id=cid, a=admin.id, n=body.note, i=body.note_is_internal)
        if not body.note_is_internal:
            notify(conn, c["raised_by"], "complaint_update", f"Update on complaint {c['complaint_number']}", body.note[:120], {"complaint_id": cid})
    return complaint(complaint_id, admin, conn)

# ---------------------------------------------------------------- reports

REPORTS = ("sales", "user-growth", "seller-performance", "product-performance", "orders", "payments", "commission", "refunds")


def _report(conn: Connection, kind: str, df: date, dt: date, period: str) -> list[dict]:
    p = dict(df=df, dt=dt + timedelta(days=1), period=period)
    if kind == "sales":
        return rows(conn, """select date_trunc(:period, completed_at)::date as period, count(*) as orders,
                                    sum(total_paise) as sales_paise, sum(commission_paise) as commission_paise,
                                    sum(seller_earning_paise) as seller_earnings_paise
                             from orders where status = 'completed' and completed_at >= :df and completed_at < :dt
                             group by 1 order by 1""", **p)
    if kind == "commission":
        return rows(conn, """select date_trunc(:period, completed_at)::date as period, sum(subtotal_paise) as gmv_paise,
                                    sum(commission_paise) as commission_paise, round(avg(commission_rate_bps) / 100.0, 2) as avg_rate_percent
                             from orders where status = 'completed' and completed_at >= :df and completed_at < :dt
                             group by 1 order by 1""", **p)
    if kind == "user-growth":
        return rows(conn, """select date_trunc(:period, p.created_at)::date as period, count(*) as new_users,
                                    count(*) filter (where s.user_id is not null) as became_sellers
                             from profiles p left join seller_profiles s on s.user_id = p.id
                             where p.created_at >= :df and p.created_at < :dt group by 1 order by 1""", **p)
    if kind == "seller-performance":
        return rows(conn, """select s.store_name, count(o.id) filter (where o.status = 'completed') as completed_orders,
                                    count(o.id) filter (where o.status = 'cancelled') as cancelled_orders,
                                    coalesce(sum(o.subtotal_paise) filter (where o.status = 'completed'), 0) as sales_paise,
                                    coalesce(sum(o.commission_paise) filter (where o.status = 'completed'), 0) as commission_paise,
                                    (select count(*) from complaints c where c.against_user_id = s.user_id) as complaints
                             from seller_profiles s left join orders o on o.seller_id = s.user_id and o.created_at >= :df and o.created_at < :dt
                             where s.status in ('approved','suspended') group by s.user_id order by sales_paise desc""", **p)
    if kind == "product-performance":
        return rows(conn, """select pr.name, s.store_name, c.name as category, coalesce(sum(oi.quantity), 0) as units_sold,
                                    coalesce(sum(oi.line_total_paise), 0) as sales_paise,
                                    (select round(avg(rating)::numeric, 2) from reviews r where r.product_id = pr.id) as avg_rating
                             from products pr join seller_profiles s on s.user_id = pr.seller_id join categories c on c.id = pr.category_id
                             left join order_items oi on oi.product_id = pr.id
                               and exists(select 1 from orders o where o.id = oi.order_id and o.status = 'completed'
                                          and o.completed_at >= :df and o.completed_at < :dt)
                             group by pr.id, s.store_name, c.name order by units_sold desc limit 500""", **p)
    if kind == "orders":
        return rows(conn, """select o.order_number, o.created_at, o.status::text, o.payment_method::text, o.payment_status::text,
                                    o.total_paise, o.commission_paise, b.full_name as buyer, s.store_name as seller
                             from orders o join profiles b on b.id = o.buyer_id join seller_profiles s on s.user_id = o.seller_id
                             where o.created_at >= :df and o.created_at < :dt order by o.created_at""", **p)
    if kind == "payments":
        return rows(conn, """select pm.created_at, o.order_number, pm.provider, pm.provider_payment_id, pm.amount_paise, pm.status::text, pm.verified_at
                             from payments pm join orders o on o.id = pm.order_id
                             where pm.created_at >= :df and pm.created_at < :dt order by pm.created_at""", **p)
    if kind == "refunds":
        return rows(conn, """select r.created_at, o.order_number, r.amount_paise, r.status, r.reason, r.provider_refund_id
                             from refunds r join orders o on o.id = r.order_id
                             where r.created_at >= :df and r.created_at < :dt order by r.created_at""", **p)
    raise not_found("Report")


@router.get("/reports/{kind}")
def report(kind: Literal["sales", "user-growth", "seller-performance", "product-performance", "orders", "payments", "commission", "refunds"],
           request: Request, date_from: date | None = None, date_to: date | None = None,
           period: Literal["day", "week", "month"] = "day", format: Literal["json", "csv"] = "json",
           admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    dt = date_to or date.today()
    df = date_from or dt - timedelta(days=30)
    if df > dt or (dt - df).days > 731:
        raise bad_request("invalid_range", "Choose a date range of up to two years")
    data = _report(conn, kind, df, dt, period)
    if format == "json":
        return {"report": kind, "from": df, "to": dt, "period": period, "rows": data}
    log_admin(conn, request, admin.id, "report_exported", "report", kind, {"from": str(df), "to": str(dt)})
    buf = io.StringIO()
    if data:
        w = csv.DictWriter(buf, fieldnames=list(data[0].keys()))
        w.writeheader()
        for r in data:
            # Neutralise spreadsheet formula injection in user-entered text.
            w.writerow({k: ("'" + v if isinstance(v, str) and v[:1] in "=+-@" else v) for k, v in r.items()})
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="campcart-{kind}-{df}-to-{dt}.csv"'})

# ---------------------------------------------------------------- activity logs & settings


@router.get("/activity-logs")
def activity_logs(action: str | None = Query(None, max_length=60), entity_type: str | None = Query(None, max_length=30),
                  pg: Page = Depends(page_params), admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    where, params = ["true"], {}
    if action:
        where.append("l.action = :act"); params["act"] = action
    if entity_type:
        where.append("l.entity_type = :et"); params["et"] = entity_type
    w = " and ".join(where)
    total = scalar(conn, f"select count(*) from admin_activity_logs l where {w}", **params)
    items = rows(conn, f"""select l.id, l.action, l.entity_type, l.entity_id, l.details, l.ip_address, l.created_at,
                             l.admin_id::text, p.full_name as admin_name, p.email as admin_email
                           from admin_activity_logs l join profiles p on p.id = l.admin_id where {w}
                           order by l.created_at desc limit :l offset :o""", l=pg.page_size, o=pg.offset, **params)
    return pg.wrap(items, total)


@router.get("/settings")
def settings(admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    return {r["key"]: r["value"] for r in rows(conn, "select key, value from platform_settings")}


@router.put("/settings/upi")
def set_upi(body: UpiSettingsIn, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    upi_id = body.upi_id.strip()
    if upi_id and not pay_svc.UPI_ID_RE.match(upi_id):
        raise bad_request("invalid_upi_id", "Enter a UPI ID like name@okaxis")
    old = pay_svc.upi_settings(conn)
    for k, v in (("admin_upi_id", upi_id), ("admin_upi_name", body.payee_name.strip())):
        execute(conn, """insert into platform_settings (key, value, updated_by, updated_at) values (:k, to_jsonb(cast(:v as text)), cast(:a as uuid), now())
                         on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()""",
                k=k, v=v, a=admin.id)
    log_admin(conn, request, admin.id, "upi_settings_changed", "settings", "upi",
              {"from": old["upi_id"] or None, "to": upi_id or None, "payee_name": body.payee_name.strip()})
    return pay_svc.upi_settings(conn)


@router.put("/settings/commission")
def set_commission(body: CommissionIn, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    old = scalar(conn, "select value from platform_settings where key = 'commission_rate_bps'")
    execute(conn, """insert into platform_settings (key, value, updated_by, updated_at) values ('commission_rate_bps', to_jsonb(:v), cast(:a as uuid), now())
                     on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()""",
            v=body.commission_rate_bps, a=admin.id)
    log_admin(conn, request, admin.id, "commission_changed", "settings", "commission_rate_bps", {"from": old, "to": body.commission_rate_bps})
    return settings(admin, conn)
