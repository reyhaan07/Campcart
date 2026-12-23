"""Test harness.

Builds a throwaway Postgres database from the real migrations (plus a small stub of Supabase's
auth schema), then drives the API through FastAPI's TestClient with real signed JWTs.

Needs a local Postgres. Configure with TEST_PG_ADMIN_URL (default: postgres on /tmp:5433).
"""
import os
import pathlib
import time
import uuid

import psycopg
import pytest

ROOT = pathlib.Path(__file__).resolve().parents[2]
ADMIN_URL = os.environ.get("TEST_PG_ADMIN_URL", "postgresql://postgres@/postgres?host=/tmp&port=5433")
DB_NAME = "campcart_pytest"
DB_URL = ADMIN_URL.replace("/postgres?", f"/{DB_NAME}?")
JWT_SECRET = "test-secret-at-least-32-characters-long!!"
SUPABASE_URL = "https://test-project.supabase.co"

os.environ.update(
    DATABASE_URL=DB_URL, SUPABASE_URL=SUPABASE_URL, SUPABASE_JWT_SECRET=JWT_SECRET,
    ENVIRONMENT="test", RATE_LIMIT_PER_MINUTE="100000", CORS_ORIGINS="http://localhost:5173", LOG_LEVEL="WARNING",
)

MIGRATIONS = [ROOT / "supabase/tests/supabase_stub.sql",
              ROOT / "supabase/migrations/20261215000100_core_schema.sql",
              ROOT / "supabase/migrations/20261215000200_rls_policies.sql",
              ROOT / "supabase/migrations/20261215000400_rls_hardening.sql",
              ROOT / "supabase/migrations/20261216000100_admin_upi_flow.sql",
              ROOT / "supabase/migrations/20261216000200_seller_payout_upi.sql",
              ROOT / "supabase/migrations/20261216000300_campus_notices_events.sql",
              ROOT / "supabase/migrations/20261223000100_account_deletion.sql",
              ROOT / "supabase/migrations/20261223000300_push_outbox.sql"]


def _build_db():
    with psycopg.connect(ADMIN_URL, autocommit=True) as c:
        c.execute(f"drop database if exists {DB_NAME} with (force)")
        c.execute(f"create database {DB_NAME}")
    with psycopg.connect(DB_URL, autocommit=True) as c:
        for f in MIGRATIONS:
            c.execute(f.read_text())


_build_db()

import jwt  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core import middleware  # noqa: E402
from app.main import app  # noqa: E402

middleware.STRICT_PATHS.clear()  # per-endpoint limits are tested separately


def sql(query: str, *params):
    with psycopg.connect(DB_URL, autocommit=True) as c:
        cur = c.execute(query, params)
        return cur.fetchall() if cur.description else None


def token_for(user_id: str, expires_in: int = 3600, secret: str = JWT_SECRET, **extra) -> str:
    now = int(time.time())
    claims = {"sub": user_id, "aud": "authenticated", "role": "authenticated", "iss": f"{SUPABASE_URL}/auth/v1",
              "iat": now, "exp": now + expires_in, **extra}
    return jwt.encode(claims, secret, algorithm="HS256")


class Actor:
    """A user plus an authenticated client."""

    def __init__(self, client: TestClient, user_id: str, email: str):
        self.id, self.email, self._client = user_id, email, client
        self.headers = {"Authorization": f"Bearer {token_for(user_id)}"}

    def get(self, url, **kw): return self._client.get(url, headers=self.headers, **kw)
    def post(self, url, **kw): return self._client.post(url, headers=self.headers, **kw)
    def put(self, url, **kw): return self._client.put(url, headers=self.headers, **kw)
    def patch(self, url, **kw): return self._client.patch(url, headers=self.headers, **kw)
    def delete(self, url, **kw): return self._client.delete(url, headers=self.headers, **kw)


@pytest.fixture(scope="session")
def client():
    return TestClient(app)


@pytest.fixture
def make_user(client):
    def _make(name="Test User", phone="9876543210", role=None):
        email = f"{uuid.uuid4().hex[:10]}@example.com"
        uid = sql("""insert into auth.users (email, raw_user_meta_data)
                     values (%s, jsonb_build_object('full_name', %s::text, 'phone', %s::text, 'accepted_terms', 'true'))
                     returning id::text""", email, name, phone)[0][0]
        if role == "admin":
            sql("insert into user_roles (user_id, role) values (%s, 'admin')", uid)
        return Actor(client, uid, email)
    return _make


@pytest.fixture
def make_seller(make_user):
    def _make(status="approved", store=None):
        u = make_user(name="Seller Person")
        sql("""insert into seller_profiles (user_id, store_name, college_id_number, pickup_location, status, accepted_terms_at)
               values (%s, %s, 'SJCE123', 'Main Block Gate', %s, now())""", u.id, store or f"Store {u.id[:8]}", status)
        if status == "approved":
            sql("insert into user_roles (user_id, role) values (%s, 'seller')", u.id)
        return u
    return _make


@pytest.fixture
def category():
    slug = f"cat-{uuid.uuid4().hex[:8]}"
    return sql("insert into categories (name, slug) values (%s, %s) returning id::text", slug.title(), slug)[0][0]


@pytest.fixture
def make_product(category):
    def _make(seller, price=10000, stock=5, status="approved", discount=None, cat=None):
        pid = sql("""insert into products (seller_id, category_id, name, description, price_paise, discount_price_paise, stock, status)
                     values (%s, %s, %s, 'A perfectly fine product description', %s, %s, %s, %s) returning id::text""",
                  seller.id, cat or category, f"Product {uuid.uuid4().hex[:6]}", price, discount, stock, status)[0][0]
        sql("insert into product_images (product_id, storage_path, position) values (%s, %s, 0)", pid, f"{seller.id}/img-{pid[:8]}.jpg")
        return pid
    return _make


@pytest.fixture
def admin(make_user):
    return make_user(name="Admin Person", role="admin")


def checkout_body(**kw):
    body = {"idempotency_key": uuid.uuid4().hex, "contact_name": "Buyer Person", "contact_phone": "9876543210"}
    body.update(kw)
    return body
