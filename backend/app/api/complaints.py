"""Complaints, reports and disputes raised by buyers or sellers."""
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.engine import Connection

from app.core.db import execute, get_db, row, rows, scalar
from app.core.errors import bad_request, conflict, not_found
from app.core.security import CurrentUser, get_current_user
from app.schemas.requests import ComplaintIn, ComplaintMessage
from app.services.common import notify, notify_admins, validate_upload_path

router = APIRouter(prefix="/complaints", tags=["complaints"])


@router.post("", status_code=201)
def create(body: ComplaintIn, user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    against = str(body.against_user_id) if body.against_user_id else None
    if body.order_id:
        o = row(conn, "select buyer_id::text, seller_id::text from orders where id = cast(:id as uuid)", id=str(body.order_id))
        # You may only raise a complaint about an order you are part of.
        if not o or user.id not in (o["buyer_id"], o["seller_id"]):
            raise not_found("Order")
        if not against:
            against = o["seller_id"] if user.id == o["buyer_id"] else o["buyer_id"]
    if body.product_id:
        p = row(conn, "select seller_id::text from products where id = cast(:id as uuid)", id=str(body.product_id))
        if not p:
            raise not_found("Product")
        against = against or p["seller_id"]
    if against == user.id:
        raise bad_request("invalid_target", "You cannot raise a complaint against yourself")
    if against and not scalar(conn, "select exists(select 1 from profiles where id = cast(:id as uuid))", id=against):
        raise not_found("User")
    for path in body.evidence_paths:
        validate_upload_path(conn, "complaint-evidence", path, user.id)

    dup = scalar(conn, """select exists(select 1 from complaints where raised_by = cast(:u as uuid) and status in ('open','investigating')
                          and type = cast(:t as complaint_type)
                          and coalesce(order_id::text,'') = coalesce(:o,'') and coalesce(product_id::text,'') = coalesce(:p,''))""",
                 u=user.id, t=body.type, o=str(body.order_id) if body.order_id else None, p=str(body.product_id) if body.product_id else None)
    if dup:
        raise conflict("duplicate_complaint", "You already have an open complaint about this")

    cid = scalar(conn, """insert into complaints (raised_by, type, order_id, product_id, against_user_id, subject, description)
                          values (cast(:u as uuid), cast(:t as complaint_type), cast(:o as uuid), cast(:p as uuid), cast(:a as uuid), :s, :d)
                          returning id::text""",
                 u=user.id, t=body.type, o=str(body.order_id) if body.order_id else None,
                 p=str(body.product_id) if body.product_id else None, a=against, s=body.subject, d=body.description)
    for path in body.evidence_paths:
        execute(conn, "insert into complaint_evidence (complaint_id, uploaded_by, storage_path) values (cast(:c as uuid), cast(:u as uuid), :p)",
                c=cid, u=user.id, p=path)
    number = scalar(conn, "select complaint_number from complaints where id = cast(:c as uuid)", c=cid)
    notify_admins(conn, "new_complaint", f"New complaint {number}", body.subject, {"complaint_id": cid})
    if against and body.type != "product_report":
        notify(conn, against, "new_complaint", "A complaint was raised about you", body.subject, {"complaint_id": cid})
    return get_one(UUID(cid), user, conn)


@router.get("")
def mine(user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    return rows(conn, """select c.id::text, c.complaint_number, c.type::text, c.subject, c.status::text, c.created_at, c.updated_at,
                                o.order_number
                         from complaints c left join orders o on o.id = c.order_id
                         where c.raised_by = cast(:u as uuid) order by c.created_at desc limit 100""", u=user.id)


@router.get("/{complaint_id}")
def get_one(complaint_id: UUID, user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    c = row(conn, """select c.id::text, c.complaint_number, c.type::text, c.subject, c.description, c.status::text, c.resolution,
                            c.resolved_at, c.created_at, c.order_id::text, c.product_id::text, o.order_number
                     from complaints c left join orders o on o.id = c.order_id
                     where c.id = cast(:c as uuid) and c.raised_by = cast(:u as uuid)""", c=str(complaint_id), u=user.id)
    if not c:
        raise not_found("Complaint")
    # Internal admin notes are never returned to the complainant.
    c["messages"] = rows(conn, """select n.note, n.created_at, n.status_change::text, n.author_id = cast(:u as uuid) as mine
                                  from complaint_notes n where n.complaint_id = cast(:c as uuid) and not n.is_internal
                                  order by n.created_at""", c=str(complaint_id), u=user.id)
    c["evidence_count"] = scalar(conn, "select count(*) from complaint_evidence where complaint_id = cast(:c as uuid)", c=str(complaint_id))
    return c


@router.post("/{complaint_id}/messages")
def add_message(complaint_id: UUID, body: ComplaintMessage, user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    c = row(conn, "select status::text, assigned_admin_id::text from complaints where id = cast(:c as uuid) and raised_by = cast(:u as uuid)",
            c=str(complaint_id), u=user.id)
    if not c:
        raise not_found("Complaint")
    if c["status"] in ("resolved", "rejected"):
        raise conflict("complaint_closed", "This complaint is closed. Raise a new one if the problem continues.")
    execute(conn, "insert into complaint_notes (complaint_id, author_id, note, is_internal) values (cast(:c as uuid), cast(:u as uuid), :n, false)",
            c=str(complaint_id), u=user.id, n=body.message)
    if c["assigned_admin_id"]:
        notify(conn, c["assigned_admin_id"], "complaint_update", "New message on an assigned complaint", body.message[:120], {"complaint_id": str(complaint_id)})
    return get_one(complaint_id, user, conn)
