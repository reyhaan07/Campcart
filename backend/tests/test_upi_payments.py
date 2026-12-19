"""Pay-to-CampCart UPI flow, manual refunds, seller balance and admin notifications."""
import base64
import uuid
from types import SimpleNamespace

import pytest

from tests.conftest import checkout_body, sql

UPI = "campcart@okaxis"


def admin_titles(admin) -> list[str]:
    return [n["title"] for n in admin.get("/api/v1/notifications?page_size=50").json()["items"]]


def utr() -> str:
    return str(uuid.uuid4().int)[:12]


@pytest.fixture
def upi_on(admin):
    r = admin.put("/api/v1/admin/settings/upi", json={"upi_id": UPI, "payee_name": "CampCart Admin"})
    assert r.status_code == 200 and r.json() == {"enabled": True, "upi_id": UPI, "payee_name": "CampCart Admin"}
    yield
    sql("update platform_settings set value = '\"\"'::jsonb where key = 'admin_upi_id'")


@pytest.fixture
def upi_order(upi_on, make_user, make_seller, make_product):
    s, b = make_seller(), make_user()
    pid = make_product(s, price=10000, stock=5)
    r = b.post("/api/v1/orders/checkout", json=checkout_body(payment_method="admin_upi", items=[{"product_id": pid, "quantity": 2}]))
    assert r.status_code == 201, r.text
    return SimpleNamespace(seller=s, buyer=b, product=pid, id=r.json()["orders"][0]["id"])


def accept(o):
    assert o.seller.post(f"/api/v1/seller/orders/{o.id}/accept").status_code == 200


def pending_payment_id(o) -> str:
    return sql("select id::text from payments where order_id = %s and status = 'pending'", o.id)[0][0]


# ---------------------------------------------------------------- settings


def test_only_admins_set_a_valid_upi_id(admin, make_user, client):
    assert make_user().put("/api/v1/admin/settings/upi", json={"upi_id": UPI, "payee_name": "X Y"}).status_code == 403
    assert admin.put("/api/v1/admin/settings/upi", json={"upi_id": "not a upi id", "payee_name": "CampCart"}).json()["error"]["code"] == "invalid_upi_id"
    try:
        admin.put("/api/v1/admin/settings/upi", json={"upi_id": UPI, "payee_name": "CampCart"})
        assert client.get("/api/v1/catalog/payment-options").json() == {"cash": True, "admin_upi": True}
        assert sql("select count(*) from admin_activity_logs where action = 'upi_settings_changed'")[0][0] >= 1
    finally:
        sql("update platform_settings set value = '\"\"'::jsonb where key = 'admin_upi_id'")


# ---------------------------------------------------------------- the whole flow


def test_full_upi_flow(upi_order, admin):
    o = upi_order
    detail = o.buyer.get(f"/api/v1/orders/{o.id}").json()
    assert detail["payment_method"] == "admin_upi" and detail["upi_payment"] is None   # nothing to pay until accepted
    assert o.buyer.post(f"/api/v1/orders/{o.id}/upi-payment", json={"utr": utr()}).json()["error"]["code"] == "wait_for_seller"

    accept(o)
    buyer_notes = o.buyer.get("/api/v1/notifications").json()["items"]
    assert any("Pay ₹200 to CampCart" in n["body"] for n in buyer_notes)
    pay = o.buyer.get(f"/api/v1/orders/{o.id}").json()["upi_payment"]
    assert pay["upi_id"] == UPI and pay["amount_paise"] == 20000
    assert pay["uri"].startswith("upi://pay?pa=campcart@okaxis&pn=CampCart%20Admin&am=200.00&cu=INR&tn=CampCart%20CC")
    assert base64.b64decode(pay["qr"].split(",", 1)[1])[:8] == b"\x89PNG\r\n\x1a\n"

    # Seller can't hand over as "paid" before CampCart confirms the money.
    o.seller.post(f"/api/v1/seller/orders/{o.id}/ready")
    r = o.seller.post(f"/api/v1/seller/orders/{o.id}/complete", json={"payment_received": True})
    assert r.status_code == 409 and r.json()["error"]["code"] == "payment_pending"

    assert o.buyer.post(f"/api/v1/orders/{o.id}/upi-payment", json={"utr": "12345678901"}).status_code == 422  # 11 digits
    first = utr()
    claim = o.buyer.post(f"/api/v1/orders/{o.id}/upi-payment", json={"utr": first}).json()["upi_claim"]
    assert (claim["utr"], claim["status"]) == (first, "pending")
    assert o.buyer.post(f"/api/v1/orders/{o.id}/upi-payment", json={"utr": utr()}).json()["error"]["code"] == "claim_pending"
    assert any("Check UPI payment" in t for t in admin_titles(admin))
    queue = admin.get("/api/v1/admin/payments/upi-pending").json()["items"]
    assert any(q["utr"] == first and q["amount_paise"] == 20000 for q in queue)

    # Admin can't find it: reject with a reason; the buyer resubmits (a used UTR is refused).
    pid = pending_payment_id(o)
    assert admin.post(f"/api/v1/admin/payments/{pid}/review", json={"action": "reject"}).status_code == 422
    assert admin.post(f"/api/v1/admin/payments/{pid}/review", json={"action": "reject", "reason": "No such credit in the bank account."}).json()["status"] == "failed"
    assert any("Payment not found" in n["title"] for n in o.buyer.get("/api/v1/notifications").json()["items"])
    assert o.buyer.post(f"/api/v1/orders/{o.id}/upi-payment", json={"utr": first}).json()["error"]["code"] == "utr_used"
    second = utr()
    assert o.buyer.post(f"/api/v1/orders/{o.id}/upi-payment", json={"utr": second}).status_code == 200
    pid = pending_payment_id(o)
    assert o.seller.post(f"/api/v1/admin/payments/{pid}/review", json={"action": "approve"}).status_code == 403
    assert admin.post(f"/api/v1/admin/payments/{pid}/review", json={"action": "approve"}).json()["status"] == "paid"
    assert admin.post(f"/api/v1/admin/payments/{pid}/review", json={"action": "approve"}).json()["error"]["code"] == "already_reviewed"
    assert any("is paid" in n["title"] for n in o.seller.get("/api/v1/notifications").json()["items"])
    assert o.buyer.get(f"/api/v1/orders/{o.id}").json()["upi_payment"] is None

    done = o.seller.post(f"/api/v1/seller/orders/{o.id}/complete", json={"payment_received": True}).json()
    assert done["status"] == "completed" and [p["provider"] for p in done["payments"] if p["status"] == "paid"] == ["admin_upi"]

    # CampCart now holds ₹200 and owes the seller ₹190; settle it.
    bal = o.seller.get("/api/v1/seller/earnings").json()["summary"]["balance"]
    assert (bal["upi_earnings_paise"], bal["balance_paise"], bal["owed_to_seller_paise"]) == (19000, 19000, 19000)
    row = next(r for r in admin.get("/api/v1/admin/finance/balances").json()["items"] if r["seller_id"] == o.seller.id)
    assert row["balance_paise"] == 19000
    r = admin.post(f"/api/v1/admin/sellers/{o.seller.id}/settlements",
                   json={"direction": "to_seller", "amount_paise": 19000, "method": "upi", "reference": "998877665544"})
    assert r.json()["balance_paise"] == 0
    assert any("CampCart paid you ₹190" in n["title"] for n in o.seller.get("/api/v1/notifications").json()["items"])


def test_upi_payment_rules(upi_order, make_user, make_seller, make_product):
    o = upi_order
    accept(o)
    assert make_user().post(f"/api/v1/orders/{o.id}/upi-payment", json={"utr": utr()}).status_code == 404
    other = make_user()
    r = o.buyer.post(f"/api/v1/orders/{o.id}/upi-payment", json={"utr": utr(), "proof_path": f"{other.id}/x.jpg"})
    assert r.json()["error"]["code"] == "invalid_proof"
    ok = o.buyer.post(f"/api/v1/orders/{o.id}/upi-payment", json={"utr": utr(), "proof_path": f"{o.buyer.id}/proof.jpg"})
    assert ok.status_code == 200
    s, b = make_seller(), make_user()
    cash = b.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": make_product(s), "quantity": 1}])).json()["orders"][0]
    s.post(f"/api/v1/seller/orders/{cash['id']}/accept")
    assert b.post(f"/api/v1/orders/{cash['id']}/upi-payment", json={"utr": utr()}).json()["error"]["code"] == "not_upi_order"
    assert b.get(f"/api/v1/orders/{cash['id']}").json()["upi_payment"] is None


def test_upi_id_is_needed_to_order_by_upi(make_user, make_seller, make_product):
    s, b = make_seller(), make_user()
    r = b.post("/api/v1/orders/checkout", json=checkout_body(payment_method="admin_upi", items=[{"product_id": make_product(s), "quantity": 1}]))
    assert r.json()["error"]["code"] == "upi_not_configured"


# ---------------------------------------------------------------- refunds


def test_cancelling_a_paid_upi_order_creates_a_refund_for_the_admin(upi_order, admin):
    o = upi_order
    accept(o)
    o.buyer.post(f"/api/v1/orders/{o.id}/upi-payment", json={"utr": utr()})
    admin.post(f"/api/v1/admin/payments/{pending_payment_id(o)}/review", json={"action": "approve"})
    r = o.seller.post(f"/api/v1/seller/orders/{o.id}/cancel", json={"reason": "item got damaged"})
    assert r.status_code == 200 and r.json()["payment_status"] == "paid"
    assert sql("select status, amount_paise from refunds where order_id = %s", o.id) == [("pending", 20000)]
    assert any("Refund ₹200" in t for t in admin_titles(admin))
    assert sql("select stock from products where id = %s", o.product)[0][0] == 5

    assert admin.post(f"/api/v1/admin/orders/{o.id}/refund", json={"reference": "1"}).status_code == 422
    done = admin.post(f"/api/v1/admin/orders/{o.id}/refund", json={"reference": "556677889900"}).json()
    assert done["payment_status"] == "refunded"
    assert sql("select status, provider_refund_id from refunds where order_id = %s", o.id) == [("processed", "556677889900")]
    assert any("Refund sent" in n["title"] for n in o.buyer.get("/api/v1/notifications").json()["items"])
    assert admin.post(f"/api/v1/admin/orders/{o.id}/refund", json={"reference": "556677889900"}).json()["error"]["code"] == "no_pending_refund"
    # A cancelled UPI order adds nothing to the seller's balance.
    assert o.seller.get("/api/v1/seller/earnings").json()["summary"]["balance"]["balance_paise"] == 0


def test_cancel_with_unchecked_payment_flags_admin_and_late_approval_refunds(upi_order, admin):
    o = upi_order
    accept(o)
    o.buyer.post(f"/api/v1/orders/{o.id}/upi-payment", json={"utr": utr()})
    o.seller.post(f"/api/v1/seller/orders/{o.id}/cancel", json={"reason": "seller unavailable"})
    assert any("payment to check" in t for t in admin_titles(admin))
    admin.post(f"/api/v1/admin/payments/{pending_payment_id(o)}/review", json={"action": "approve"})
    assert sql("select status from refunds where order_id = %s", o.id) == [("pending",)]


# ---------------------------------------------------------------- admin sees everything


def test_admin_is_notified_of_every_order_step(upi_order, admin):
    o = upi_order
    accept(o)
    o.seller.post(f"/api/v1/seller/orders/{o.id}/ready")
    titles = admin_titles(admin)
    number = o.buyer.get(f"/api/v1/orders/{o.id}").json()["order_number"]
    for t in (f"New order {number}", f"Order {number}: Confirmed", f"Order {number}: Ready for collection"):
        assert t in titles
    metrics = admin.get("/api/v1/admin/dashboard").json()["metrics"]
    assert "upi_payments_to_check" in metrics and "refunds_to_send" in metrics


# ---------------------------------------------------------------- paying sellers by UPI


def test_seller_sets_and_clears_their_payout_upi_id(make_seller):
    s = make_seller()
    assert s.patch("/api/v1/seller/profile", json={"payout_upi_id": "not a upi"}).json()["error"]["code"] == "invalid_upi_id"
    assert s.patch("/api/v1/seller/profile", json={"payout_upi_id": "  priya.s@okhdfcbank "}).json()["payout_upi_id"] == "priya.s@okhdfcbank"
    assert s.get("/api/v1/seller/application").json()["payout_upi_id"] == "priya.s@okhdfcbank"
    assert s.patch("/api/v1/seller/profile", json={"payout_upi_id": ""}).json()["payout_upi_id"] is None


def test_payout_upi_id_is_not_on_public_store_pages(client, make_seller, make_product):
    s = make_seller()
    make_product(s)
    s.patch("/api/v1/seller/profile", json={"payout_upi_id": "secret.seller@oksbi"})
    r = client.get(f"/api/v1/catalog/sellers/{s.id}")
    assert r.status_code == 200 and "secret.seller@oksbi" not in r.text


def test_admin_gets_a_payout_qr_for_the_sellers_upi(admin, make_seller, make_user):
    s = make_seller()
    path = f"/api/v1/admin/sellers/{s.id}/payout-qr?amount_paise=19000"
    assert make_user().get(path).status_code == 403
    assert admin.get(path).json()["error"]["code"] == "no_payout_upi"
    s.patch("/api/v1/seller/profile", json={"payout_upi_id": "seller-2@oksbi"})
    d = admin.get(path).json()
    assert d["upi_id"] == "seller-2@oksbi" and d["amount_paise"] == 19000
    assert d["uri"].startswith("upi://pay?pa=seller-2@oksbi&") and "&am=190.00&" in d["uri"]
    assert d["qr"].startswith("data:image/png;base64,")
    assert admin.get(f"/api/v1/admin/sellers/{s.id}/payout-qr?amount_paise=0").status_code == 422
    row = next(r for r in admin.get("/api/v1/admin/finance/balances").json()["items"] if r["seller_id"] == s.id)
    assert row["payout_upi_id"] == "seller-2@oksbi"
    assert admin.get(f"/api/v1/admin/sellers/{s.id}").json()["payout_upi_id"] == "seller-2@oksbi"


def test_applying_with_a_payout_upi_id(make_user):
    from tests.test_seller_admin import APPLICATION
    u = make_user()
    docs = [{"doc_type": "college_id", "storage_path": f"{u.id}/id.jpg"}]
    app = {**APPLICATION, "store_name": f"Payout Shop {u.id[:6]}", "documents": docs}
    assert u.post("/api/v1/seller/apply", json={**app, "payout_upi_id": "bad"}).json()["error"]["code"] == "invalid_upi_id"
    assert u.post("/api/v1/seller/apply", json={**app, "payout_upi_id": "me@ybl"}).status_code == 201
    assert u.get("/api/v1/seller/application").json()["payout_upi_id"] == "me@ybl"


def test_balances_list_matches_single_seller_balance(admin, make_seller):
    from app.core.db import get_engine
    from app.services.payments import seller_balance
    make_seller()
    items = admin.get("/api/v1/admin/finance/balances").json()["items"]
    with get_engine().connect() as conn:
        for it in items:
            b = seller_balance(conn, it["seller_id"])
            assert {k: it[k] for k in b} == b


def test_two_admins_cannot_pay_the_same_balance_twice(admin, make_user, make_seller):
    from tests.conftest import sql
    s = make_seller()
    sql("insert into seller_settlements (seller_id, direction, amount_paise, method, recorded_by) values (%s, 'from_seller', 5000, 'cash', %s)", s.id, admin.id)
    bal = admin.get(f"/api/v1/admin/sellers/{s.id}").json()["balance"]["balance_paise"]
    assert bal == 5000
    body = {"direction": "to_seller", "amount_paise": 5000, "method": "upi", "expected_balance_paise": bal}
    first = admin.post(f"/api/v1/admin/sellers/{s.id}/settlements", json=body)
    other_admin = make_user(role="admin")
    second = other_admin.post(f"/api/v1/admin/sellers/{s.id}/settlements", json=body)
    assert first.status_code == 201 and first.json()["balance_paise"] == 0
    assert second.status_code == 409 and second.json()["error"]["code"] == "balance_changed"
