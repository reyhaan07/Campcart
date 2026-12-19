"""A buyer's mobile number is compulsory; users without one get an in-app reminder."""
from tests.conftest import sql


def _no_phone(make_user):
    u = make_user()
    sql("update profiles set phone = null where id = %s", u.id)
    return u


def test_me_reminds_a_user_without_a_phone_once(make_user):
    u = _no_phone(make_user)
    me = u.get("/api/v1/me").json()
    assert me["phone"] is None and me["unread_notifications"] == 1
    n = u.get("/api/v1/notifications").json()["items"][0]
    assert n["type"] == "phone_required" and n["data"]["route"] == "/profile-edit"
    u.get("/api/v1/me")
    assert u.get("/api/v1/me").json()["unread_notifications"] == 1   # not duplicated
    # adding the number clears the reminder
    me = u.patch("/api/v1/me", json={"phone": "9876543210"}).json()
    assert me["phone"] == "9876543210" and me["unread_notifications"] == 0


def test_users_with_a_phone_get_no_reminder(make_user):
    u = make_user()
    assert u.get("/api/v1/me").json()["unread_notifications"] == 0


def test_phone_cannot_be_blanked(make_user):
    u = make_user()
    assert u.patch("/api/v1/me", json={"phone": ""}).status_code == 422
    assert u.patch("/api/v1/me", json={"phone": "abc"}).status_code == 422


def test_checkout_needs_a_phone_on_the_profile(make_user, make_seller, make_product):
    s = make_seller()
    p = make_product(s)
    u = _no_phone(make_user)
    body = {"idempotency_key": "k-phone-1", "contact_name": "Buyer", "contact_phone": "9876543210",
            "payment_method": "pay_on_collection", "items": [{"product_id": p, "quantity": 1}]}
    r = u.post("/api/v1/orders/checkout", json=body)
    assert r.status_code == 409 and r.json()["error"]["code"] == "phone_required"
    u.patch("/api/v1/me", json={"phone": "9876543210"})
    assert u.post("/api/v1/orders/checkout", json=body).status_code == 201


def test_admin_lists_and_reminds_users_without_a_phone(admin, make_user):
    a, b = _no_phone(make_user), _no_phone(make_user)
    assert make_user().get("/api/v1/admin/users/missing-phone").status_code == 403
    d = admin.get("/api/v1/admin/users/missing-phone").json()
    ids = {x["id"] for x in d["items"]}
    assert {a.id, b.id} <= ids and d["count"] == len(d["items"])
    assert admin.post("/api/v1/admin/users/remind-missing-phone").json()["sent"] >= 2
    assert admin.post("/api/v1/admin/users/remind-missing-phone").json()["sent"] == 0   # idempotent
    assert all(x["reminded"] for x in admin.get("/api/v1/admin/users/missing-phone").json()["items"])
    listed = {x["id"] for x in admin.get("/api/v1/admin/users?missing_phone=true&page_size=100").json()["items"]}
    assert {a.id, b.id} <= listed
