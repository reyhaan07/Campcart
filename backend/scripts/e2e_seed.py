"""TEST/DEV ONLY - builds a throwaway local database for end-to-end tests of the admin portal.

Creates database `campcart_e2e` from the real migrations and seeds clearly-labelled test records
("[E2E] ..."). Never point this at a real Supabase project.

Usage: python scripts/e2e_seed.py  -> prints JSON with the seeded ids.
"""
import json
import os
import pathlib
import sys

import psycopg

ROOT = pathlib.Path(__file__).resolve().parents[2]
ADMIN_URL = os.environ.get("TEST_PG_ADMIN_URL", "postgresql://postgres@/postgres?host=/tmp&port=5433")
DB = "campcart_e2e"
URL = ADMIN_URL.replace("/postgres?", f"/{DB}?")
if "supabase.co" in URL or "pooler.supabase" in URL:
    sys.exit("Refusing to seed a Supabase database")

FILES = ["supabase/tests/supabase_stub.sql", "supabase/migrations/20261215000100_core_schema.sql",
         "supabase/migrations/20261215000200_rls_policies.sql", "supabase/migrations/20261215000400_rls_hardening.sql",
         "supabase/migrations/20261216000100_admin_upi_flow.sql",
         "supabase/migrations/20261216000200_seller_payout_upi.sql",
         "supabase/migrations/20261216000300_campus_notices_events.sql",
         "supabase/migrations/20261223000100_account_deletion.sql",
         "supabase/migrations/20261223000300_push_outbox.sql"]

with psycopg.connect(ADMIN_URL, autocommit=True) as c:
    c.execute(f"drop database if exists {DB} with (force)")
    c.execute(f"create database {DB}")

with psycopg.connect(URL, autocommit=True) as c:
    for f in FILES:
        c.execute((ROOT / f).read_text())

    def user(email, name):
        return c.execute("""insert into auth.users (email, raw_user_meta_data)
                            values (%s, jsonb_build_object('full_name', %s::text, 'phone', '9876543210', 'accepted_terms', 'true'))
                            returning id::text""", (email, name)).fetchone()[0]

    admin = user("admin@e2e.test", "[E2E] Admin")
    c.execute("insert into user_roles (user_id, role) values (%s, 'admin')", (admin,))
    buyer = user("buyer@e2e.test", "[E2E] Buyer")
    seller = user("seller@e2e.test", "[E2E] Live Seller")
    applicant = user("applicant@e2e.test", "[E2E] Applicant")
    leaving = user("leaving@e2e.test", "[E2E] Leaving User")   # asks for their account to be deleted
    # signed up with Google and never added a mobile number
    no_phone = c.execute("""insert into auth.users (email, raw_user_meta_data)
                            values ('nophone@e2e.test', jsonb_build_object('full_name', '[E2E] No Phone'))
                            returning id::text""").fetchone()[0]

    c.execute("""insert into seller_profiles (user_id, store_name, college_id_number, pickup_location, status, accepted_terms_at)
                 values (%s, '[E2E] Live Store', 'E2E001', 'Main gate', 'approved', now()),
                        (%s, '[E2E] Applicant Store', 'E2E002', 'Library', 'pending', now())""", (seller, applicant))
    c.execute("update seller_profiles set payout_upi_id = 'live-seller@okicici' where user_id = %s", (seller,))
    c.execute("insert into user_roles (user_id, role) values (%s, 'seller')", (seller,))
    c.execute("insert into seller_verification_documents (seller_id, doc_type, storage_path) values (%s, 'college_id', %s)",
              (applicant, f"{applicant}/id.jpg"))
    cat = c.execute("insert into categories (name, slug) values ('[E2E] Books', 'e2e-books') returning id::text").fetchone()[0]
    live = c.execute("""insert into products (seller_id, category_id, name, description, price_paise, stock, status)
                        values (%s, %s, '[E2E] Live Calculator', 'Seeded live product', 50000, 5, 'approved') returning id::text""",
                     (seller, cat)).fetchone()[0]
    pending = c.execute("""insert into products (seller_id, category_id, name, description, price_paise, stock, status, submitted_at)
                           values (%s, %s, '[E2E] Pending Drafter', 'Awaiting review', 30000, 2, 'submitted', now()) returning id::text""",
                        (seller, cat)).fetchone()[0]
    for pid in (live, pending):
        c.execute("insert into product_images (product_id, storage_path, position) values (%s, %s, 0)", (pid, f"{seller}/{pid[:8]}.jpg"))
    order = c.execute("""insert into orders (checkout_id, idempotency_key, buyer_id, seller_id, payment_method, subtotal_paise,
                         commission_rate_bps, commission_paise, seller_earning_paise, total_paise, contact_name, contact_phone, pickup_location)
                         values (gen_random_uuid(), 'e2e-order-1', %s, %s, 'pay_on_collection', 50000, 500, 2500, 47500, 50000,
                                 '[E2E] Buyer', '9876543210', 'Main gate') returning id::text""", (buyer, seller)).fetchone()[0]
    c.execute("""insert into order_items (order_id, product_id, product_name, unit_price_paise, quantity, line_total_paise)
                 values (%s, %s, '[E2E] Live Calculator', 50000, 1, 50000)""", (order, live))
    c.execute("update products set stock = stock - 1 where id = %s", (live,))
    c.execute("insert into order_status_history (order_id, to_status, actor_id, note) values (%s, 'pending', %s, 'Order placed')", (order, buyer))
    number = c.execute("select order_number from orders where id = %s", (order,)).fetchone()[0]

    # A UPI order the seller accepted, with the buyer's payment waiting for an admin to check.
    c.execute("update platform_settings set value = '\"campcart-e2e@okaxis\"'::jsonb where key = 'admin_upi_id'")
    upi_order = c.execute("""insert into orders (checkout_id, idempotency_key, buyer_id, seller_id, payment_method, status, subtotal_paise,
                             commission_rate_bps, commission_paise, seller_earning_paise, total_paise, contact_name, contact_phone,
                             pickup_location, confirmed_at)
                             values (gen_random_uuid(), 'e2e-order-2', %s, %s, 'admin_upi', 'confirmed', 50000, 500, 2500, 47500, 50000,
                                     '[E2E] Buyer', '9876543210', 'Main gate', now()) returning id::text""", (buyer, seller)).fetchone()[0]
    c.execute("""insert into order_items (order_id, product_id, product_name, unit_price_paise, quantity, line_total_paise)
                 values (%s, %s, '[E2E] Live Calculator', 50000, 1, 50000)""", (upi_order, live))
    c.execute("update products set stock = stock - 1 where id = %s", (live,))
    c.execute("""insert into order_status_history (order_id, from_status, to_status, actor_id, note)
                 values (%s, null, 'pending', %s, 'Order placed'), (%s, 'pending', 'confirmed', %s, null)""", (upi_order, buyer, upi_order, seller))
    c.execute("""insert into payments (order_id, provider, provider_payment_id, amount_paise, status, recorded_by)
                 values (%s, 'admin_upi', '123456789012', 50000, 'pending', %s)""", (upi_order, buyer))
    upi_number = c.execute("select order_number from orders where id = %s", (upi_order,)).fetchone()[0]
    c.execute("""insert into notifications (user_id, type, title, body, data)
                 values (%s, 'upi_payment_submitted', %s, '₹500 · UTR 123456789012', jsonb_build_object('order_id', %s::text))""",
              (admin, f"Check UPI payment for {upi_number}", upi_order))

print(json.dumps({"admin": admin, "buyer": buyer, "seller": seller, "applicant": applicant, "no_phone": no_phone, "leaving": leaving, "category": cat,
                  "live_product": live, "pending_product": pending, "order": order, "order_number": number,
                  "upi_order": upi_order, "upi_order_number": upi_number}))
