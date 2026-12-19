"""Public catalogue, cart, wishlist and checkout."""
from tests.conftest import checkout_body, sql


def test_only_approved_products_of_approved_sellers_are_public(client, make_seller, make_product):
    s = make_seller()
    live = make_product(s)
    hidden = [make_product(s, status=st) for st in ("draft", "submitted", "rejected", "suspended", "inactive")]
    pending_seller = make_seller(status="pending")
    hidden.append(make_product(pending_seller))

    ids = {p["id"] for p in client.get("/api/v1/catalog/products", params={"seller_id": s.id}).json()["items"]}
    assert ids == {live}
    for pid in hidden:
        assert client.get(f"/api/v1/catalog/products/{pid}").status_code == 404
    assert client.get(f"/api/v1/catalog/products/{live}").status_code == 200


def test_suspended_seller_products_disappear(client, make_seller, make_product):
    s = make_seller()
    pid = make_product(s)
    assert client.get(f"/api/v1/catalog/products/{pid}").status_code == 200
    sql("update profiles set status = 'suspended' where id = %s", s.id)
    assert client.get(f"/api/v1/catalog/products/{pid}").status_code == 404


def test_search_filter_sort_paginate(client, make_seller, make_product, category):
    s = make_seller()
    cheap = make_product(s, price=5000)
    pricey = make_product(s, price=90000)
    offer = make_product(s, price=20000, discount=15000)
    sql("update products set name = 'Engineering Graphics Drafter' where id = %s", pricey)

    r = client.get("/api/v1/catalog/products", params={"q": "drafter"}).json()
    assert [p["id"] for p in r["items"]] == [pricey]

    r = client.get("/api/v1/catalog/products", params={"seller_id": s.id, "sort": "price_asc"}).json()
    assert [p["id"] for p in r["items"]] == [cheap, offer, pricey]
    assert r["items"][1]["effective_price_paise"] == 15000

    r = client.get("/api/v1/catalog/products", params={"seller_id": s.id, "min_price_paise": 10000, "max_price_paise": 50000}).json()
    assert [p["id"] for p in r["items"]] == [offer]

    r = client.get("/api/v1/catalog/products", params={"seller_id": s.id, "on_offer": True}).json()
    assert [p["id"] for p in r["items"]] == [offer]

    r = client.get("/api/v1/catalog/products", params={"seller_id": s.id, "page_size": 2, "page": 2}).json()
    assert r["total"] == 3 and r["pages"] == 2 and len(r["items"]) == 1

    r = client.get("/api/v1/catalog/products", params={"category_id": category}).json()
    assert r["total"] == 3


def test_sort_value_is_whitelisted(client):
    r = client.get("/api/v1/catalog/products", params={"sort": "price_asc; drop table products"})
    assert r.status_code == 422


def test_search_input_is_parameterised(client):
    r = client.get("/api/v1/catalog/products", params={"q": "'); drop table products; --"})
    assert r.status_code == 200
    assert sql("select to_regclass('public.products') is not null")[0][0]


def test_home_sections(client, make_seller, make_product):
    s = make_seller()
    pid = make_product(s, discount=5000)
    sql("update products set is_featured = true where id = %s", pid)
    r = client.get("/api/v1/catalog/home").json()
    assert pid in [p["id"] for p in r["featured"]]
    assert pid in [p["id"] for p in r["offers"]]
    assert set(r) >= {"featured", "recent", "popular", "offers", "recommended", "categories"}


def test_cart_validates_availability_and_stock(make_user, make_seller, make_product):
    s, b = make_seller(), make_user()
    pid = make_product(s, stock=2)
    assert b.put(f"/api/v1/cart/items/{pid}", json={"quantity": 3}).status_code == 400
    r = b.put(f"/api/v1/cart/items/{pid}", json={"quantity": 2})
    assert r.status_code == 200 and r.json()["subtotal_paise"] == 20000 and r.json()["can_checkout"]

    draft = make_product(s, status="draft")
    assert b.put(f"/api/v1/cart/items/{draft}", json={"quantity": 1}).status_code == 404
    assert s.put(f"/api/v1/cart/items/{pid}", json={"quantity": 1}).status_code == 400  # own product

    sql("update products set stock = 1 where id = %s", pid)  # stock fell after it was added
    cart = b.get("/api/v1/cart").json()
    assert not cart["can_checkout"] and cart["issues"][0]["issue"] == "insufficient_stock"


def test_wishlist(make_user, make_seller, make_product):
    s, b = make_seller(), make_user()
    pid = make_product(s)
    assert b.post("/api/v1/wishlist", json={"product_id": pid}).status_code == 200
    assert b.post("/api/v1/wishlist", json={"product_id": pid}).status_code == 200  # idempotent
    items = b.get("/api/v1/wishlist").json()
    assert [i["product_id"] for i in items] == [pid] and items[0]["in_stock"]
    sql("update products set status = 'inactive' where id = %s", pid)
    items = b.get("/api/v1/wishlist").json()
    assert items[0]["available"] is False  # still listed, flagged unavailable
    assert b.delete(f"/api/v1/wishlist/{pid}").status_code == 200
    assert b.get("/api/v1/wishlist").json() == []


def test_checkout_uses_server_prices_and_splits_by_seller(make_user, make_seller, make_product):
    s1, s2, b = make_seller(), make_seller(), make_user()
    p1 = make_product(s1, price=10000, discount=8000, stock=5)
    p2 = make_product(s2, price=25000, stock=5)
    b.put(f"/api/v1/cart/items/{p1}", json={"quantity": 2})
    b.put(f"/api/v1/cart/items/{p2}", json={"quantity": 1})

    # Clients cannot send prices or totals at all.
    r = b.post("/api/v1/orders/checkout", json=checkout_body(total_paise=1))
    assert r.status_code == 422

    r = b.post("/api/v1/orders/checkout", json=checkout_body())
    assert r.status_code == 201, r.text
    orders = {o["seller_id"]: o for o in r.json()["orders"]}
    assert orders[s1.id]["total_paise"] == 16000 and orders[s2.id]["total_paise"] == 25000
    assert all(o["status"] == "pending" and o["payment_method"] == "pay_on_collection" for o in orders.values())

    commission = sql("select commission_paise, seller_earning_paise from orders where id = %s", orders[s1.id]["id"])[0]
    assert commission == (800, 15200)  # 5% default commission
    assert sql("select stock from products where id = %s", p1)[0][0] == 3
    assert b.get("/api/v1/cart").json()["items"] == []


def test_checkout_is_idempotent(make_user, make_seller, make_product):
    s, b = make_seller(), make_user()
    pid = make_product(s, stock=5)
    b.put(f"/api/v1/cart/items/{pid}", json={"quantity": 1})
    body = checkout_body()
    first = b.post("/api/v1/orders/checkout", json=body).json()
    second = b.post("/api/v1/orders/checkout", json=body).json()
    assert second["duplicate"] is True
    assert [o["id"] for o in first["orders"]] == [o["id"] for o in second["orders"]]
    assert sql("select stock from products where id = %s", pid)[0][0] == 4


def test_checkout_rejects_insufficient_stock_and_unavailable(make_user, make_seller, make_product):
    s, b = make_seller(), make_user()
    pid = make_product(s, stock=1)
    r = b.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": pid, "quantity": 2}]))
    assert r.status_code == 409 and r.json()["error"]["details"][0]["issue"] == "insufficient_stock"
    draft = make_product(s, status="draft")
    r = b.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": draft, "quantity": 1}]))
    assert r.status_code == 409 and r.json()["error"]["details"][0]["issue"] == "unavailable"
    assert sql("select count(*) from orders where buyer_id = %s", b.id)[0][0] == 0  # nothing partially created


def test_checkout_own_product_and_empty_cart(make_seller, make_product):
    s = make_seller()
    pid = make_product(s)
    r = s.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": pid, "quantity": 1}]))
    assert r.status_code == 409 and r.json()["error"]["details"][0]["issue"] == "own_product"
    assert s.post("/api/v1/orders/checkout", json=checkout_body()).status_code == 400


def test_upi_payment_is_refused_until_configured(make_user, make_seller, make_product, client):
    s, b = make_seller(), make_user()
    pid = make_product(s)
    sql("update platform_settings set value = '\"\"'::jsonb where key = 'admin_upi_id'")
    assert client.get("/api/v1/catalog/payment-options").json() == {"cash": True, "admin_upi": False}
    r = b.post("/api/v1/orders/checkout", json=checkout_body(payment_method="admin_upi", items=[{"product_id": pid, "quantity": 1}]))
    assert r.status_code == 409 and r.json()["error"]["code"] == "upi_not_configured"
    # The old gateway option no longer exists.
    assert b.post("/api/v1/orders/checkout", json=checkout_body(payment_method="online", items=[{"product_id": pid, "quantity": 1}])).status_code == 422
    assert sql("select stock from products where id = %s", pid)[0][0] == 5


def test_concurrent_checkouts_cannot_oversell(make_user, make_seller, make_product):
    from concurrent.futures import ThreadPoolExecutor
    s = make_seller()
    pid = make_product(s, stock=3)
    buyers = [make_user() for _ in range(6)]

    def buy(b):
        return b.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": pid, "quantity": 1}])).status_code

    with ThreadPoolExecutor(max_workers=6) as ex:
        codes = list(ex.map(buy, buyers))
    assert codes.count(201) == 3 and codes.count(409) == 3
    assert sql("select stock from products where id = %s", pid)[0][0] == 0


def test_double_tap_checkout_returns_the_same_orders(make_user, make_seller, make_product):
    """Two identical checkout requests at the same moment (double tap, network retry) place one order."""
    import threading
    from tests.conftest import checkout_body, sql
    s, b = make_seller(), make_user()
    pid = make_product(s, stock=5)
    body = checkout_body(items=[{"product_id": pid, "quantity": 1}])
    results = []
    def go():
        results.append(b.post("/api/v1/orders/checkout", json=body))
    threads = [threading.Thread(target=go) for _ in range(4)]
    for t in threads: t.start()
    for t in threads: t.join()
    assert [r.status_code for r in results] == [201] * 4, [r.text for r in results]
    ids = {tuple(sorted(o["id"] for o in r.json()["orders"])) for r in results}
    assert len(ids) == 1
    assert sql("select count(*) from orders where buyer_id = %s", b.id)[0][0] == 1
    assert sql("select stock from products where id = %s", pid)[0][0] == 4
