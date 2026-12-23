"""Authentication and role-based access control.

Tokens are issued by Supabase Auth. We verify the signature (JWKS for asymmetric keys, or the
legacy HS256 secret), expiry, audience and issuer. Roles and account status are then loaded from
the database on every request; role claims inside the token or anything sent by the client are
never trusted.
"""
from dataclasses import dataclass, field
from functools import lru_cache

import jwt
from fastapi import Depends, Request
from sqlalchemy.engine import Connection

from app.core.config import get_settings
from app.core.db import get_db, row, rows
from app.core.errors import AppError, forbidden


@dataclass
class CurrentUser:
    id: str
    email: str | None
    full_name: str
    roles: set[str] = field(default_factory=set)
    seller_status: str | None = None

    @property
    def is_admin(self) -> bool:
        return "admin" in self.roles

    @property
    def is_approved_seller(self) -> bool:
        return "seller" in self.roles and self.seller_status == "approved"


def _unauthorized(message: str = "Authentication required") -> AppError:
    return AppError(401, "unauthorized", message)


@lru_cache
def _jwks_client() -> jwt.PyJWKClient:
    s = get_settings()
    return jwt.PyJWKClient(f"{s.supabase_url}/auth/v1/.well-known/jwks.json", cache_keys=True, lifespan=3600)


def decode_token(token: str) -> dict:
    s = get_settings()
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError:
        raise _unauthorized("Invalid token")
    alg = header.get("alg")
    options = {"require": ["exp", "sub"]}
    issuer = f"{s.supabase_url}/auth/v1" if s.supabase_url else None
    try:
        if alg == "HS256":
            if not s.supabase_jwt_secret:
                raise _unauthorized("Invalid token")
            key = s.supabase_jwt_secret
        elif alg in ("ES256", "RS256", "EdDSA"):
            if not s.supabase_url:
                raise _unauthorized("Invalid token")
            key = _jwks_client().get_signing_key_from_jwt(token).key
        else:
            raise _unauthorized("Invalid token")
        return jwt.decode(token, key, algorithms=[alg], audience=s.jwt_audience, issuer=issuer, options=options)
    except jwt.ExpiredSignatureError:
        raise AppError(401, "token_expired", "Session expired. Please log in again")
    except jwt.PyJWTError:
        raise _unauthorized("Invalid token")


def _bearer(request: Request) -> str | None:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip() or None
    return None


def _load_user(conn: Connection, user_id: str) -> CurrentUser:
    profile = row(conn, """
        select p.id::text, p.email, p.full_name, p.status::text, p.deleted_at, s.status::text as seller_status
        from profiles p left join seller_profiles s on s.user_id = p.id
        where p.id = cast(:id as uuid)""", id=user_id)
    if not profile:
        raise _unauthorized("Account not found")
    if profile["deleted_at"]:
        raise forbidden("This account has been deleted.")
    if profile["status"] != "active":
        raise forbidden("Your account is suspended. Contact support.")
    roles = {r["role"] for r in rows(conn, "select role::text from user_roles where user_id = cast(:id as uuid)", id=user_id)}
    return CurrentUser(id=profile["id"], email=profile["email"], full_name=profile["full_name"],
                       roles=roles, seller_status=profile["seller_status"])


def get_current_user(request: Request, conn: Connection = Depends(get_db)) -> CurrentUser:
    token = _bearer(request)
    if not token:
        raise _unauthorized()
    claims = decode_token(token)
    user = _load_user(conn, claims["sub"])
    request.state.user_id = user.id
    return user


def get_optional_user(request: Request, conn: Connection = Depends(get_db)) -> CurrentUser | None:
    if not _bearer(request):
        return None
    return get_current_user(request, conn)


def require_admin(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    if not user.is_admin:
        raise forbidden("Administrator access required")
    return user


def require_seller(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    if not user.is_approved_seller:
        raise forbidden("An approved seller account is required")
    return user
