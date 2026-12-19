from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.engine import Connection

from app.core.db import execute, row, rows, scalar
from app.core.db import get_db
from app.core.errors import not_found
from app.core.security import CurrentUser, get_current_user
from app.schemas.requests import ProfileUpdate, PushTokenIn
from app.services.common import PHONE_REMINDER_TYPE, Page, page_params, public_url, remind_missing_phone, validate_upload_path

router = APIRouter(tags=["account"])


def _profile(conn: Connection, user: CurrentUser) -> dict:
    p = row(conn, """select id::text, full_name, email, phone, avatar_path, status::text, accepted_terms_at, created_at
                     from profiles where id = cast(:id as uuid)""", id=user.id)
    p["avatar_url"] = public_url("avatars", p.pop("avatar_path"))
    p["roles"] = sorted(user.roles)
    seller = row(conn, """select store_name, status::text, rejection_reason, pickup_location, description, reviewed_at
                          from seller_profiles where user_id = cast(:id as uuid)""", id=user.id)
    p["seller"] = seller
    p["unread_notifications"] = scalar(conn, "select count(*) from notifications where user_id = cast(:id as uuid) and read_at is null", id=user.id)
    p["cart_count"] = scalar(conn, "select coalesce(sum(quantity), 0) from cart_items where user_id = cast(:id as uuid)", id=user.id)
    return p


@router.get("/me")
def me(user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    p = _profile(conn, user)
    if not (p["phone"] or "").strip() and remind_missing_phone(conn, user.id):
        p = _profile(conn, user)   # include the new reminder in the unread count
    return p


@router.patch("/me")
def update_me(body: ProfileUpdate, user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    if body.avatar_path:
        validate_upload_path(conn, "avatars", body.avatar_path, user.id)
    sets, params = [], {"id": user.id}
    for f in ("full_name", "phone", "avatar_path"):
        v = getattr(body, f)
        if v is not None:
            sets.append(f"{f} = :{f}"); params[f] = v
    if body.accept_terms:
        sets.append("accepted_terms_at = coalesce(accepted_terms_at, now())")
    if sets:
        execute(conn, f"update profiles set {', '.join(sets)} where id = cast(:id as uuid)", **params)
    if body.phone:   # number added: the reminder has done its job
        execute(conn, """update notifications set read_at = now()
                         where user_id = cast(:id as uuid) and type = :t and read_at is null""", id=user.id, t=PHONE_REMINDER_TYPE)
    return _profile(conn, user)


@router.get("/notifications")
def notifications(unread_only: bool = False, pg: Page = Depends(page_params),
                  user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    w = "and read_at is null" if unread_only else ""
    total = scalar(conn, f"select count(*) from notifications where user_id = cast(:u as uuid) {w}", u=user.id)
    items = rows(conn, f"""select id::text, type, title, body, data, read_at, created_at from notifications
                          where user_id = cast(:u as uuid) {w} order by created_at desc limit :l offset :o""",
                 u=user.id, l=pg.page_size, o=pg.offset)
    return pg.wrap(items, total)


@router.post("/notifications/{notification_id}/read")
def mark_read(notification_id: UUID, user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    n = execute(conn, """update notifications set read_at = coalesce(read_at, now())
                         where id = cast(:id as uuid) and user_id = cast(:u as uuid)""", id=str(notification_id), u=user.id)
    if not n:
        raise not_found("Notification")
    return {"ok": True}


@router.post("/notifications/read-all")
def mark_all_read(user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    execute(conn, "update notifications set read_at = now() where user_id = cast(:u as uuid) and read_at is null", u=user.id)
    return {"ok": True}


@router.post("/push-tokens")
def register_push_token(body: PushTokenIn, user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    execute(conn, """insert into push_tokens (token, user_id, platform) values (:t, cast(:u as uuid), :p)
                     on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform""",
            t=body.token, u=user.id, p=body.platform)
    return {"ok": True}


@router.delete("/push-tokens/{token}")
def remove_push_token(token: str, user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    execute(conn, "delete from push_tokens where token = :t and user_id = cast(:u as uuid)", t=token, u=user.id)
    return {"ok": True}
