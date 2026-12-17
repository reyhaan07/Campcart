"""Campus home screen: notices and upcoming events. Admins post them; every signed-in user reads them."""
from datetime import date, timedelta, timezone, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from sqlalchemy.engine import Connection

from app.core.db import execute, get_db, row, rows, scalar
from app.core.errors import not_found
from app.core.security import CurrentUser, get_current_user, require_admin
from app.schemas.requests import EventIn, NoticeIn
from app.services.common import Page, log_admin, page_params

router = APIRouter(tags=["campus"])
IST = timezone(timedelta(hours=5, minutes=30))

NOTICE_COLS = "n.id::text, n.title, n.body, n.created_at, p.full_name as posted_by"
EVENT_COLS = "e.id::text, e.title, e.starts_on, e.location, e.created_at"


def _today() -> date:
    return datetime.now(IST).date()   # campus dates are local (India)


@router.get("/campus/home")
def home(user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    return {
        "notices": rows(conn, f"""select {NOTICE_COLS} from campus_notices n join profiles p on p.id = n.created_by
                                  order by n.created_at desc limit 3"""),
        "events": rows(conn, f"select {EVENT_COLS} from campus_events e where e.starts_on >= :d order by e.starts_on, e.title limit 5",
                       d=_today()),
    }


@router.get("/campus/notices")
def notices(pg: Page = Depends(page_params), user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    total = scalar(conn, "select count(*) from campus_notices")
    items = rows(conn, f"""select {NOTICE_COLS} from campus_notices n join profiles p on p.id = n.created_by
                           order by n.created_at desc limit :l offset :o""", l=pg.page_size, o=pg.offset)
    return pg.wrap(items, total)


# ---------------------------------------------------------------- admin


@router.get("/admin/campus")
def admin_list(admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    return {
        "notices": rows(conn, f"""select {NOTICE_COLS} from campus_notices n join profiles p on p.id = n.created_by
                                  order by n.created_at desc limit 100"""),
        "events": rows(conn, f"select {EVENT_COLS} from campus_events e order by e.starts_on desc limit 100"),
        "today": _today(),
    }


@router.post("/admin/campus/notices", status_code=201)
def add_notice(body: NoticeIn, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    nid = scalar(conn, "insert into campus_notices (title, body, created_by) values (:t, :b, cast(:a as uuid)) returning id::text",
                 t=body.title.strip(), b=(body.body or "").strip() or None, a=admin.id)
    log_admin(conn, request, admin.id, "notice_posted", "notice", nid, {"title": body.title.strip()})
    return row(conn, f"select {NOTICE_COLS} from campus_notices n join profiles p on p.id = n.created_by where n.id = cast(:id as uuid)", id=nid)


@router.delete("/admin/campus/notices/{notice_id}", status_code=204)
def delete_notice(notice_id: UUID, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    title = scalar(conn, "delete from campus_notices where id = cast(:id as uuid) returning title", id=str(notice_id))
    if title is None:
        raise not_found("Notice")
    log_admin(conn, request, admin.id, "notice_deleted", "notice", str(notice_id), {"title": title})


@router.post("/admin/campus/events", status_code=201)
def add_event(body: EventIn, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    eid = scalar(conn, """insert into campus_events (title, starts_on, location, created_by)
                          values (:t, :d, :l, cast(:a as uuid)) returning id::text""",
                 t=body.title.strip(), d=body.starts_on, l=(body.location or "").strip() or None, a=admin.id)
    log_admin(conn, request, admin.id, "event_added", "event", eid, {"title": body.title.strip(), "starts_on": body.starts_on})
    return row(conn, f"select {EVENT_COLS} from campus_events e where e.id = cast(:id as uuid)", id=eid)


@router.delete("/admin/campus/events/{event_id}", status_code=204)
def delete_event(event_id: UUID, request: Request, admin: CurrentUser = Depends(require_admin), conn: Connection = Depends(get_db)):
    title = scalar(conn, "delete from campus_events where id = cast(:id as uuid) returning title", id=str(event_id))
    if title is None:
        raise not_found("Event")
    log_admin(conn, request, admin.id, "event_deleted", "event", str(event_id), {"title": title})
