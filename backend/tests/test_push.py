"""Phone push: every new in-app notification goes to the user's registered phones once."""
from app.core.db import get_engine
from app.services import push
from tests.conftest import sql


class FakeExpo:
    def __init__(self, gone=()):
        self.sent, self.gone = [], set(gone)

    def __call__(self, messages):
        self.sent.extend(messages)
        return [{"status": "error", "message": "not registered", "details": {"error": "DeviceNotRegistered"}}
                if m["to"] in self.gone else {"status": "ok", "id": "ticket"} for m in messages]


def _drain(fake):
    with get_engine().begin() as conn:
        while push.send_due(conn, post=fake) == push.BATCH:
            pass


def _notify(user, title, minutes_ago=0, data='{"order_id": "o-1"}'):
    return sql("""insert into notifications (user_id, type, title, body, data, created_at)
                  values (%s, 'order_status', %s, 'Body text', %s::jsonb, now() - make_interval(mins => %s)) returning id::text""",
               user.id, title, data, minutes_ago)[0][0]


def test_new_notifications_are_pushed_once_to_every_phone(make_user):
    u = make_user()
    sql("insert into push_tokens (token, user_id, platform) values (%s, %s, 'android'), (%s, %s, 'android')",
        f"ExponentPushToken[a-{u.id}]", u.id, f"ExponentPushToken[b-{u.id}]", u.id)
    nid = _notify(u, "Your order is ready")
    fake = FakeExpo()
    _drain(fake)
    mine = [m for m in fake.sent if m["data"]["notification_id"] == nid]
    assert sorted(m["to"] for m in mine) == sorted([f"ExponentPushToken[a-{u.id}]", f"ExponentPushToken[b-{u.id}]"])
    assert mine[0] == {"to": mine[0]["to"], "title": "Your order is ready", "body": "Body text", "sound": "default",
                       "channelId": "default", "data": {"notification_id": nid, "type": "order_status", "data": {"order_id": "o-1"}}}
    assert sql("select push_sent_at is not null from notifications where id = %s", nid)[0][0]
    again = FakeExpo()
    _drain(again)
    assert not [m for m in again.sent if m["data"]["notification_id"] == nid]


def test_uninstalled_phones_are_forgotten_and_old_or_tokenless_notifications_skipped(make_user):
    u, no_phone = make_user(), make_user()
    good, dead = f"ExponentPushToken[good-{u.id}]", f"ExponentPushToken[dead-{u.id}]"
    sql("insert into push_tokens (token, user_id, platform) values (%s, %s, 'android'), (%s, %s, 'android')", good, u.id, dead, u.id)
    old = _notify(u, "From before the API woke up", minutes_ago=60)
    new = _notify(u, "New one")
    tokenless = _notify(no_phone, "Nobody to send to")
    fake = FakeExpo(gone={dead})
    _drain(fake)
    assert {m["to"] for m in fake.sent if m["data"]["notification_id"] == new} == {good, dead}
    assert not [m for m in fake.sent if m["data"]["notification_id"] in (old, tokenless)]
    assert [r[0] for r in sql("select token from push_tokens where user_id = %s", u.id)] == [good]
    assert sql("select push_sent_at is not null from notifications where id = %s", tokenless)[0][0]   # handled, nothing sent
    assert sql("select push_sent_at is null from notifications where id = %s", old)[0][0]            # too old: left alone


def test_a_failed_send_does_not_break_the_sender(make_user):
    u = make_user()
    sql("insert into push_tokens (token, user_id, platform) values (%s, %s, 'android')", f"ExponentPushToken[x-{u.id}]", u.id)
    nid = _notify(u, "Expo is down")

    def down(_messages):
        raise RuntimeError("503 from Expo")
    _drain(down)
    assert sql("select push_sent_at is not null from notifications where id = %s", nid)[0][0]
