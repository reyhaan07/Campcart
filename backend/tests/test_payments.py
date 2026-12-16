"""Online payments (Razorpay) with the gateway's HTTP API replaced by a mock transport."""
import hashlib
import hmac
import json
import uuid
from types import SimpleNamespace
from urllib.parse import parse_qs, urlencode, urlparse

import httpx
import pytest

from app.core.config import get_settings
from app.services import payments as pay_svc
from tests.conftest import checkout_body, sql

KEY_ID, KEY_SECRET, WEBHOOK_SECRET = "rzp_test_CampCart123", "test-key-secret", "test-webhook-secret"


@pytest.fixture
def rzp(monkeypatch):
    s = get_settings()
    for k, v in dict(payment_provider="razorpay", razorpay_key_id=KEY_ID, razorpay_key_secret=KEY_SECRET,
                     razorpay_webhook_secret=WEBHOOK_SECRET, public_api_url="https://api.test").items():
        monkeypatch.setattr(s, k, v)
    st = SimpleNamespace(calls=[], refund_status="processed", down=False, refuse_refund=False)

    def handler(req: httpx.Request) -> httpx.Response:
        body = json.loads(req.content or b"{}")
        st.calls.append((req.method, req.url.path, body, req.headers.get("authorization")))
        if st.down:
            raise httpx.ConnectError("down")
        if req.url.path == "/v1/orders":
            return httpx.Response(200, json={"id": f"order_{uuid.uuid4().hex[:14]}", "amount": body["amount"], "status": "created"})
        if req.url.path.endswith("/refund"):
            if st.refuse_refund:
                return httpx.Response(400, json={"error": {"description": "The amount is invalid"}})
            return httpx.Response(200, json={"id": f"rfnd_{uuid.uuid4().hex[:12]}", "status": st.refund_status})
        return httpx.Response(404, json={"error": {"description": "not found"}})

    monkeypatch.setattr(pay_svc, "_transport", httpx.MockTransport(handler))
    return st


def sign(order_id: str, payment_id: str, secret: str = KEY_SECRET) -> str:
    return hmac.new(secret.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()


def webhook(client, event: dict, secret: str = WEBHOOK_SECRET):
    raw = json.dumps(event).encode()
    sig = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    return client.post("/api/v1/payments/razorpay/webhook", content=raw,
                       headers={"x-razorpay-signature": sig, "content-type": "application/json"})


def paid_event(po: str, pid: str, amount: int, kind: str = "payment.captured") -> dict:
    return {"event": kind, "payload": {"payment": {"entity": {"id": pid, "order_id": po, "amount": amount, "status": "captured"}}}}


@pytest.fixture
def online_order(rzp, make_user, make_seller, make_product):
    s, b = make_seller(), make_user()
    pid = make_product(s, price=10000, stock=5)
    r = b.post("/api/v1/orders/checkout", json=checkout_body(payment_method="online", items=[{"product_id": pid, "quantity": 2}]))
    assert r.status_code == 201, r.text
    o = r.json()["orders"][0]
    assert o["payment_method"] == "online" and o["payment_status"] == "pending"
    return SimpleNamespace(seller=s, buyer=b, product=pid, id=o["id"])


def start(o) -> dict:
    r = o.buyer.post(f"/api/v1/orders/{o.id}/pay", json={"return_url": "campcart://payment/result"})
    assert r.status_code == 200, r.text
    return r.json()


def callback(client, po: str, pid: str, sig: str | None = None, ret: str = "campcart://payment/result"):
    form = {"razorpay_order_id": po, "razorpay_payment_id": pid, "razorpay_signature": sig or sign(po, pid)}
    return client.post(f"/api/v1/payments/razorpay/callback?{urlencode({'return': ret})}", content=urlencode(form),
                       headers={"content-type": "application/x-www-form-urlencoded"}, follow_redirects=False)


def redirect_params(r) -> tuple[str, dict]:
    assert r.status_code == 303
    loc = r.headers["location"]
    return loc.split("?")[0], {k: v[0] for k, v in parse_qs(urlparse(loc).query).items()}


# ---------------------------------------------------------------- config


def test_config_reports_whether_online_payment_is_available(client, monkeypatch):
    assert client.get("/api/v1/payments/config").json() == {"online_enabled": False, "provider": None, "test_mode": False}
    s = get_settings()
    monkeypatch.setattr(s, "payment_provider", "razorpay")
    monkeypatch.setattr(s, "razorpay_key_id", KEY_ID)
    assert client.get("/api/v1/payments/config").json()["online_enabled"] is False  # no secret yet
    monkeypatch.setattr(s, "razorpay_key_secret", KEY_SECRET)
    assert client.get("/api/v1/payments/config").json() == {"online_enabled": True, "provider": "razorpay", "test_mode": True}


# ---------------------------------------------------------------- starting a payment


def test_pay_creates_gateway_order_with_db_amount_once(online_order, rzp):
    a = start(online_order)
    assert a["amount_paise"] == 20000 and a["key_id"] == KEY_ID
    assert a["checkout_url"].startswith(f"https://api.test/api/v1/payments/razorpay/checkout/{a['provider_order_id']}?return=")
    method, path, body, auth = rzp.calls[0]
    assert (method, path, body["amount"], body["currency"]) == ("POST", "/v1/orders", 20000, "INR")
    assert auth.startswith("Basic ")  # key id + secret, server side only
    again = start(online_order)  # retry / reopen: same gateway order, no second call
    assert again["provider_order_id"] == a["provider_order_id"] and len(rzp.calls) == 1


def test_pay_rules(online_order, rzp, make_user, make_seller, make_product):
    stranger = make_user()
    assert stranger.post(f"/api/v1/orders/{online_order.id}/pay").status_code == 404
    s, b = make_seller(), make_user()
    cod = b.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": make_product(s), "quantity": 1}])).json()["orders"][0]
    assert b.post(f"/api/v1/orders/{cod['id']}/pay").json()["error"]["code"] == "not_online_payment"


def test_gateway_outage_is_reported_and_nothing_is_recorded(online_order, rzp):
    rzp.down = True
    r = online_order.buyer.post(f"/api/v1/orders/{online_order.id}/pay")
    assert r.status_code == 502 and r.json()["error"]["code"] == "payment_gateway_unavailable"
    assert sql("select count(*) from payments where order_id = %s", online_order.id)[0][0] == 0


def test_seller_cannot_accept_before_payment(online_order):
    r = online_order.seller.post(f"/api/v1/seller/orders/{online_order.id}/accept")
    assert r.status_code == 409 and r.json()["error"]["code"] == "payment_pending"


# ---------------------------------------------------------------- hosted checkout page


def test_checkout_page_renders_razorpay_with_server_values(online_order, client):
    a = start(online_order)
    page = client.get(f"/api/v1/payments/razorpay/checkout/{a['provider_order_id']}?return=campcart%3A%2F%2Fpayment%2Fresult")
    assert page.status_code == 200 and "text/html" in page.headers["content-type"]
    t = page.text
    assert "checkout.razorpay.com/v1/checkout.js" in t and KEY_ID in t and a["provider_order_id"] in t
    assert '"amount": 20000' in t and "₹200" in t and "Test mode" in t
    assert KEY_SECRET not in t and WEBHOOK_SECRET not in t
    assert "https://api.test/api/v1/payments/razorpay/callback?return=campcart" in t
    assert "not valid" in client.get("/api/v1/payments/razorpay/checkout/order_doesnotexist").text


def test_checkout_page_escapes_buyer_supplied_text(rzp, make_user, make_seller, make_product, client):
    s, b = make_seller(), make_user()
    o = b.post("/api/v1/orders/checkout", json=checkout_body(payment_method="online", contact_name="</script><script>alert(1)</script>",
                                                            items=[{"product_id": make_product(s), "quantity": 1}])).json()["orders"][0]
    po = b.post(f"/api/v1/orders/{o['id']}/pay").json()["provider_order_id"]
    t = client.get(f"/api/v1/payments/razorpay/checkout/{po}").text
    assert "</script><script>alert(1)" not in t and "\\u003c/script\\u003e" in t


# ---------------------------------------------------------------- completing a payment


def test_successful_callback_marks_paid_and_returns_to_app(online_order, client):
    a = start(online_order)
    base, q = redirect_params(callback(client, a["provider_order_id"], "pay_ok1"))
    assert base == "campcart://payment/result" and q == {"status": "paid", "order": online_order.id}
    o = online_order.buyer.get(f"/api/v1/orders/{online_order.id}").json()
    assert o["payment_status"] == "paid"
    assert [(p["provider"], p["status"]) for p in o["payments"]] == [("razorpay", "paid")]
    seller_titles = [n["title"] for n in online_order.seller.get("/api/v1/notifications").json()["items"]]
    assert any("is paid" in t for t in seller_titles)

    # Now the normal lifecycle works, and completing doesn't record a second (cash) payment.
    s = online_order.seller
    assert s.post(f"/api/v1/seller/orders/{online_order.id}/accept").status_code == 200
    s.post(f"/api/v1/seller/orders/{online_order.id}/ready")
    done = s.post(f"/api/v1/seller/orders/{online_order.id}/complete", json={"payment_received": True}).json()
    assert done["status"] == "completed" and [p["provider"] for p in done["payments"]] == ["razorpay"]


def test_forged_signature_is_rejected(online_order, client):
    a = start(online_order)
    _, q = redirect_params(callback(client, a["provider_order_id"], "pay_forged", sig=sign(a["provider_order_id"], "pay_forged", "wrong")))
    assert q["status"] == "failed"
    assert online_order.buyer.get(f"/api/v1/orders/{online_order.id}").json()["payment_status"] == "pending"


def test_failed_payment_callback_records_reason(online_order, client):
    a = start(online_order)
    form = {"error[code]": "BAD_REQUEST_ERROR", "error[description]": "Payment was declined by the bank",
            "error[metadata]": json.dumps({"order_id": a["provider_order_id"], "payment_id": "pay_declined"})}
    r = client.post("/api/v1/payments/razorpay/callback", content=urlencode(form),
                    headers={"content-type": "application/x-www-form-urlencoded"}, follow_redirects=False)
    _, q = redirect_params(r)
    assert q["status"] == "failed" and q["order"] == online_order.id and "declined" in q["reason"]
    assert sql("select status::text, failure_reason from payments where provider_order_id = %s", a["provider_order_id"])[0] == \
        ("pending", "Payment was declined by the bank")  # still payable: the buyer can retry


def test_return_url_cannot_point_to_a_website(online_order, client):
    a = start(online_order)
    base, _ = redirect_params(callback(client, a["provider_order_id"], "pay_r1", ret="https://evil.example/steal"))
    assert base == "campcart://payment/result"


# ---------------------------------------------------------------- webhooks


def test_webhook_signature_is_required(online_order, client):
    a = start(online_order)
    assert webhook(client, paid_event(a["provider_order_id"], "pay_w0", 20000), secret="nope").status_code == 400
    assert online_order.buyer.get(f"/api/v1/orders/{online_order.id}").json()["payment_status"] == "pending"


def test_webhook_and_callback_together_record_one_payment(online_order, client):
    a = start(online_order)
    po = a["provider_order_id"]
    assert webhook(client, paid_event(po, "pay_w1", 20000)).status_code == 200
    assert webhook(client, paid_event(po, "pay_w1", 20000, kind="order.paid")).status_code == 200  # duplicate
    redirect_params(callback(client, po, "pay_w1"))
    assert sql("select count(*), min(status::text) from payments where order_id = %s", online_order.id)[0] == (1, "paid")
    buyer_titles = [n["title"] for n in online_order.buyer.get("/api/v1/notifications").json()["items"]]
    assert sum("Payment received" in t for t in buyer_titles) == 1


def test_webhook_amount_mismatch_is_not_accepted(online_order, client, admin):
    a = start(online_order)
    webhook(client, paid_event(a["provider_order_id"], "pay_w2", 100))
    assert online_order.buyer.get(f"/api/v1/orders/{online_order.id}").json()["payment_status"] == "pending"
    assert any("mismatch" in n["title"] for n in admin.get("/api/v1/notifications").json()["items"])


# ---------------------------------------------------------------- refunds


def _pay(o, client) -> str:
    a = start(o)
    redirect_params(callback(client, a["provider_order_id"], f"pay_{uuid.uuid4().hex[:8]}"))
    return a["provider_order_id"]


def test_cancelling_a_paid_order_refunds_in_full(online_order, client, rzp):
    _pay(online_order, client)
    r = online_order.buyer.post(f"/api/v1/orders/{online_order.id}/cancel", json={"reason": "bought it elsewhere"})
    assert r.status_code == 200 and r.json()["payment_status"] == "refunded"
    method, path, body, _ = rzp.calls[-1]
    assert path.endswith("/refund") and body["amount"] == 20000
    assert sql("select status, amount_paise from refunds where order_id = %s", online_order.id)[0] == ("processed", 20000)
    assert sql("select stock from products where id = %s", online_order.product)[0][0] == 5  # stock released


def test_refund_failure_never_blocks_cancel_and_admin_can_retry(online_order, client, rzp, admin):
    _pay(online_order, client)
    rzp.refuse_refund = True
    r = online_order.seller.post(f"/api/v1/seller/orders/{online_order.id}/reject", json={"reason": "out of stock really"})
    assert r.status_code == 200 and r.json()["status"] == "cancelled" and r.json()["payment_status"] == "paid"
    assert sql("select status from refunds where order_id = %s", online_order.id) == [("failed",)]
    assert any("Refund failed" in n["title"] for n in admin.get("/api/v1/notifications").json()["items"])

    rzp.refuse_refund, rzp.refund_status = False, "pending"
    done = admin.post(f"/api/v1/admin/orders/{online_order.id}/refund").json()
    assert done["refund_result"]["status"] == "pending" and done["payment_status"] == "refunded"
    rid = sql("select provider_refund_id from refunds where order_id = %s and status = 'pending'", online_order.id)[0][0]
    webhook(client, {"event": "refund.processed", "payload": {"refund": {"entity": {"id": rid}}}})
    assert sql("select status from refunds where provider_refund_id = %s", rid)[0][0] == "processed"
    assert admin.post(f"/api/v1/admin/orders/{online_order.id}/refund").json()["error"]["code"] == "nothing_to_refund"


# ---------------------------------------------------------------- abandoned payments


def test_unpaid_orders_expire_and_release_stock(online_order):
    start(online_order)
    assert sql("select stock from products where id = %s", online_order.product)[0][0] == 3
    sql("update orders set created_at = now() - interval '31 minutes' where id = %s", online_order.id)
    online_order.seller.get("/api/v1/seller/orders")  # any hot path runs the expiry
    o = online_order.buyer.get(f"/api/v1/orders/{online_order.id}").json()
    assert (o["status"], o["payment_status"]) == ("cancelled", "failed")
    assert sql("select stock from products where id = %s", online_order.product)[0][0] == 5
    assert online_order.buyer.post(f"/api/v1/orders/{online_order.id}/pay").json()["error"]["code"] == "cannot_pay"


def test_payment_arriving_after_expiry_is_refunded(online_order, client, rzp):
    a = start(online_order)
    sql("update orders set created_at = now() - interval '31 minutes' where id = %s", online_order.id)
    online_order.seller.get("/api/v1/seller/orders")
    webhook(client, paid_event(a["provider_order_id"], "pay_late", 20000))
    o = online_order.buyer.get(f"/api/v1/orders/{online_order.id}").json()
    assert (o["status"], o["payment_status"]) == ("cancelled", "refunded")
    assert rzp.calls[-1][1] == "/v1/payments/pay_late/refund"
