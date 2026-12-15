"""Health, headers, CORS, validation format, rate limiting, notifications."""
from app.core.middleware import RateLimiter


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["database"] == "ok"


def test_security_headers(client):
    r = client.get("/api/v1/catalog/categories")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert r.headers["x-request-id"]


def test_cors_allows_only_configured_origins(client):
    ok = client.options("/api/v1/me", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    bad = client.options("/api/v1/me", headers={"Origin": "https://evil.example.com", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in bad.headers


def test_validation_errors_are_structured(make_user):
    r = make_user().put("/api/v1/cart/items/not-a-uuid", json={"quantity": 0})
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] == "validation_error" and err["details"]


def test_unknown_ids_return_404(client, make_user):
    import uuid
    assert client.get(f"/api/v1/catalog/products/{uuid.uuid4()}").status_code == 404
    assert make_user().get(f"/api/v1/orders/{uuid.uuid4()}").status_code == 404


def test_rate_limiter():
    rl = RateLimiter(per_minute=3)
    assert [rl.allow("ip") for _ in range(4)] == [True, True, True, False]
    assert rl.allow("other-ip")


def test_strict_endpoint_limit(client, make_user, monkeypatch):
    from app.core import middleware
    monkeypatch.setitem(middleware.STRICT_PATHS, "/api/v1/complaints", 2)
    u = make_user()
    headers = {**u.headers, "X-Forwarded-For": "203.0.113.9"}
    codes = [client.post("/api/v1/complaints", headers=headers, json={}).status_code for _ in range(3)]
    assert codes == [422, 422, 429]


def test_notifications_read(make_user, make_seller, make_product):
    from tests.conftest import checkout_body
    s, b = make_seller(), make_user()
    pid = make_product(s)
    b.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": pid, "quantity": 1}]))
    n = s.get("/api/v1/notifications", params={"unread_only": True}).json()
    assert n["total"] >= 1 and n["items"][0]["type"] == "new_order"
    assert b.post(f"/api/v1/notifications/{n['items'][0]['id']}/read").status_code == 404  # not theirs
    assert s.post(f"/api/v1/notifications/{n['items'][0]['id']}/read").status_code == 200
    s.post("/api/v1/notifications/read-all")
    assert s.get("/api/v1/me").json()["unread_notifications"] == 0
