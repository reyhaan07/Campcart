"""Row Level Security, tested by querying Postgres directly as Supabase's `anon` and `authenticated`
roles (what the apps' publishable key can do through the Supabase REST API)."""
import json

import psycopg
import pytest

from tests.conftest import DB_URL, checkout_body, sql


def as_role(role: str, user_id: str | None, query: str, *params):
    claims = json.dumps({"sub": user_id, "role": role} if user_id else {"role": role})
    with psycopg.connect(DB_URL) as c:
        c.execute("select set_config('request.jwt.claims', %s, true)", (claims,))
        c.execute(f"set local role {role}")
        cur = c.execute(query, params)
        return cur.fetchall() if cur.description else None


@pytest.fixture
def world(make_user, make_seller, make_product, admin):
    s, b, other = make_seller(), make_user(), make_user()
    live, draft = make_product(s), make_product(s, status="draft")
    oid = b.post("/api/v1/orders/checkout", json=checkout_body(items=[{"product_id": live, "quantity": 1}])).json()["orders"][0]["id"]
    b.put(f"/api/v1/cart/items/{live}", json={"quantity": 1})
    return dict(seller=s, buyer=b, other=other, admin=admin, live=live, draft=draft, order=oid)


def test_anon_sees_only_public_catalogue(world):
    ids = {r[0] for r in as_role("anon", None, "select id::text from products")}
    assert world["live"] in ids and world["draft"] not in ids
    for table in ("profiles", "orders", "cart_items", "payments", "seller_profiles", "seller_verification_documents",
                  "admin_activity_logs", "notifications", "platform_settings"):
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            as_role("anon", None, f"select * from {table}")


def test_users_see_only_their_own_rows(world):
    b, other = world["buyer"], world["other"]
    assert [r[0] for r in as_role("authenticated", b.id, "select id::text from profiles")] == [b.id]
    assert as_role("authenticated", b.id, "select count(*) from orders")[0][0] == 1
    assert as_role("authenticated", other.id, "select count(*) from orders")[0][0] == 0
    assert as_role("authenticated", other.id, "select count(*) from cart_items")[0][0] == 0
    assert as_role("authenticated", other.id, "select count(*) from order_items")[0][0] == 0
    assert as_role("authenticated", other.id, "select count(*) from notifications where user_id <> %s", other.id)[0][0] == 0


def test_seller_sees_own_drafts_and_orders_only(world, make_seller):
    s = world["seller"]
    mine = {r[0] for r in as_role("authenticated", s.id, "select id::text from products")}
    assert world["draft"] in mine
    stranger_seller = make_seller()
    theirs = {r[0] for r in as_role("authenticated", stranger_seller.id, "select id::text from products")}
    assert world["draft"] not in theirs
    assert as_role("authenticated", s.id, "select count(*) from orders where id = %s", world["order"])[0][0] == 1
    assert as_role("authenticated", stranger_seller.id, "select count(*) from orders")[0][0] == 0


def test_admin_reads_everything(world):
    a = world["admin"]
    assert as_role("authenticated", a.id, "select count(*) from products where id = %s", world["draft"])[0][0] == 1
    assert as_role("authenticated", a.id, "select count(*) from orders where id = %s", world["order"])[0][0] == 1
    assert as_role("authenticated", world["buyer"].id, "select count(*) from admin_activity_logs")[0][0] == 0


def test_clients_cannot_write_anything(world):
    b = world["buyer"]
    attempts = [
        ("update products set price_paise = 1 where id = %s", world["live"]),
        ("update orders set status = 'completed' where id = %s", world["order"]),
        ("update profiles set status = 'active' where id = %s", b.id),
        ("insert into user_roles (user_id, role) values (%s, 'admin')", b.id),
        ("insert into cart_items (user_id, product_id, quantity) values (%s, %s, 1)", b.id, world["draft"]),
        ("delete from orders where id = %s", world["order"]),
    ]
    for q, *p in attempts:
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            as_role("authenticated", b.id, q, *p)
    assert sql("select price_paise from products where id = %s", world["live"])[0][0] == 10000


def test_suspended_admin_loses_admin_reads(world):
    a = world["admin"]
    sql("update profiles set status = 'suspended' where id = %s", a.id)
    try:
        assert as_role("authenticated", a.id, "select count(*) from orders where id = %s", world["order"])[0][0] == 0
    finally:
        sql("update profiles set status = 'active' where id = %s", a.id)


def test_handle_new_user_not_callable_by_clients():
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        as_role("authenticated", None, "select public.handle_new_user()")


def test_rls_helpers_are_not_exposed_in_public_schema():
    exposed = sql("""select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                     where n.nspname = 'public' and p.prosecdef""")
    # Only the auth trigger remains, and clients cannot execute it.
    assert [r[0] for r in exposed] == ["handle_new_user"]
