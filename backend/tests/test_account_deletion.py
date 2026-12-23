"""Deleting an account at the person's request (Privacy Policy, "Delete your account" page)."""
from tests.conftest import checkout_body, sql


def _completed_order(buyer, seller, product):
    body = checkout_body(payment_method="pay_on_collection", items=[{"product_id": product, "quantity": 1}],
                         buyer_note="Please call before coming")
    r = buyer.post("/api/v1/orders/checkout", json=body)
    assert r.status_code == 201, r.text
    order_id = r.json()["orders"][0]["id"]
    sql("update orders set status = 'completed' where id = %s", order_id)
    return order_id


def test_deleting_a_buyer_removes_their_personal_data_and_sign_in(admin, make_user, make_seller, make_product):
    seller = make_seller()
    product = make_product(seller)
    buyer = make_user(name="Priya Buyer")
    # The seller's cash commission would block deleting the seller, not the buyer.
    order_id = _completed_order(buyer, seller, product)
    sql("update profiles set avatar_path = %s where id = %s", f"{buyer.id}/me.jpg", buyer.id)
    sql("insert into wishlist_items (user_id, product_id) values (%s, %s)", buyer.id, product)
    sql("insert into cart_items (user_id, product_id, quantity) values (%s, %s, 1)", buyer.id, product)
    sql("insert into push_tokens (token, user_id, platform) values (%s, %s, 'android')", f"tok-{buyer.id}", buyer.id)
    sql("insert into auth.identities (user_id, provider, identity_data) values (%s, 'google', '{\"email\": \"x\"}')", buyer.id)
    sql("insert into auth.sessions (user_id) values (%s)", buyer.id)
    assert buyer.get("/api/v1/me").status_code == 200

    assert admin.get(f"/api/v1/admin/users/{buyer.id}/deletion-check").json() == {"blockers": []}
    r = admin.post(f"/api/v1/admin/users/{buyer.id}/delete-account")
    assert r.status_code == 200, r.text
    assert r.json() == {"deleted": True, "files": {"avatars": [f"{buyer.id}/me.jpg"]}}

    p = sql("select full_name, email, phone, avatar_path, status::text, deleted_at is not null from profiles where id = %s", buyer.id)[0]
    assert p == ("Deleted user", None, None, None, "suspended", True)
    o = sql("select contact_name, contact_phone, buyer_note, status::text from orders where id = %s", order_id)[0]
    assert o == ("Deleted user", "removed", None, "completed")          # the order record stays, without contact details
    for table in ("cart_items", "wishlist_items", "notifications", "push_tokens"):
        assert sql(f"select count(*) from {table} where user_id = %s", buyer.id)[0][0] == 0, table
    u = sql("select email, raw_user_meta_data, banned_until = 'infinity', deleted_at is not null from auth.users where id = %s", buyer.id)[0]
    assert u == (f"deleted+{buyer.id}@campcart.invalid", {}, True, True)
    assert sql("select count(*) from auth.identities where user_id = %s", buyer.id)[0][0] == 0
    assert sql("select count(*) from auth.sessions where user_id = %s", buyer.id)[0][0] == 0

    # Their still-unexpired token no longer works, and the admin portal shows the account as deleted.
    r = buyer.get("/api/v1/me")
    assert r.status_code == 403 and "deleted" in r.json()["error"]["message"]
    d = admin.get(f"/api/v1/admin/users/{buyer.id}").json()
    assert d["status"] == "deleted" and d["full_name"] == "Deleted user" and d["deleted_at"]
    assert any(h["action"] == "account_deleted" for h in d["account_history"])
    assert admin.post(f"/api/v1/admin/users/{buyer.id}/delete-account").json()["error"]["code"] == "already_deleted"
    assert admin.post(f"/api/v1/admin/users/{buyer.id}/reactivate").status_code == 409


def test_deleting_a_seller_hides_their_products_and_returns_their_files(admin, make_seller, make_product):
    seller = make_seller(store="Ravi's Books")
    product = make_product(seller)
    sql("update seller_profiles set payout_upi_id = 'ravi@okaxis', department = 'IT' where user_id = %s", seller.id)
    sql("insert into seller_verification_documents (seller_id, doc_type, storage_path) values (%s, 'college_id', %s)",
        seller.id, f"{seller.id}/college-id.jpg")

    r = admin.post(f"/api/v1/admin/users/{seller.id}/delete-account")
    assert r.status_code == 200, r.text
    assert r.json()["files"] == {"seller-documents": [f"{seller.id}/college-id.jpg"],
                                 "product-images": [f"{seller.id}/img-{product[:8]}.jpg"]}
    s = sql("select store_name, college_id_number, department, pickup_location, payout_upi_id, status::text from seller_profiles where user_id = %s", seller.id)[0]
    assert s == (f"Deleted seller {seller.id[:8]}", "removed", None, "removed", None, "suspended")
    assert sql("select status::text from products where id = %s", product)[0][0] == "inactive"
    assert sql("select count(*) from product_images where product_id = %s", product)[0][0] == 0
    assert sql("select count(*) from seller_verification_documents where seller_id = %s", seller.id)[0][0] == 0
    assert [r[0] for r in sql("select role::text from user_roles where user_id = %s", seller.id)] == ["buyer"]


def test_deletion_waits_for_open_orders_and_unsettled_balances(admin, make_user, make_seller, make_product):
    seller = make_seller()
    product = make_product(seller)
    buyer = make_user()
    body = checkout_body(payment_method="pay_on_collection", items=[{"product_id": product, "quantity": 1}])
    order_id = buyer.post("/api/v1/orders/checkout", json=body).json()["orders"][0]["id"]

    for who in (buyer, seller):
        blockers = admin.get(f"/api/v1/admin/users/{who.id}/deletion-check").json()["blockers"]
        assert blockers == ["1 open order must be completed or cancelled first."]
        r = admin.post(f"/api/v1/admin/users/{who.id}/delete-account")
        assert r.status_code == 409 and r.json()["error"]["code"] == "cannot_delete_yet"
    assert sql("select deleted_at from profiles where id = %s", buyer.id)[0][0] is None   # nothing was changed

    # Completing a cash order leaves the seller owing CampCart its commission.
    sql("update orders set status = 'completed' where id = %s", order_id)
    blockers = admin.get(f"/api/v1/admin/users/{seller.id}/deletion-check").json()["blockers"]
    assert len(blockers) == 1 and blockers[0].startswith("This seller owes CampCart ₹")
    owed = sql("select commission_paise from orders where id = %s", order_id)[0][0]
    sql("""insert into seller_settlements (seller_id, direction, amount_paise, method, recorded_by)
           values (%s, 'from_seller', %s, 'upi', %s)""", seller.id, owed, admin.id)
    assert admin.get(f"/api/v1/admin/users/{seller.id}/deletion-check").json() == {"blockers": []}
    assert admin.post(f"/api/v1/admin/users/{seller.id}/delete-account").status_code == 200


def test_only_admins_delete_and_admin_accounts_are_protected(admin, make_user):
    other_admin = make_user(role="admin")
    user = make_user()
    assert user.post(f"/api/v1/admin/users/{other_admin.id}/delete-account").status_code == 403
    r = admin.post(f"/api/v1/admin/users/{other_admin.id}/delete-account")
    assert r.status_code == 409 and "admin access" in r.json()["error"]["message"]
    assert admin.post(f"/api/v1/admin/users/{admin.id}/delete-account").status_code == 400
    assert admin.get("/api/v1/admin/users/00000000-0000-0000-0000-000000000000/deletion-check").status_code == 404
