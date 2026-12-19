import json
import math
import re
from typing import Any

from fastapi import Request
from sqlalchemy.engine import Connection

from app.core.config import get_settings
from app.core.db import execute, row, rows, scalar
from app.core.errors import bad_request

# ---------------------------------------------------------------- pagination


class Page:
    def __init__(self, page: int = 1, page_size: int = 20):
        self.page = max(1, page)
        self.page_size = min(max(1, page_size), 50)

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size

    def wrap(self, items: list, total: int) -> dict:
        return {"items": items, "page": self.page, "page_size": self.page_size, "total": total,
                "pages": math.ceil(total / self.page_size) if total else 0}


def page_params(page: int = 1, page_size: int = 20) -> Page:
    return Page(page, page_size)


# ---------------------------------------------------------------- media


def public_url(bucket: str, path: str | None) -> str | None:
    if not path:
        return None
    base = get_settings().supabase_url
    return f"{base}/storage/v1/object/public/{bucket}/{path}" if base else None


_SAFE_PATH = re.compile(r"^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$")


def validate_upload_path(conn: Connection, bucket: str, path: str, owner_id: str) -> str:
    """A client-supplied storage path must sit in the caller's own folder and must exist in storage."""
    if not _SAFE_PATH.match(path) or not path.startswith(owner_id + "/"):
        raise bad_request("invalid_file", "File path must be inside your own upload folder")
    has_storage = scalar(conn, "select to_regclass('storage.objects') is not null")
    if has_storage:
        exists = scalar(conn, "select exists(select 1 from storage.objects where bucket_id = :b and name = :n)", b=bucket, n=path)
        if not exists:
            raise bad_request("file_not_found", "Uploaded file was not found. Upload it again.")
    return path


# ---------------------------------------------------------------- audit & notifications


def log_admin(conn: Connection, request: Request | None, admin_id: str, action: str,
              entity_type: str, entity_id: str | None, details: dict | None = None) -> None:
    execute(conn, """insert into admin_activity_logs (admin_id, action, entity_type, entity_id, details, ip_address)
                     values (cast(:a as uuid), :act, :et, :eid, cast(:d as jsonb), :ip)""",
            a=admin_id, act=action, et=entity_type, eid=entity_id, d=json.dumps(details or {}, default=str),
            ip=getattr(request.state, "ip", None) if request else None)


def notify(conn: Connection, user_id: str, type_: str, title: str, body: str = "", data: dict | None = None) -> None:
    execute(conn, """insert into notifications (user_id, type, title, body, data)
                     values (cast(:u as uuid), :t, :ti, :b, cast(:d as jsonb))""",
            u=user_id, t=type_, ti=title, b=body, d=json.dumps(data or {}, default=str))


# A buyer's mobile number is compulsory: sellers call it to arrange pickup.
PHONE_REMINDER_TYPE = "phone_required"


def remind_missing_phone(conn: Connection, user_id: str | None = None) -> int:
    """Notify active users who have no mobile number (one user, or everyone when user_id is None).
    Skips users who already have an unread reminder. Returns how many reminders were created."""
    return execute(conn, """
        insert into notifications (user_id, type, title, body, data)
        select p.id, :t, 'Add your mobile number',
               'Sellers need your mobile number to arrange pickup. Add it in your profile to keep buying on CampCart.',
               '{"route": "/profile-edit"}'::jsonb
        from profiles p
        where (p.phone is null or btrim(p.phone) = '') and p.status = 'active'
          and (cast(:u as uuid) is null or p.id = cast(:u as uuid))
          and not exists (select 1 from notifications n where n.user_id = p.id and n.type = :t and n.read_at is null)""",
        t=PHONE_REMINDER_TYPE, u=user_id)


def notify_admins(conn: Connection, type_: str, title: str, body: str = "", data: dict | None = None) -> None:
    execute(conn, """insert into notifications (user_id, type, title, body, data)
                     select ur.user_id, :t, :ti, :b, cast(:d as jsonb)
                     from user_roles ur join profiles p on p.id = ur.user_id
                     where ur.role = 'admin' and p.status = 'active'""",
            t=type_, ti=title, b=body, d=json.dumps(data or {}, default=str))


# ---------------------------------------------------------------- money


def commission_rate_bps(conn: Connection) -> int:
    v = scalar(conn, "select value from platform_settings where key = 'commission_rate_bps'")
    rate = int(v) if v is not None else 500
    return max(0, min(rate, 5000))


def split_commission(subtotal_paise: int, rate_bps: int) -> tuple[int, int]:
    """Platform commission is rounded down so the seller is never short-changed by rounding."""
    commission = subtotal_paise * rate_bps // 10000
    return commission, subtotal_paise - commission


def effective_price(p: dict) -> int:
    return p["discount_price_paise"] or p["price_paise"]


def sort_clause(sort: str | None, allowed: dict[str, str], default: str) -> str:
    """Map a client sort key to a fixed SQL fragment. Never interpolate the raw value."""
    return allowed.get(sort or "", allowed[default])


def get_or_404(conn: Connection, sql: str, what: str, **params: Any) -> dict:
    from app.core.errors import not_found
    r = row(conn, sql, **params)
    if not r:
        raise not_found(what)
    return r


def ids(items: list[dict], key: str = "id") -> list[str]:
    return [str(i[key]) for i in items]


def fetch_images(conn: Connection, product_ids: list[str]) -> dict[str, list[dict]]:
    if not product_ids:
        return {}
    out: dict[str, list[dict]] = {}
    for r in rows(conn, """select product_id::text, storage_path, position from product_images
                           where product_id = any(cast(:ids as uuid[])) order by position""", ids=product_ids):
        out.setdefault(r["product_id"], []).append(
            {"path": r["storage_path"], "url": public_url("product-images", r["storage_path"]), "position": r["position"]})
    return out
