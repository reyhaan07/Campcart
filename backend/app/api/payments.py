"""Online payment endpoints (Razorpay).

Flow:
  1. App: POST /orders/{id}/pay  -> backend creates the Razorpay order (amount from the DB) and returns
     checkout_url, a page on this API.
  2. App opens checkout_url in a secure in-app browser. The page runs Razorpay Checkout; card/UPI details
     go straight to Razorpay.
  3. Razorpay POSTs the result to /payments/razorpay/callback. We verify the signature, mark the order
     paid and redirect to the app (campcart://payment/result?...).
  4. Razorpay also sends webhooks; they are verified and applied idempotently, so a payment is recorded
     even if the buyer closes the browser before step 3.
"""
import html
import json
import logging
from urllib.parse import parse_qs, urlencode

from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from sqlalchemy.engine import Connection

from app.core.config import get_settings
from app.core.db import get_db, row
from app.core.errors import bad_request
from app.services import payments as pay_svc

log = logging.getLogger("campcart.payments")
router = APIRouter(prefix="/payments", tags=["payments"])

DEFAULT_RETURN = "campcart://payment/result"
_ALLOWED_RETURN_PREFIXES = ("campcart://", "exp://", "exps://")


def safe_return_url(value: str | None) -> str:
    """Only ever redirect back into the app, never to an arbitrary website."""
    if value and value.startswith(_ALLOWED_RETURN_PREFIXES) and len(value) <= 300 and not any(c in value for c in "\r\n<>\"'"):
        return value
    return DEFAULT_RETURN


def _with_params(url: str, **params: str) -> str:
    return f"{url}{'&' if '?' in url else '?'}{urlencode(params)}"


def api_base(request: Request) -> str:
    return (get_settings().public_api_url or str(request.base_url)).rstrip("/")


@router.get("/config")
def payment_config():
    """Public: tells the app whether to offer online payment."""
    enabled = pay_svc.online_payments_enabled()
    return {"online_enabled": enabled, "provider": "razorpay" if enabled else None,
            "test_mode": enabled and get_settings().razorpay_key_id.startswith("rzp_test_")}


_PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pay {title} · CampCart</title>
<style>
 body{{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#F8FAFC;color:#0F172A;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}}
 .card{{background:#fff;border-radius:16px;padding:28px;max-width:360px;width:calc(100% - 48px);box-shadow:0 10px 30px rgba(15,23,42,.08);text-align:center}}
 h1{{font-size:20px;margin:0 0 4px}} .muted{{color:#64748B;font-size:14px}} .amt{{font-size:32px;font-weight:800;margin:16px 0}}
 button,a.btn{{display:block;width:100%;box-sizing:border-box;border:0;border-radius:12px;padding:14px;font-size:16px;font-weight:700;margin-top:12px;text-decoration:none;cursor:pointer}}
 button{{background:#0F766E;color:#fff}} a.btn{{background:#F1F5F9;color:#0F172A}}
 .test{{background:#FEF3C7;color:#92400E;border-radius:8px;padding:8px;font-size:13px;margin-top:12px}}
</style></head>
<body><div class="card">
 <h1>CampCart</h1><div class="muted">Order {title}</div>
 <div class="amt">{amount}</div>
 {body}
</div>
{script}
</body></html>"""


def _page(title: str, amount: str, body: str, script: str = "") -> HTMLResponse:
    return HTMLResponse(_PAGE.format(title=html.escape(title), amount=html.escape(amount), body=body, script=script),
                        headers={"Cache-Control": "no-store"})


def _rupees(paise: int) -> str:
    return f"₹{paise / 100:,.2f}".replace(".00", "")


@router.get("/razorpay/checkout/{provider_order_id}", response_class=HTMLResponse)
def checkout_page(provider_order_id: str, request: Request, conn: Connection = Depends(get_db)):
    ret = safe_return_url(request.query_params.get("return"))
    p = row(conn, """select pm.status::text as pay_status, pm.amount_paise, o.id::text as order_id, o.order_number,
                            o.status::text as order_status, o.contact_name, o.contact_phone, pr.email
                     from payments pm join orders o on o.id = pm.order_id join profiles pr on pr.id = o.buyer_id
                     where pm.provider = 'razorpay' and pm.provider_order_id = :po
                     order by pm.created_at desc limit 1""", po=provider_order_id)
    if not p:
        return _page("not found", "", '<p class="muted">This payment link is not valid. Go back to the app and tap Pay again.</p>'
                     f'<a class="btn" href="{html.escape(_with_params(ret, status="failed"))}">Back to CampCart</a>')
    back = html.escape(_with_params(ret, status="cancelled", order=p["order_id"]))
    if p["pay_status"] == "paid" or p["order_status"] == "cancelled":
        msg = "This order is already paid." if p["pay_status"] == "paid" else "This order was cancelled."
        done = html.escape(_with_params(ret, status="paid" if p["pay_status"] == "paid" else "cancelled", order=p["order_id"]))
        return _page(p["order_number"], _rupees(p["amount_paise"]), f'<p class="muted">{msg}</p><a class="btn" href="{done}">Back to CampCart</a>')

    s = get_settings()
    options = {
        "key": s.razorpay_key_id, "order_id": provider_order_id, "amount": p["amount_paise"], "currency": "INR",
        "name": "CampCart", "description": f"Order {p['order_number']}",
        "prefill": {"name": p["contact_name"], "contact": p["contact_phone"], "email": p["email"] or ""},
        "notes": {"campcart_order_id": p["order_id"]}, "theme": {"color": "#0F766E"},
        "callback_url": _with_params(f"{api_base(request)}/api/v1/payments/razorpay/callback", **{"return": ret}),
        "redirect": True,
    }
    # JSON inside <script>: escape characters that could close the tag.
    opts = json.dumps(options).replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    test = '<div class="test">Test mode: no real money is charged. Use a Razorpay test card or UPI ID success@razorpay.</div>' \
        if s.razorpay_key_id.startswith("rzp_test_") else ""
    body = (f'<button id="pay">Pay {html.escape(_rupees(p["amount_paise"]))}</button>'
            f'<a class="btn" href="{back}">Cancel and go back</a>{test}'
            '<p class="muted" style="margin-top:16px">Payments are processed securely by Razorpay.</p>')
    script = ('<script src="https://checkout.razorpay.com/v1/checkout.js"></script>'
              f"<script>var o={opts};o.modal={{ondismiss:function(){{}}}};"
              "var rzp=new Razorpay(o);document.getElementById('pay').onclick=function(){rzp.open()};rzp.open();</script>")
    return _page(p["order_number"], _rupees(p["amount_paise"]), body, script)


@router.post("/razorpay/callback")
async def checkout_callback(request: Request, conn: Connection = Depends(get_db)):
    """Razorpay Checkout posts the payment result here (form-encoded), then we send the buyer back to the app."""
    ret = safe_return_url(request.query_params.get("return"))
    form = {k: v[0] for k, v in parse_qs((await request.body()).decode("utf-8", "replace")).items()}
    po, pid, sig = form.get("razorpay_order_id"), form.get("razorpay_payment_id"), form.get("razorpay_signature")

    if po and pid and sig:
        provider = pay_svc.get_provider()
        if not provider.verify_payment_signature(po, pid, sig):
            log.warning("bad razorpay signature for %s", po)
            return RedirectResponse(_with_params(ret, status="failed", reason="verification_failed"), status_code=303)
        pay = pay_svc.mark_paid(conn, po, pid, None, "checkout_callback")
        order_id = str(pay["order_id"]) if pay else ""
        return RedirectResponse(_with_params(ret, status="paid" if pay else "failed", order=order_id), status_code=303)

    # Failure: error[...] fields, with the order id inside error[metadata] (a JSON string).
    meta = {}
    try:
        meta = json.loads(form.get("error[metadata]", "{}"))
    except ValueError:
        pass
    po = meta.get("order_id")
    reason = form.get("error[description]") or "Payment failed"
    order_id = ""
    if po:
        pay_svc.mark_failed(conn, po, reason, {"source": "checkout_callback", "code": form.get("error[code]")})
        r = row(conn, "select order_id::text from payments where provider = 'razorpay' and provider_order_id = :po limit 1", po=po)
        order_id = r["order_id"] if r else ""
    return RedirectResponse(_with_params(ret, status="failed", order=order_id, reason=reason[:120]), status_code=303)


@router.post("/razorpay/webhook")
async def webhook(request: Request, conn: Connection = Depends(get_db)):
    raw = await request.body()
    provider = pay_svc.get_provider()
    if not provider.verify_webhook_signature(raw, request.headers.get("x-razorpay-signature", "")):
        raise bad_request("invalid_signature", "Webhook signature does not match")
    event = json.loads(raw)
    kind = event.get("event", "")
    payload = event.get("payload", {})
    payment = (payload.get("payment") or {}).get("entity") or {}
    refund = (payload.get("refund") or {}).get("entity") or {}

    if kind in ("payment.captured", "order.paid") and payment.get("order_id"):
        pay_svc.mark_paid(conn, payment["order_id"], payment["id"], payment.get("amount"), f"webhook:{kind}",
                          {"event_id": request.headers.get("x-razorpay-event-id")})
    elif kind == "payment.failed" and payment.get("order_id"):
        pay_svc.mark_failed(conn, payment["order_id"], payment.get("error_description") or "Payment failed", {"source": kind})
    elif kind == "refund.processed" and refund.get("id"):
        pay_svc.update_refund(conn, refund["id"], "processed")
    elif kind == "refund.failed" and refund.get("id"):
        pay_svc.update_refund(conn, refund["id"], "failed")
    return {"ok": True}
