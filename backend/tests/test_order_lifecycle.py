"""Order state machine, fulfilment, reviews, earnings and payouts."""
import pytest

from tests.conftest import checkout_body, sql


@pytest.fixture
def placed(make_user, make_seller, make_product):
    s, b = make_seller(), make_user()
    pid = make_product(s, price=10000, stock=5)
    r = b.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": pid, "quantity": 2}]))
    assert r.status_code == 201
    return s, b, pid, r.json()["orders"][0]["id"]


def test_full_happy_path(placed):
    s, b, pid, oid = placed
    assert s.get(f"/api/v1/seller/orders/{oid}").json()["allowed_actions"] == ["confirmed", "cancelled"]
    assert s.post(f"/api/v1/seller/orders/{oid}/accept").json()["status"] == "confirmed"
    assert s.post(f"/api/v1/seller/orders/{oid}/ready").json()["status"] == "ready_for_collection"
    assert s.post(f"/api/v1/seller/orders/{oid}/complete", json={"payment_received": False}).status_code == 422
    done = s.post(f"/api/v1/seller/orders/{oid}/complete", json={"payment_received": True}).json()
    assert done["status"] == "completed" and done["payment_status"] == "paid"
    assert done["payments"][0]["provider"] == "cash_on_collection"

    o = b.get(f"/api/v1/orders/{oid}").json()
    assert [h["to_status"] for h in o["history"]] == ["pending", "confirmed", "ready_for_collection", "completed"]
    assert sql("select sold_count from products where id = %s", pid)[0][0] == 2
    titles = [n["title"] for n in b.get("/api/v1/notifications").json()["items"]]
    assert any("Ready for collection" in t for t in titles)


def test_invalid_transitions_are_rejected(placed):
    s, b, _, oid = placed
    assert s.post(f"/api/v1/seller/orders/{oid}/ready").status_code == 409          # pending → ready skips a step
    assert s.post(f"/api/v1/seller/orders/{oid}/complete", json={"payment_received": True}).status_code == 409
    s.post(f"/api/v1/seller/orders/{oid}/accept")
    assert s.post(f"/api/v1/seller/orders/{oid}/accept").status_code == 409         # twice
    assert b.post(f"/api/v1/orders/{oid}/cancel", json={"reason": "changed my mind"}).status_code == 409  # buyer can't cancel once confirmed (clear message)


def test_buyer_cancel_restores_stock(placed):
    s, b, pid, oid = placed
    assert sql("select stock from products where id = %s", pid)[0][0] == 3
    assert b.post(f"/api/v1/orders/{oid}/cancel", json={"reason": ""}).status_code == 422
    r = b.post(f"/api/v1/orders/{oid}/cancel", json={"reason": "Found it cheaper"})
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert sql("select stock from products where id = %s", pid)[0][0] == 5
    assert b.post(f"/api/v1/orders/{oid}/cancel", json={"reason": "again"}).status_code == 409


def test_seller_reject_requires_reason(placed):
    s, _, _, oid = placed
    assert s.post(f"/api/v1/seller/orders/{oid}/reject", json={}).status_code == 422
    assert s.post(f"/api/v1/seller/orders/{oid}/reject", json={"reason": "Out of stock in reality"}).json()["status"] == "cancelled"


def test_orders_are_private(placed, make_user, make_seller):
    s, b, _, oid = placed
    stranger, other_seller = make_user(), make_seller()
    assert stranger.get(f"/api/v1/orders/{oid}").status_code == 404
    assert stranger.post(f"/api/v1/orders/{oid}/cancel", json={"reason": "not mine"}).status_code == 404
    assert other_seller.get(f"/api/v1/seller/orders/{oid}").status_code == 404
    assert other_seller.post(f"/api/v1/seller/orders/{oid}/accept").status_code == 404
    assert s.get(f"/api/v1/orders/{oid}").status_code == 404  # seller uses the seller endpoint, not the buyer one
    assert oid not in [o["id"] for o in other_seller.get("/api/v1/seller/orders").json()["items"]]


def test_reviews_only_after_completion(placed):
    s, b, pid, oid = placed
    body = {"product_id": pid, "rating": 5, "comment": "Great"}
    assert b.post(f"/api/v1/orders/{oid}/reviews", json=body).status_code == 400
    for step in ("accept", "ready"):
        s.post(f"/api/v1/seller/orders/{oid}/{step}")
    s.post(f"/api/v1/seller/orders/{oid}/complete", json={"payment_received": True})
    assert b.post(f"/api/v1/orders/{oid}/reviews", json={**body, "rating": 6}).status_code == 422
    assert b.post(f"/api/v1/orders/{oid}/reviews", json=body).status_code == 201
    assert b.post(f"/api/v1/orders/{oid}/reviews", json=body).status_code == 409
    assert b.get(f"/api/v1/catalog/products/{pid}").json()["rating_avg"] == 5.0


def _complete(s, oid):
    for step in ("accept", "ready"):
        s.post(f"/api/v1/seller/orders/{oid}/{step}")
    return s.post(f"/api/v1/seller/orders/{oid}/complete", json={"payment_received": True})


def test_cash_sale_creates_commission_owed_and_admin_settles_it(placed, admin):
    s, b, _, oid = placed
    summary = s.get("/api/v1/seller/earnings").json()["summary"]
    assert summary["pending_earnings_paise"] == 19000 and summary["balance"]["balance_paise"] == 0
    assert s.post("/api/v1/seller/payouts", json={"amount_paise": 100}).status_code in (404, 405)  # payout requests are gone

    _complete(s, oid)  # cash order of ₹200 at 5%: the seller holds ₹200 and owes ₹10
    bal = s.get("/api/v1/seller/earnings").json()["summary"]["balance"]
    assert (bal["cash_commission_paise"], bal["balance_paise"], bal["owed_by_seller_paise"]) == (1000, -1000, 1000)
    assert any(n["type"] == "cash_reported" and "owes ₹10" in n["body"] for n in admin.get("/api/v1/notifications").json()["items"])

    r = admin.post(f"/api/v1/admin/sellers/{s.id}/settlements",
                   json={"direction": "from_seller", "amount_paise": 1000, "method": "upi", "reference": "412345678901"})
    assert r.status_code == 201 and r.json()["balance_paise"] == 0
    e = s.get("/api/v1/seller/earnings").json()
    assert e["summary"]["balance"]["balance_paise"] == 0 and e["settlements"][0]["reference"] == "412345678901"
    assert sql("select count(*) from admin_activity_logs where action = 'settlement_recorded' and entity_id = %s", s.id)[0][0] == 1
    assert s.post(f"/api/v1/admin/sellers/{s.id}/settlements",
                  json={"direction": "to_seller", "amount_paise": 1, "method": "upi"}).status_code == 403  # sellers can't record


def test_seller_cannot_edit_own_earnings(make_seller):
    s = make_seller()
    # There is no endpoint that accepts earnings or commission figures.
    assert s.patch("/api/v1/seller/earnings", json={"net_earnings_paise": 999999}).status_code == 405


def test_commission_change_applies_to_new_orders_only(placed, admin, make_user, make_product):
    s, _, _, oid = placed
    assert admin.put("/api/v1/admin/settings/commission", json={"commission_rate_bps": 1000}).status_code == 200
    try:
        b2 = make_user()
        pid = make_product(s, price=10000)
        new = b2.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": pid, "quantity": 1}])).json()["orders"][0]["id"]
        assert sql("select commission_paise from orders where id = %s", new)[0][0] == 1000
        assert sql("select commission_paise from orders where id = %s", oid)[0][0] == 1000  # old order (2 × ₹100 at 5%) unchanged
    finally:
        admin.put("/api/v1/admin/settings/commission", json={"commission_rate_bps": 500})


def test_buyer_cancelling_after_acceptance_gets_a_clear_answer(make_user, make_seller, make_product):
    from tests.conftest import checkout_body
    s, b = make_seller(), make_user()
    pid = make_product(s)
    oid = b.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": pid, "quantity": 1}])).json()["orders"][0]["id"]
    assert s.post(f"/api/v1/seller/orders/{oid}/accept").status_code == 200
    r = b.post(f"/api/v1/orders/{oid}/cancel", json={"reason": "Changed my mind"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "seller_accepted"
