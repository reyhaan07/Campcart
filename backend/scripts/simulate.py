"""Multi-user simulation of CampCart against a real API process and a throwaway Postgres database.

Thousands of simulated buyers, sellers and admins use the app at the same time (browsing, carts,
checkouts incl. duplicate taps, cancellations, UPI payments, reviews, complaints, seller order
handling, product moderation, payment checks, settlements, and deliberate misuse). Afterwards the
database is checked against the business rules: stock, money, order states, payments, refunds,
reviews and permissions.

    python scripts/simulate.py --buyers 1500 --sellers 120 --rounds 3

Needs the local Postgres used by the tests (TEST_PG_ADMIN_URL, default /tmp:5433). Never point it at
production: it drops and recreates its own database.
"""
from __future__ import annotations

import argparse
import asyncio
import collections
import json
import os
import pathlib
import random
import statistics
import subprocess
import sys
import time
import uuid

import httpx
import jwt
import psycopg

ROOT = pathlib.Path(__file__).resolve().parents[2]
ADMIN_URL = os.environ.get("TEST_PG_ADMIN_URL", "postgresql://postgres@/postgres?host=/tmp&port=5433")
DB = "campcart_sim"
DB_URL = ADMIN_URL.replace("/postgres?", f"/{DB}?")
SECRET = "sim-secret-at-least-32-characters-long!!"
SB_URL = "https://sim-project.supabase.co"
PORT = 8077
BASE = f"http://127.0.0.1:{PORT}/api/v1"
UPI_ID = "campcart-sim@oksbi"


# ---------------------------------------------------------------- setup

def sql(q, *p, fetch=True):
    with psycopg.connect(DB_URL, autocommit=True) as c:
        cur = c.execute(q, p)
        return cur.fetchall() if (fetch and cur.description) else None


def build_db():
    with psycopg.connect(ADMIN_URL, autocommit=True) as c:
        c.execute(f"drop database if exists {DB} with (force)")
        c.execute(f"create database {DB}")
    # Same set as the test suite: every migration except Supabase Storage buckets (not part of plain Postgres).
    files = [ROOT / "supabase/tests/supabase_stub.sql"] + [f for f in sorted((ROOT / "supabase/migrations").glob("*.sql"))
                                                           if not f.name.endswith("_storage.sql")]
    with psycopg.connect(DB_URL, autocommit=True) as c:
        for f in files:
            c.execute(f.read_text())


def token(uid: str) -> str:
    now = int(time.time())
    return jwt.encode({"sub": uid, "aud": "authenticated", "role": "authenticated", "iss": f"{SB_URL}/auth/v1",
                       "iat": now, "exp": now + 6 * 3600}, SECRET, algorithm="HS256")


def seed(n_buyers: int, n_sellers: int, rng: random.Random):
    with psycopg.connect(DB_URL, autocommit=True) as c:
        def user(name, phone):
            meta = {"full_name": name, "accepted_terms": "true"}
            if phone:
                meta["phone"] = phone
            return c.execute("insert into auth.users (email, raw_user_meta_data) values (%s, %s::jsonb) returning id::text",
                             (f"{uuid.uuid4().hex[:12]}@sim.test", json.dumps(meta))).fetchone()[0]

        cats = [c.execute("insert into categories (name, slug) values (%s, %s) returning id::text", (n, n.lower())).fetchone()[0]
                for n in ("Books", "Electronics", "Stationery", "Hostel")]
        admins = [user(f"Admin {i}", "9000000000") for i in range(4)]   # the last one only reads the final balances
        for a in admins:
            c.execute("insert into user_roles (user_id, role) values (%s, 'admin')", (a,))
        c.execute("""insert into platform_settings (key, value, updated_by) values ('admin_upi_id', to_jsonb(%s::text), %s),
                     ('admin_upi_name', to_jsonb('CampCart Sim'::text), %s)
                     on conflict (key) do update set value = excluded.value""", (UPI_ID, admins[0], admins[0]))
        sellers = []
        for i in range(n_sellers):
            s = user(f"Seller {i}", f"9{rng.randrange(10**8, 10**9)}")
            c.execute("""insert into seller_profiles (user_id, store_name, college_id_number, pickup_location, status, accepted_terms_at, payout_upi_id)
                         values (%s, %s, %s, 'Main gate', 'approved', now(), %s)""",
                      (s, f"Store {i}", f"SIM{i:04d}", f"seller{i}@okaxis" if i % 2 else None))
            c.execute("insert into user_roles (user_id, role) values (%s, 'seller')", (s,))
            sellers.append(s)
        products = {}
        for s in sellers:
            for _ in range(5):
                price = rng.randrange(500, 50000, 50)
                disc = rng.choice([None, None, price - rng.randrange(50, max(100, price // 2), 50)])
                if disc is not None and disc <= 0:
                    disc = None
                stock = rng.choice([0, 1, 1, 2, 3, 5, 8])
                status = "approved" if rng.random() < 0.9 else "draft"
                pid = c.execute("""insert into products (seller_id, category_id, name, description, price_paise, discount_price_paise, stock, status)
                                   values (%s, %s, %s, 'Simulated product for load testing', %s, %s, %s, %s) returning id::text""",
                                (s, rng.choice(cats), f"Item {uuid.uuid4().hex[:6]}", price, disc, stock, status)).fetchone()[0]
                c.execute("insert into product_images (product_id, storage_path, position) values (%s, %s, 0)", (pid, f"{s}/{pid[:8]}.jpg"))
                products[pid] = {"seller": s, "stock0": stock, "status": status}
        buyers = []
        for i in range(n_buyers):
            no_phone = rng.random() < 0.08    # signed up with Google, never added a number
            buyers.append({"id": user(f"Buyer {i}", None if no_phone else f"8{rng.randrange(10**8, 10**9)}"), "phone": not no_phone})
    return {"admins": admins, "sellers": sellers, "buyers": buyers, "products": products, "categories": cats}


def start_api(workers: int) -> subprocess.Popen:
    env = dict(os.environ, DATABASE_URL=DB_URL,
               SUPABASE_URL=SB_URL, SUPABASE_JWT_SECRET=SECRET, ENVIRONMENT="test", LOG_LEVEL="WARNING",
               CORS_ORIGINS="http://localhost")
    p = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(PORT), "--workers", str(workers),
                          "--log-level", "warning"], cwd=ROOT / "backend", env=env,
                         stdout=open("/tmp/sim-api.log", "w"), stderr=subprocess.STDOUT)
    for _ in range(100):
        try:
            if httpx.get(f"http://127.0.0.1:{PORT}/health", timeout=1).status_code == 200:
                return p
        except httpx.HTTPError:
            pass
        time.sleep(0.2)
    p.kill()
    raise SystemExit("API did not start; see /tmp/sim-api.log")


# ---------------------------------------------------------------- recording

class Recorder:
    def __init__(self):
        self.count = collections.Counter()          # (route, status)
        self.lat = collections.defaultdict(list)    # route -> ms
        self.server_errors: list[dict] = []
        self.surprises: list[dict] = []             # responses that broke an expectation
        self.flags = collections.Counter()

    def note(self, route, r, ms):
        self.count[(route, r.status_code)] += 1
        self.lat[route].append(ms)
        if r.status_code >= 500 and len(self.server_errors) < 200:
            self.server_errors.append({"route": route, "status": r.status_code, "body": r.text[:400]})

    def surprise(self, what, route, r, expected):
        if len(self.surprises) < 300:
            self.surprises.append({"what": what, "route": route, "status": r.status_code, "expected": expected, "body": r.text[:300]})


class Sim:
    def __init__(self, world, rng: random.Random, concurrency: int):
        self.w, self.rng = world, rng
        self.rec = Recorder()
        self.sem = asyncio.Semaphore(concurrency)
        # keep-alive shorter than uvicorn's 5 s so the client never reuses a socket the server is closing
        self.client = httpx.AsyncClient(base_url=BASE, timeout=60,
                                        limits=httpx.Limits(max_connections=concurrency, keepalive_expiry=2))
        self.tokens = {}
        self.used_utrs: list[str] = []
        self.product_ids = list(world["products"])
        self.seller_new_products = collections.defaultdict(list)

    def h(self, uid):
        if uid not in self.tokens:
            self.tokens[uid] = {"Authorization": f"Bearer {token(uid)}"}
        return self.tokens[uid]

    async def req(self, uid, method, path, route=None, expect=None, **kw):
        route = route or path
        async with self.sem:
            t = time.perf_counter()
            for attempt in range(3):
                try:
                    r = await self.client.request(method, path, headers=self.h(uid) if uid else None, **kw)
                    break
                except httpx.TransportError as e:
                    self.rec.flags[f"transport_error:{type(e).__name__}"] += 1
                    if attempt == 2:
                        raise
                    await asyncio.sleep(0.2)
            ms = (time.perf_counter() - t) * 1000
        self.rec.note(f"{method} {route}", r, ms)
        if expect is not None and r.status_code not in expect and r.status_code != 429:
            self.rec.surprise("unexpected status", f"{method} {route}", r, sorted(expect))
        return r

    # ------------------------------------------------------------ buyers

    async def buyer(self, b):
        uid, rng = b["id"], self.rng
        me = await self.req(uid, "GET", "/me", expect={200})
        if me.status_code == 200 and not b["phone"]:
            body = me.json()
            if body["unread_notifications"] < 1:
                self.rec.surprise("no phone reminder", "GET /me", me, ["unread>=1"])
        for _ in range(rng.randint(8, 22)):
            act = rng.choices(
                ["browse", "product", "cart_add", "cart_bad", "cart_rm", "wish", "checkout", "buy_now", "orders",
                 "cancel", "pay", "review", "notif", "probe", "profile", "complaint"],
                [10, 10, 14, 2, 3, 3, 8, 5, 6, 3, 6, 3, 3, 3, 2, 1])[0]
            await getattr(self, f"b_{act}")(b)
        if not b["phone"] and rng.random() < 0.5:
            r = await self.req(uid, "PATCH", "/me", json={"phone": f"7{rng.randrange(10**8, 10**9)}"}, expect={200})
            if r.status_code == 200:
                b["phone"] = True
                if r.json()["unread_notifications"] and any(
                        n["type"] == "phone_required" and not n["read_at"]
                        for n in (await self.req(uid, "GET", "/notifications")).json()["items"]):
                    self.rec.surprise("reminder not cleared after adding phone", "PATCH /me", r, ["read"])

    def pid(self):
        return self.rng.choice(self.product_ids)

    async def b_browse(self, b):
        rng = self.rng
        await self.req(b["id"], "GET", "/catalog/home", expect={200})
        await self.req(b["id"], "GET", "/catalog/products", route="/catalog/products",
                       params={"q": rng.choice(["", "item", "a", "zz", "%", "'"]), "page": rng.randint(1, 4),
                               "sort": rng.choice(["newest", "price_asc", "price_desc", "popular"])}, expect={200, 422})

    async def b_product(self, b):
        p = self.pid()
        r = await self.req(b["id"], "GET", f"/catalog/products/{p}", route="/catalog/products/{id}", expect={200, 404})
        if r.status_code == 200 and self.w["products"][p]["status"] != "approved" and r.json().get("status") not in (None, "approved"):
            self.rec.surprise("unapproved product visible", "GET /catalog/products/{id}", r, ["404"])

    async def b_cart_add(self, b):
        await self.req(b["id"], "PUT", f"/cart/items/{self.pid()}", route="/cart/items/{id}",
                       json={"quantity": self.rng.choice([1, 1, 1, 2, 3])}, expect={200, 400, 404})

    async def b_cart_bad(self, b):
        q = self.rng.choice([0, -1, 100, "two"])
        await self.req(b["id"], "PUT", f"/cart/items/{self.pid()}", route="/cart/items/{id} (bad)", json={"quantity": q}, expect={422})

    async def b_cart_rm(self, b):
        await self.req(b["id"], "DELETE", f"/cart/items/{self.pid()}", route="/cart/items/{id}", expect={200, 204, 404})

    async def b_wish(self, b):
        p = self.pid()
        if self.rng.random() < 0.6:
            await self.req(b["id"], "POST", "/wishlist", json={"product_id": p}, expect={200, 201, 404})
        else:
            await self.req(b["id"], "DELETE", f"/wishlist/{p}", route="/wishlist/{id}", expect={200, 204, 404})

    def checkout_body(self, items=None):
        return {"idempotency_key": uuid.uuid4().hex, "contact_name": "Sim Buyer", "contact_phone": "9876543210",
                "payment_method": self.rng.choice(["pay_on_collection", "admin_upi"]),
                **({"items": items} if items else {})}

    async def _checkout(self, b, body):
        ok = {201, 400, 409} | ({409} if not b["phone"] else set())
        if self.rng.random() < 0.15:   # double tap / network retry: same request twice at once
            r1, r2 = await asyncio.gather(self.req(b["id"], "POST", "/orders/checkout", json=body, expect=ok),
                                          self.req(b["id"], "POST", "/orders/checkout", json=body, expect=ok))
            ids = [{o["id"] for o in r.json()["orders"]} for r in (r1, r2) if r.status_code == 201]
            if len(ids) == 2 and ids[0] != ids[1]:
                self.rec.surprise("double tap created two sets of orders", "POST /orders/checkout", r2, ["same orders"])
            self.rec.flags["double_taps"] += 1
            r = r1
        else:
            r = await self.req(b["id"], "POST", "/orders/checkout", json=body, expect=ok)
        if r.status_code == 409 and r.json()["error"]["code"] == "phone_required" and b["phone"]:
            self.rec.surprise("phone_required for a user with a phone", "POST /orders/checkout", r, ["201"])
        if r.status_code == 201 and not b["phone"]:
            self.rec.surprise("order placed without a phone", "POST /orders/checkout", r, ["409 phone_required"])
        return r

    async def b_checkout(self, b):
        await self._checkout(b, self.checkout_body())

    async def b_buy_now(self, b):
        items = [{"product_id": self.pid(), "quantity": self.rng.choice([1, 1, 2])} for _ in range(self.rng.randint(1, 3))]
        await self._checkout(b, self.checkout_body(items))

    async def _my_orders(self, b, status=None):
        r = await self.req(b["id"], "GET", "/orders", params={"status": status, "page_size": 50} if status else {"page_size": 50},
                           expect={200})
        return r.json()["items"] if r.status_code == 200 else []

    async def b_orders(self, b):
        orders = await self._my_orders(b)
        if orders:
            o = self.rng.choice(orders)
            await self.req(b["id"], "GET", f"/orders/{o['id']}", route="/orders/{id}", expect={200})

    async def b_cancel(self, b):
        orders = await self._my_orders(b)
        if orders:
            o = self.rng.choice(orders)
            r = await self.req(b["id"], "POST", f"/orders/{o['id']}/cancel", route="/orders/{id}/cancel",
                               json={"reason": "Changed my mind"}, expect={200, 409})

    async def b_pay(self, b):
        orders = [o for o in await self._my_orders(b) if o["payment_method"] == "admin_upi" and o["payment_status"] != "paid"
                  and o["status"] in ("confirmed", "ready_for_collection", "pending")]
        if not orders:
            return
        o = self.rng.choice(orders)
        if self.used_utrs and self.rng.random() < 0.1:
            utr = self.rng.choice(self.used_utrs)          # someone else's reference: must be refused
        else:
            utr = f"{self.rng.randrange(10**11, 10**12)}"
        if self.rng.random() < 0.05:
            utr = utr[:-1]                                   # typo: 11 digits
        r = await self.req(b["id"], "POST", f"/orders/{o['id']}/upi-payment", route="/orders/{id}/upi-payment",
                           json={"utr": utr}, expect={200, 201, 204, 409, 422})
        if r.status_code < 300:
            self.used_utrs.append(utr)

    async def b_review(self, b):
        orders = await self._my_orders(b, "completed")
        if orders:
            o = self.rng.choice(orders)
            d = (await self.req(b["id"], "GET", f"/orders/{o['id']}", route="/orders/{id}", expect={200})).json()
            item = self.rng.choice(d["items"])
            await self.req(b["id"], "POST", f"/orders/{o['id']}/reviews", route="/orders/{id}/reviews",
                           json={"product_id": item["product_id"], "rating": self.rng.randint(1, 5), "comment": "Fine"},
                           expect={201, 409})

    async def b_notif(self, b):
        await self.req(b["id"], "GET", "/notifications", expect={200})
        if self.rng.random() < 0.5:
            await self.req(b["id"], "POST", "/notifications/read-all", expect={200})

    async def b_probe(self, b):
        rng = self.rng
        kind = rng.choice(["other_order", "admin", "seller", "bad_token", "random_id"])
        if kind == "other_order":
            other = rng.choice(self.w["buyers"])["id"]
            if other != b["id"]:
                theirs = sql("select id::text from orders where buyer_id = %s limit 1", other)
                if theirs:
                    await self.req(b["id"], "GET", f"/orders/{theirs[0][0]}", route="/orders/{id} (someone else's)", expect={404})
                    await self.req(b["id"], "POST", f"/orders/{theirs[0][0]}/cancel", route="/orders/{id}/cancel (someone else's)",
                                   json={"reason": "Not mine"}, expect={404})
        elif kind == "admin":
            await self.req(b["id"], "GET", "/admin/users", expect={403})
            await self.req(b["id"], "POST", f"/admin/products/{self.pid()}/approve", route="/admin/products/{id}/approve (buyer)", expect={403})
        elif kind == "seller":
            await self.req(b["id"], "GET", "/seller/orders", expect={403})
        elif kind == "bad_token":
            async with self.sem:
                r = await self.client.get("/me", headers={"Authorization": "Bearer not.a.token"})
            self.rec.note("GET /me (bad token)", r, 0)
            if r.status_code != 401:
                self.rec.surprise("bad token accepted", "GET /me", r, [401])
        else:
            await self.req(b["id"], "GET", f"/orders/{uuid.uuid4()}", route="/orders/{id} (random)", expect={404})
            await self.req(b["id"], "GET", "/orders/not-a-uuid", route="/orders/{id} (garbage)", expect={422})

    async def b_profile(self, b):
        await self.req(b["id"], "PATCH", "/me", json={"phone": self.rng.choice(["", "12", "abcdefghij"])},
                       route="/me (bad phone)", expect={422})

    async def b_complaint(self, b):
        orders = await self._my_orders(b)
        if orders:
            o = self.rng.choice(orders)
            await self.req(b["id"], "POST", "/complaints", json={"type": "order_issue", "order_id": o["id"], "subject": "Late pickup",
                                                                  "description": "The seller did not show up at the time we agreed."},
                           expect={201, 409})

    # ------------------------------------------------------------ sellers

    async def seller(self, sid):
        rng = self.rng
        await self.req(sid, "GET", "/seller/dashboard", expect={200})
        for _ in range(rng.randint(4, 10)):
            act = rng.choices(["orders", "new_product", "edit_product", "earnings", "toggle", "probe"], [12, 2, 2, 2, 1, 1])[0]
            await getattr(self, f"s_{act}")(sid)

    async def s_orders(self, sid):
        r = await self.req(sid, "GET", "/seller/orders", params={"page_size": 50}, expect={200})
        if r.status_code != 200:
            return
        for o in self.rng.sample(r.json()["items"], min(4, len(r.json()["items"]))):
            st, oid = o["status"], o["id"]
            roll = self.rng.random()
            path = f"/seller/orders/{oid}"
            if st == "pending":
                if roll < 0.8:
                    await self.req(sid, "POST", f"{path}/accept", route="/seller/orders/{id}/accept", expect={200, 409})
                else:
                    await self.req(sid, "POST", f"{path}/reject", route="/seller/orders/{id}/reject", json={"reason": "Out of stock"}, expect={200, 409})
            elif st == "confirmed":
                if roll < 0.85:
                    await self.req(sid, "POST", f"{path}/ready", route="/seller/orders/{id}/ready", expect={200, 409})
                else:
                    await self.req(sid, "POST", f"{path}/cancel", route="/seller/orders/{id}/cancel", json={"reason": "Item damaged"}, expect={200, 409})
            elif st == "ready_for_collection":
                r2 = await self.req(sid, "POST", f"{path}/complete", route="/seller/orders/{id}/complete",
                                    json={"payment_received": True}, expect={200, 409})
                if r2.status_code == 200 and o["payment_method"] == "admin_upi" and o["payment_status"] != "paid":
                    # payment may have been approved since the list was read; checked again in the invariants
                    self.rec.flags["completed_upi_after_list"] += 1
            elif st in ("completed", "cancelled") and roll < 0.2:
                await self.req(sid, "POST", f"{path}/accept", route="/seller/orders/{id}/accept (finished)", expect={409})

    async def s_new_product(self, sid):
        body = {"name": f"New {uuid.uuid4().hex[:5]}", "description": "Made during the simulation",
                "category_id": self.rng.choice(self.w["categories"]), "price_paise": self.rng.randrange(1000, 30000, 100),
                "stock": self.rng.randint(0, 6), "image_paths": [f"{sid}/new-{uuid.uuid4().hex[:6]}.jpg"]}
        r = await self.req(sid, "POST", "/seller/products", json=body, expect={201, 409, 422})
        if r.status_code == 201:
            pid = r.json()["id"]
            self.seller_new_products[sid].append(pid)
            await self.req(sid, "POST", f"/seller/products/{pid}/submit", route="/seller/products/{id}/submit", expect={200, 409, 422})

    async def s_edit_product(self, sid):
        mine = self.seller_new_products.get(sid)
        if mine:
            pid = self.rng.choice(mine)
            await self.req(sid, "PATCH", f"/seller/products/{pid}", route="/seller/products/{id}",
                           json={"stock": self.rng.randint(0, 9)}, expect={200, 409})

    async def s_earnings(self, sid):
        await self.req(sid, "GET", "/seller/earnings", expect={200})

    async def s_toggle(self, sid):
        mine = self.seller_new_products.get(sid)
        if mine:
            pid = self.rng.choice(mine)
            await self.req(sid, "POST", f"/seller/products/{pid}/deactivate", route="/seller/products/{id}/deactivate", expect={200, 409})
            await self.req(sid, "POST", f"/seller/products/{pid}/activate", route="/seller/products/{id}/activate", expect={200, 409})

    async def s_probe(self, sid):
        other = self.rng.choice(self.w["sellers"])
        if other != sid:
            theirs = sql("select id::text from orders where seller_id = %s limit 1", other)
            if theirs:
                await self.req(sid, "POST", f"/seller/orders/{theirs[0][0]}/accept", route="/seller/orders/{id}/accept (someone else's)", expect={404})
        await self.req(sid, "GET", "/admin/finance/summary", expect={403})

    # ------------------------------------------------------------ admins

    async def admin(self, aid, loops):
        rng = self.rng
        for _ in range(loops):
            r = await self.req(aid, "GET", "/admin/payments/upi-pending", expect={200})
            for p in (r.json()["items"] if r.status_code == 200 else [])[:25]:
                if rng.random() < 0.85:
                    await self.req(aid, "POST", f"/admin/payments/{p['id']}/review", route="/admin/payments/{id}/review",
                                   json={"action": "approve"}, expect={200, 409})
                else:
                    await self.req(aid, "POST", f"/admin/payments/{p['id']}/review", route="/admin/payments/{id}/review",
                                   json={"action": "reject", "reason": "Not in the bank statement"}, expect={200, 409})
            r = await self.req(aid, "GET", "/admin/products", params={"status": "submitted", "page_size": 50}, expect={200})
            for p in (r.json()["items"] if r.status_code == 200 else [])[:15]:
                if rng.random() < 0.8:
                    await self.req(aid, "POST", f"/admin/products/{p['id']}/approve", route="/admin/products/{id}/approve", expect={200, 409})
                else:
                    await self.req(aid, "POST", f"/admin/products/{p['id']}/reject", route="/admin/products/{id}/reject",
                                   json={"reason": "Blurry photo"}, expect={200, 409})
            r = await self.req(aid, "GET", "/admin/finance/balances", expect={200})
            for s in (r.json()["items"] if r.status_code == 200 else [])[:8]:
                if s["balance_paise"] > 0 and rng.random() < 0.5:
                    await self.req(aid, "POST", f"/admin/sellers/{s['seller_id']}/settlements", route="/admin/sellers/{id}/settlements",
                                   json={"direction": "to_seller", "amount_paise": s["balance_paise"], "method": "upi",
                                         "reference": f"SIM{rng.randrange(10**8)}", "expected_balance_paise": s["balance_paise"]},
                                   expect={201, 409})
                elif s["balance_paise"] < 0 and rng.random() < 0.5:
                    await self.req(aid, "POST", f"/admin/sellers/{s['seller_id']}/settlements", route="/admin/sellers/{id}/settlements",
                                   json={"direction": "from_seller", "amount_paise": -s["balance_paise"], "method": "cash",
                                         "expected_balance_paise": s["balance_paise"]}, expect={201, 409})
            refunds = sql("select order_id::text from refunds where status = 'pending' limit 10")
            for (oid,) in refunds or []:
                await self.req(aid, "POST", f"/admin/orders/{oid}/refund", route="/admin/orders/{id}/refund",
                               json={"reference": f"RF{rng.randrange(10**8)}"}, expect={200, 409})
            for path in ("/admin/dashboard", "/admin/finance/summary", "/admin/orders", "/admin/users/missing-phone"):
                await self.req(aid, "GET", path, expect={200})
            await asyncio.sleep(0.5)

    # ------------------------------------------------------------ run

    async def run(self, rounds):
        w = self.w
        for rnd in range(rounds):
            t = time.perf_counter()
            jobs = [self.buyer(b) for b in w["buyers"]] + [self.seller(s) for s in w["sellers"]]
            self.rng.shuffle(jobs)
            admin_jobs = [self.admin(a, 6) for a in w["admins"][:-1]]
            await asyncio.gather(*jobs, *admin_jobs)
            n = sum(self.rec.count.values())
            print(f"  round {rnd + 1}/{rounds}: {len(jobs)} user sessions, {n} requests so far, {time.perf_counter() - t:.0f}s", flush=True)
        # let sellers and admins finish what buyers started
        for _ in range(2):
            await asyncio.gather(*[self.seller(s) for s in w["sellers"]], *[self.admin(a, 2) for a in w["admins"][:-1]])
        await self.client.aclose()


# ---------------------------------------------------------------- invariants

CHECKS = {
    "stock never negative": "select id from products where stock < 0",
    "order total = sum of its lines": """select o.id from orders o join order_items oi on oi.order_id = o.id
        group by o.id having o.subtotal_paise <> sum(oi.line_total_paise) or o.total_paise <> o.subtotal_paise""",
    "line total = unit price × quantity": "select id from order_items where line_total_paise <> unit_price_paise * quantity",
    "commission + seller earning = subtotal": "select id from orders where commission_paise + seller_earning_paise <> subtotal_paise",
    "commission = floor(subtotal × rate)": "select id from orders where commission_paise <> (subtotal_paise * commission_rate_bps) / 10000",
    "nobody buys from themselves": "select id from orders where buyer_id = seller_id",
    "status matches the last history entry": """select o.id from orders o where o.status <> (select h.to_status from order_status_history h
        where h.order_id = o.id order by h.created_at desc, h.id desc limit 1)""",
    "every status change was allowed": """select h.id from order_status_history h where h.from_status is not null and
        (h.from_status, h.to_status) not in (('pending','confirmed'),('pending','cancelled'),('confirmed','ready_for_collection'),
        ('confirmed','cancelled'),('ready_for_collection','completed'),('ready_for_collection','cancelled'))""",
    "timestamps set for the status": """select id from orders where (status='completed' and completed_at is null)
        or (status='cancelled' and (cancelled_at is null or cancel_reason is null)) or (status='confirmed' and confirmed_at is null)""",
    "completed orders are paid": "select id from orders where status = 'completed' and payment_status <> 'paid'",
    "completed cash order has exactly one cash payment": """select o.id from orders o where o.status='completed' and o.payment_method='pay_on_collection'
        and (select count(*) from payments p where p.order_id=o.id and p.provider='cash_on_collection') <> 1""",
    "completed UPI order has a verified UPI payment": """select o.id from orders o where o.status='completed' and o.payment_method='admin_upi'
        and not exists (select 1 from payments p where p.order_id=o.id and p.provider='admin_upi' and p.status='paid')""",
    "paid UPI order has exactly one paid payment": """select o.id from orders o where o.payment_method='admin_upi' and o.payment_status='paid'
        and (select count(*) from payments p where p.order_id=o.id and p.provider='admin_upi' and p.status in ('paid')) <> 1""",
    "payment amount = order total": "select p.id from payments p join orders o on o.id=p.order_id where p.amount_paise <> o.total_paise",
    "cancelled paid UPI order has a refund": """select o.id from orders o where o.status='cancelled' and o.payment_method='admin_upi'
        and o.payment_status='paid' and not exists (select 1 from refunds r where r.order_id=o.id)""",
    "refund only for cancelled orders": "select r.id from refunds r join orders o on o.id=r.order_id where o.status <> 'cancelled'",
    "at most one open UPI claim per order": """select order_id from payments where provider='admin_upi' and status='pending'
        group by order_id having count(*) > 1""",
    "UTR used once": "select provider_payment_id from payments where provider='admin_upi' group by provider_payment_id having count(*) > 1",
    "reviews only on completed orders by the buyer": """select r.id from reviews r join orders o on o.id=r.order_id
        where o.status <> 'completed' or r.buyer_id <> o.buyer_id""",
    "one review per product per order": "select order_id, product_id from reviews group by 1,2 having count(*) > 1",
    "orders only from users with a phone": """select o.id from orders o join profiles p on p.id=o.buyer_id
        where p.phone is null or btrim(p.phone) = ''""",
    "cart quantities valid": "select user_id from cart_items where quantity < 1 or quantity > 99",
    "no seller paid twice for one balance": """select a.id from seller_settlements a join seller_settlements b
        on a.seller_id=b.seller_id and a.direction=b.direction and a.amount_paise=b.amount_paise and a.id<>b.id
        and abs(extract(epoch from a.created_at-b.created_at)) < 2""",
    "every order told its seller": """select o.id from orders o where not exists (select 1 from notifications n
        where n.user_id=o.seller_id and n.type='new_order' and n.data->>'order_id' = o.id::text)""",
}


def check_invariants(world) -> list[tuple[str, int, list]]:
    out = []
    for name, q in CHECKS.items():
        try:
            bad = sql(q)
        except psycopg.Error as e:
            out.append((name, -1, [str(e).splitlines()[0]]))
            continue
        out.append((name, len(bad), bad[:3]))
    # stock conservation for the seeded products (sellers never edit those)
    held = dict(sql("""select oi.product_id::text, sum(oi.quantity) from order_items oi join orders o on o.id = oi.order_id
                       where o.status <> 'cancelled' group by 1"""))
    now = dict(sql("select id::text, stock from products"))
    sold = dict(sql("""select oi.product_id::text, sum(oi.quantity) from order_items oi join orders o on o.id = oi.order_id
                       where o.status = 'completed' group by 1"""))
    sold_count = dict(sql("select id::text, sold_count from products"))
    bad_stock = [p for p, meta in world["products"].items() if now[p] + held.get(p, 0) != meta["stock0"]]
    bad_sold = [p for p in world["products"] if sold_count[p] != sold.get(p, 0)]
    out.append(("stock + reserved = starting stock", len(bad_stock), bad_stock[:3]))
    out.append(("sold count = completed quantities", len(bad_sold), bad_sold[:3]))
    # seller balance recomputed independently from orders and settlements
    rows_ = sql("""select s.user_id::text,
            coalesce((select sum(seller_earning_paise) from orders o where o.seller_id=s.user_id and o.status='completed'
                      and o.payment_method='admin_upi'), 0)
          - coalesce((select sum(commission_paise) from orders o where o.seller_id=s.user_id and o.status='completed'
                      and o.payment_method='pay_on_collection'), 0)
          - coalesce((select sum(amount_paise) from seller_settlements t where t.seller_id=s.user_id and t.direction='to_seller'), 0)
          + coalesce((select sum(amount_paise) from seller_settlements t where t.seller_id=s.user_id and t.direction='from_seller'), 0)
          from seller_profiles s""")
    return out, dict(rows_)


async def api_balances(world, expected: dict) -> list:
    async with httpx.AsyncClient(base_url=BASE, timeout=60) as c:
        r = await c.get("/admin/finance/balances", headers={"Authorization": f"Bearer {token(world['admins'][-1])}"})
        if r.status_code != 200:
            return [f"could not read balances: HTTP {r.status_code}"]
        got = {x["seller_id"]: x["balance_paise"] for x in r.json()["items"]}
    return [s for s, v in expected.items() if got.get(s, 0) != v]


# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--buyers", type=int, default=1500)
    ap.add_argument("--sellers", type=int, default=120)
    ap.add_argument("--rounds", type=int, default=3)
    ap.add_argument("--concurrency", type=int, default=48)
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--report", default="/tmp/sim-report.json")
    a = ap.parse_args()
    rng = random.Random(a.seed)
    t0 = time.perf_counter()
    print("building database…", flush=True)
    build_db()
    world = seed(a.buyers, a.sellers, rng)
    print(f"seeded {len(world['buyers'])} buyers, {len(world['sellers'])} sellers, {len(world['products'])} products", flush=True)
    api = start_api(a.workers)
    try:
        sim = Sim(world, rng, a.concurrency)
        asyncio.run(sim.run(a.rounds))
        checks, expected_bal = check_invariants(world)
        bal_mismatch = asyncio.run(api_balances(world, expected_bal))
    finally:
        api.terminate()
        api.wait(10)
    rec = sim.rec
    total = sum(rec.count.values())
    by_status = collections.Counter()
    for (_, st), n in rec.count.items():
        by_status[st] += n
    slow = sorted(((statistics.quantiles(v, n=20)[18] if len(v) >= 20 else max(v), k, len(v)) for k, v in rec.lat.items()), reverse=True)[:8]
    print(f"\n{total} requests in {time.perf_counter() - t0:.0f}s · status codes: {dict(sorted(by_status.items()))}")
    print(f"server errors (5xx): {sum(n for (_, s), n in rec.count.items() if s >= 500)}")
    for e in rec.server_errors[:10]:
        print("   ", e)
    print(f"unexpected responses: {len(rec.surprises)}")
    for s in collections.Counter((x['what'], x['route'], x['status']) for x in rec.surprises).most_common(15):
        print("   ", s)
    print("business-rule checks:")
    failed = 0
    for name, n, sample in checks:
        failed += n != 0
        print(f"   {'OK  ' if n == 0 else 'FAIL'} {name}" + (f"  ({n}: {sample})" if n else ""))
    print(f"   {'OK  ' if not bal_mismatch else 'FAIL'} seller balances in the admin portal match orders and settlements"
          + (f"  ({len(bal_mismatch)})" if bal_mismatch else ""))
    print("slowest routes (p95 ms):", [(k, round(p)) for p, k, _ in slow])
    orders = sql("select status, payment_method, count(*) from orders group by 1,2 order by 1,2")
    print("orders created:", orders)
    print("flags:", dict(rec.flags))
    json.dump({"requests": total, "status": by_status, "server_errors": rec.server_errors, "surprises": rec.surprises,
               "checks": [(n, c, [str(x) for x in s]) for n, c, s in checks], "balance_mismatch": bal_mismatch,
               "orders": orders, "p95": [(k, p) for p, k, _ in slow]}, open(a.report, "w"), default=str, indent=1)
    bad = failed or bal_mismatch or rec.server_errors or rec.surprises
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
