"""Authentication and role-based access control."""
import time

import jwt

from tests.conftest import JWT_SECRET, SUPABASE_URL, sql, token_for


def bearer(t):
    return {"Authorization": f"Bearer {t}"}


def test_requires_token(client):
    r = client.get("/api/v1/me")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"


def test_valid_token_returns_profile(make_user):
    u = make_user(name="Asha Rao")
    r = u.get("/api/v1/me")
    assert r.status_code == 200
    body = r.json()
    assert body["full_name"] == "Asha Rao"
    assert body["roles"] == ["buyer"]  # every new account starts as a buyer only


def test_rejects_wrong_signature(client, make_user):
    u = make_user()
    r = client.get("/api/v1/me", headers=bearer(token_for(u.id, secret="x" * 40)))
    assert r.status_code == 401


def test_rejects_expired_token(client, make_user):
    u = make_user()
    r = client.get("/api/v1/me", headers=bearer(token_for(u.id, expires_in=-10)))
    assert r.status_code == 401 and r.json()["error"]["code"] == "token_expired"


def test_rejects_wrong_audience_and_issuer(client, make_user):
    u = make_user()
    now = int(time.time())
    base = {"sub": u.id, "exp": now + 60, "iss": f"{SUPABASE_URL}/auth/v1", "aud": "authenticated"}
    for bad in ({"aud": "anon"}, {"iss": "https://evil.example.com/auth/v1"}):
        t = jwt.encode({**base, **bad}, JWT_SECRET, algorithm="HS256")
        assert client.get("/api/v1/me", headers=bearer(t)).status_code == 401


def test_rejects_unsigned_token(client, make_user):
    u = make_user()
    t = jwt.encode({"sub": u.id, "aud": "authenticated", "exp": int(time.time()) + 60}, key=None, algorithm="none")
    assert client.get("/api/v1/me", headers=bearer(t)).status_code == 401


def test_rejects_garbage_token(client):
    assert client.get("/api/v1/me", headers=bearer("not.a.jwt")).status_code == 401


def test_role_claims_in_token_are_ignored(client, make_user):
    u = make_user()
    t = token_for(u.id, app_metadata={"role": "admin"}, user_role="admin", role="service_role")
    assert client.get("/api/v1/admin/dashboard", headers=bearer(t)).status_code == 403


def test_buyer_cannot_use_seller_or_admin_api(make_user):
    u = make_user()
    assert u.get("/api/v1/seller/dashboard").status_code == 403
    assert u.get("/api/v1/admin/dashboard").status_code == 403


def test_seller_cannot_use_admin_api(make_seller):
    s = make_seller()
    assert s.get("/api/v1/seller/dashboard").status_code == 200
    assert s.get("/api/v1/admin/users").status_code == 403


def test_pending_or_rejected_seller_has_no_seller_access(make_seller):
    for status in ("pending", "rejected", "suspended"):
        s = make_seller(status=status)
        assert s.get("/api/v1/seller/dashboard").status_code == 403


def test_suspended_account_is_blocked(make_user):
    u = make_user()
    sql("update profiles set status = 'suspended' where id = %s", u.id)
    r = u.get("/api/v1/me")
    assert r.status_code == 403


def test_token_for_deleted_user(client):
    import uuid
    assert client.get("/api/v1/me", headers=bearer(token_for(str(uuid.uuid4())))).status_code == 401


def test_profile_update_cannot_change_role_or_status(make_user):
    u = make_user()
    r = u.patch("/api/v1/me", json={"full_name": "New Name", "status": "active", "roles": ["admin"]})
    assert r.status_code == 422  # unknown fields are rejected outright
    r = u.patch("/api/v1/me", json={"full_name": "New Name", "phone": "+919876543210"})
    assert r.status_code == 200 and r.json()["full_name"] == "New Name"
    assert r.json()["roles"] == ["buyer"]


def test_avatar_path_must_be_in_own_folder(make_user):
    u, other = make_user(), make_user()
    r = u.patch("/api/v1/me", json={"avatar_path": f"{other.id}/me.jpg"})
    assert r.status_code == 400
    r = u.patch("/api/v1/me", json={"avatar_path": f"{u.id}/../{other.id}/x.jpg"})
    assert r.status_code == 400
