"""Seller onboarding, product moderation, admin management, complaints, reports and audit logs."""
from tests.conftest import checkout_body, sql

APPLICATION = {"store_name": "Ravi's Notes", "college_id_number": "SJCE2028IT", "pickup_location": "Library entrance",
               "accept_terms": True}


def test_seller_application_and_approval(make_user, admin):
    u = make_user()
    docs = [{"doc_type": "college_id", "storage_path": f"{u.id}/id-card.jpg"}]
    assert u.post("/api/v1/seller/apply", json={**APPLICATION, "accept_terms": False, "documents": docs}).status_code == 422
    assert u.post("/api/v1/seller/apply", json={**APPLICATION, "documents": []}).status_code == 422
    other = make_user()
    assert u.post("/api/v1/seller/apply", json={**APPLICATION, "documents": [{"doc_type": "college_id", "storage_path": f"{other.id}/x.jpg"}]}).status_code == 400

    assert u.post("/api/v1/seller/apply", json={**APPLICATION, "documents": docs}).status_code == 201
    assert u.post("/api/v1/seller/apply", json={**APPLICATION, "documents": docs}).status_code == 409
    assert u.get("/api/v1/seller/dashboard").status_code == 403  # not approved yet
    assert any(n["type"] == "seller_application" for n in admin.get("/api/v1/notifications").json()["items"])

    detail = admin.get(f"/api/v1/admin/sellers/{u.id}").json()
    assert detail["status"] == "pending" and detail["documents"][0]["storage_path"] == docs[0]["storage_path"]
    assert admin.post(f"/api/v1/admin/sellers/{u.id}/approve").status_code == 200
    assert "seller" in u.get("/api/v1/me").json()["roles"]
    assert u.get("/api/v1/seller/dashboard").status_code == 200
    assert admin.post(f"/api/v1/admin/sellers/{u.id}/approve").status_code == 409

    assert admin.post(f"/api/v1/admin/sellers/{u.id}/suspend", json={"reason": "Fake listings"}).status_code == 200
    assert u.get("/api/v1/seller/dashboard").status_code == 403
    assert "seller" not in u.get("/api/v1/me").json()["roles"]
    logs = [l["action"] for l in admin.get("/api/v1/admin/activity-logs", params={"entity_type": "seller"}).json()["items"]]
    assert {"seller_approved", "seller_suspended"} <= set(logs)


def test_rejected_seller_can_reapply(make_user, admin):
    u = make_user()
    docs = [{"doc_type": "college_id", "storage_path": f"{u.id}/id.jpg"}]
    u.post("/api/v1/seller/apply", json={**APPLICATION, "store_name": f"Shop {u.id[:6]}", "documents": docs})
    assert admin.post(f"/api/v1/admin/sellers/{u.id}/reject", json={"reason": "ID photo unreadable"}).status_code == 200
    app = u.get("/api/v1/seller/application").json()
    assert app["status"] == "rejected" and app["rejection_reason"] == "ID photo unreadable"
    assert u.post("/api/v1/seller/apply", json={**APPLICATION, "store_name": f"Shop {u.id[:6]}", "documents": docs}).status_code == 201


def test_product_moderation_workflow(client, make_seller, admin, category):
    s = make_seller()
    body = {"name": "Casio fx-991ES", "description": "Scientific calculator, barely used", "category_id": category,
            "price_paise": 90000, "stock": 1, "attributes": [{"name": "Condition", "value": "Like new"}]}
    assert s.post("/api/v1/seller/products", json={**body, "discount_price_paise": 95000}).status_code == 422
    p = s.post("/api/v1/seller/products", json=body).json()
    pid = p["id"]
    assert p["status"] == "draft"
    assert s.post(f"/api/v1/seller/products/{pid}/submit").status_code == 400  # needs a photo
    s.patch(f"/api/v1/seller/products/{pid}", json={"image_paths": [f"{s.id}/calc.jpg"]})
    assert s.post(f"/api/v1/seller/products/{pid}/submit").json()["status"] == "submitted"
    assert s.patch(f"/api/v1/seller/products/{pid}", json={"stock": 2}).status_code == 409  # locked while in review
    assert client.get(f"/api/v1/catalog/products/{pid}").status_code == 404

    assert admin.post(f"/api/v1/admin/products/{pid}/start-review").json()["status"] == "under_review"
    r = admin.post(f"/api/v1/admin/products/{pid}/reject", json={"reason": "Blurry photo", "required_corrections": "Retake in daylight"})
    assert r.json()["status"] == "rejected"
    mine = s.get(f"/api/v1/seller/products/{pid}").json()
    assert mine["rejection_reason"] == "Blurry photo" and mine["required_corrections"] == "Retake in daylight" and mine["reviewed_at"]
    assert client.get(f"/api/v1/catalog/products/{pid}").status_code == 404

    s.patch(f"/api/v1/seller/products/{pid}", json={"image_paths": [f"{s.id}/calc2.jpg"]})
    s.post(f"/api/v1/seller/products/{pid}/submit")
    assert admin.post(f"/api/v1/admin/products/{pid}/approve").json()["status"] == "approved"
    assert client.get(f"/api/v1/catalog/products/{pid}").status_code == 200
    history = [h["to_status"] for h in admin.get(f"/api/v1/admin/products/{pid}").json()["history"]]
    assert history[:4] == ["approved", "submitted", "draft", "rejected"]

    # Price/stock edits keep it live; content edits send it back for review.
    assert s.patch(f"/api/v1/seller/products/{pid}", json={"stock": 3, "price_paise": 85000}).json()["status"] == "approved"
    assert s.patch(f"/api/v1/seller/products/{pid}", json={"name": "Casio fx-991EX"}).json()["status"] == "draft"
    assert client.get(f"/api/v1/catalog/products/{pid}").status_code == 404


def test_seller_cannot_touch_other_sellers_products(make_seller, make_product):
    a, b = make_seller(), make_seller()
    pid = make_product(a)
    assert b.get(f"/api/v1/seller/products/{pid}").status_code == 404
    assert b.patch(f"/api/v1/seller/products/{pid}", json={"stock": 0}).status_code == 404
    assert b.post(f"/api/v1/seller/products/{pid}/deactivate").status_code == 404
    assert b.delete(f"/api/v1/seller/products/{pid}").status_code == 404
    assert sql("select stock from products where id = %s", pid)[0][0] == 5


def test_seller_cannot_approve_own_product(make_seller, category):
    s = make_seller()
    pid = s.post("/api/v1/seller/products", json={"name": "Lab coat", "description": "Size M white lab coat",
                                                  "category_id": category, "price_paise": 30000, "stock": 1}).json()["id"]
    assert s.post(f"/api/v1/admin/products/{pid}/approve").status_code == 403
    assert s.patch(f"/api/v1/seller/products/{pid}", json={"status": "approved"}).status_code == 422


def test_deactivate_and_reactivate(client, make_seller, make_product):
    s = make_seller()
    pid = make_product(s)
    assert s.post(f"/api/v1/seller/products/{pid}/deactivate").json()["status"] == "inactive"
    assert client.get(f"/api/v1/catalog/products/{pid}").status_code == 404
    assert s.post(f"/api/v1/seller/products/{pid}/activate").json()["status"] == "approved"


def test_admin_user_management(make_user, admin):
    u = make_user(name="Spammy Sam")
    found = admin.get("/api/v1/admin/users", params={"q": "Spammy"}).json()["items"]
    assert [x["id"] for x in found] == [u.id]
    assert admin.post(f"/api/v1/admin/users/{u.id}/suspend", json={"reason": "Spam"}).status_code == 200
    assert u.get("/api/v1/me").status_code == 403
    assert admin.post(f"/api/v1/admin/users/{admin.id}/suspend", json={"reason": "oops"}).status_code == 400
    other_admin = make_user(role="admin")
    assert admin.post(f"/api/v1/admin/users/{other_admin.id}/suspend", json={"reason": "coup"}).status_code == 403
    assert admin.post(f"/api/v1/admin/users/{u.id}/reactivate").status_code == 200
    assert u.get("/api/v1/me").status_code == 200
    history = admin.get(f"/api/v1/admin/users/{u.id}").json()["account_history"]
    assert [h["action"] for h in history] == ["user_reactivated", "user_suspended"]


def test_categories(admin, make_user, client):
    name = f"Lab Equipment {admin.id[:4]}"
    r = admin.post("/api/v1/admin/categories", json={"name": name})
    assert r.status_code == 201 and r.json()["slug"].startswith("lab-equipment")
    assert admin.post("/api/v1/admin/categories", json={"name": name.upper()}).status_code == 409
    assert admin.post("/api/v1/admin/categories", json={"name": "x"}).status_code == 422
    cid = r.json()["id"]
    assert cid in [c["id"] for c in client.get("/api/v1/catalog/categories").json()]
    admin.patch(f"/api/v1/admin/categories/{cid}", json={"is_active": False})
    assert cid not in [c["id"] for c in client.get("/api/v1/catalog/categories").json()]
    assert make_user().post("/api/v1/admin/categories", json={"name": "Hack"}).status_code == 403


def test_dashboard_metrics_come_from_data(admin, make_user, make_seller, make_product):
    before = admin.get("/api/v1/admin/dashboard").json()["metrics"]
    s, b = make_seller(), make_user()
    pid = make_product(s)
    oid = b.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": pid, "quantity": 1}])).json()["orders"][0]["id"]
    for step in ("accept", "ready"):
        s.post(f"/api/v1/seller/orders/{oid}/{step}")
    s.post(f"/api/v1/seller/orders/{oid}/complete", json={"payment_received": True})
    after = admin.get("/api/v1/admin/dashboard").json()
    m = after["metrics"]
    assert m["total_users"] == before["total_users"] + 2
    assert m["completed_orders"] == before["completed_orders"] + 1
    assert m["total_transaction_value_paise"] == before["total_transaction_value_paise"] + 10000
    assert m["platform_commission_paise"] == before["platform_commission_paise"] + 500
    assert m["successful_payments"] == before["successful_payments"] + 1
    assert len(after["daily"]) == 30 and after["daily"][-1]["revenue_paise"] >= 10000


def test_admin_cancels_order_and_it_is_logged(admin, make_user, make_seller, make_product):
    s, b = make_seller(), make_user()
    pid = make_product(s)
    oid = b.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": pid, "quantity": 1}])).json()["orders"][0]["id"]
    r = admin.post(f"/api/v1/admin/orders/{oid}/cancel", json={"reason": "Fraud suspected"})
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert sql("select count(*) from admin_activity_logs where action = 'order_cancelled' and entity_id = %s", oid)[0][0] == 1


def test_complaint_flow_hides_internal_notes(admin, make_user, make_seller, make_product):
    s, b = make_seller(), make_user()
    pid = make_product(s)
    oid = b.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": pid, "quantity": 1}])).json()["orders"][0]["id"]
    stranger = make_user()
    assert stranger.post("/api/v1/complaints", json={"type": "order_issue", "order_id": oid, "subject": "Bad",
                                                     "description": "Not my order but complaining"}).status_code == 404
    c = b.post("/api/v1/complaints", json={"type": "order_issue", "order_id": oid, "subject": "Seller not responding",
                                          "description": "Waited two days at the pickup point"}).json()
    assert b.post("/api/v1/complaints", json={"type": "order_issue", "order_id": oid, "subject": "Again",
                                             "description": "Duplicate complaint text here"}).status_code == 409
    cid = c["id"]
    assert cid in [x["id"] for x in s.get("/api/v1/seller/complaints").json()]
    s.post(f"/api/v1/seller/complaints/{cid}/reply", json={"message": "Sorry, I was ill. Available tomorrow."})

    admin.patch(f"/api/v1/admin/complaints/{cid}", json={"assign_to_me": True, "status": "investigating",
                                                          "note": "Seller has 2 prior complaints", "note_is_internal": True})
    assert admin.patch(f"/api/v1/admin/complaints/{cid}", json={"status": "resolved"}).status_code == 422
    admin.patch(f"/api/v1/admin/complaints/{cid}", json={"status": "resolved", "resolution": "Seller handed over the item"})

    mine = b.get(f"/api/v1/complaints/{cid}").json()
    texts = " ".join(m["note"] for m in mine["messages"])
    assert "prior complaints" not in texts  # internal note stays internal
    assert "Seller handed over" in texts and "[Seller]" in texts and mine["status"] == "resolved"
    assert b.post(f"/api/v1/complaints/{cid}/messages", json={"message": "thanks"}).status_code == 409
    full = admin.get(f"/api/v1/admin/complaints/{cid}").json()
    assert any(n["is_internal"] for n in full["notes"]) and full["assigned_admin_name"] == "Admin Person"


def test_report_product(make_user, make_seller, make_product, admin):
    s, b = make_seller(), make_user()
    pid = make_product(s)
    r = b.post("/api/v1/complaints", json={"type": "product_report", "product_id": pid, "subject": "Counterfeit",
                                          "description": "This looks like a fake branded item"})
    assert r.status_code == 201
    reported = admin.get("/api/v1/admin/products", params={"reported": True}).json()["items"]
    assert pid in [p["id"] for p in reported]


def test_reports_json_and_csv(admin, make_user):
    r = admin.get("/api/v1/admin/reports/sales", params={"period": "week"})
    assert r.status_code == 200 and r.json()["report"] == "sales"
    r = admin.get("/api/v1/admin/reports/orders", params={"format": "csv"})
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert admin.get("/api/v1/admin/reports/sales", params={"date_from": "2026-12-10", "date_to": "2026-01-01"}).status_code == 400
    assert admin.get("/api/v1/admin/reports/secrets").status_code == 422
    assert make_user().get("/api/v1/admin/reports/orders", params={"format": "csv"}).status_code == 403


def test_csv_export_neutralises_formulas(admin, make_seller, make_product, make_user):
    s, b = make_seller(), make_user(name="=HYPERLINK(\"http://evil\")")
    pid = make_product(s)
    b.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": pid, "quantity": 1}]))
    csv_text = admin.get("/api/v1/admin/reports/orders", params={"format": "csv"}).text
    assert "'=HYPERLINK" in csv_text and ",=HYPERLINK" not in csv_text
