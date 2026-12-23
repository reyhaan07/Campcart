"""Phone push notifications through Expo's push service (which delivers via Firebase on Android).

Every in-app notification (the bell) is also sent to the user's registered phones. notify() only writes
the row; this sender picks rows up after their transaction has committed, so an action that fails and
rolls back never sends a push. A push that can't be delivered isn't retried: the bell still has it.
Off unless PUSH_NOTIFICATIONS_ENABLED=true."""
import asyncio
import logging
from collections.abc import Callable

import httpx
from sqlalchemy.engine import Connection

from app.core.db import execute, get_engine, rows

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
BATCH = 100            # Expo accepts up to 100 messages per request
MAX_AGE = "15 minutes" # older unsent notifications (e.g. the API was asleep) are not pushed late
log = logging.getLogger("campcart.push")


def post_to_expo(messages: list[dict]) -> list[dict]:
    r = httpx.post(EXPO_PUSH_URL, json=messages, timeout=15, headers={"Accept": "application/json"})
    r.raise_for_status()
    return r.json().get("data", [])


def send_due(conn: Connection, post: Callable[[list[dict]], list[dict]] = post_to_expo) -> int:
    """Push one batch of new notifications. Returns how many notifications were handled."""
    due = rows(conn, f"""select id::text, user_id::text, type, title, body, data from notifications
                         where push_sent_at is null and created_at > now() - interval '{MAX_AGE}'
                         order by created_at limit :n for update skip locked""", n=BATCH)
    if not due:
        return 0
    execute(conn, "update notifications set push_sent_at = now() where id = any(cast(:ids as uuid[]))", ids=[d["id"] for d in due])
    tokens: dict[str, list[str]] = {}
    for t in rows(conn, "select token, user_id::text from push_tokens where user_id = any(cast(:u as uuid[]))",
                  u=list({d["user_id"] for d in due})):
        tokens.setdefault(t["user_id"], []).append(t["token"])
    messages = [{"to": tok, "title": d["title"], "body": d["body"] or "", "sound": "default", "channelId": "default",
                 "data": {"notification_id": d["id"], "type": d["type"], "data": d["data"] or {}}}
                for d in due for tok in tokens.get(d["user_id"], [])]
    gone: set[str] = set()
    for i in range(0, len(messages), BATCH):
        chunk = messages[i:i + BATCH]
        try:
            tickets = post(chunk)
        except Exception as e:  # network or Expo outage: the bell still has these
            log.warning("push send failed for %d message(s): %s", len(chunk), e)
            continue
        for m, t in zip(chunk, tickets):
            if t.get("status") == "error":
                err = (t.get("details") or {}).get("error")
                if err == "DeviceNotRegistered":   # app uninstalled or notifications turned off
                    gone.add(m["to"])
                else:
                    log.warning("push rejected: %s %s", err, t.get("message"))
    if gone:
        execute(conn, "delete from push_tokens where token = any(:t)", t=list(gone))
    return len(due)


def _drain() -> None:
    while True:
        with get_engine().begin() as conn:  # one transaction per batch
            if send_due(conn) < BATCH:
                return


async def run_forever(interval: float = 5.0) -> None:
    log.info("push sender started")
    while True:
        try:
            await asyncio.to_thread(_drain)
        except Exception:
            log.exception("push sender error")
        await asyncio.sleep(interval)
