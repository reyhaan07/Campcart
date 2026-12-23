"""Deleting an account on the person's request (Privacy Policy: "Delete your account").

The account can't simply be removed: orders, payments, settlements and complaints point at it and must stay
for accounts and disputes. So the person's own data is deleted, their name and contact details are removed
from the records we keep, and their sign-in is wiped and locked. Their files in storage (profile photo,
product photos, college ID) are returned so the admin portal can remove them with the admin's own session;
the database cannot delete storage files directly."""
from sqlalchemy.engine import Connection

from app.core.db import execute, row, rows, scalar
from app.core.errors import conflict, not_found
from app.services import payments as pay_svc

DELETED_NAME = "Deleted user"
OPEN_ORDER_STATES = ("pending", "confirmed", "ready_for_collection")


def deletion_blockers(conn: Connection, uid: str) -> list[str]:
    """Reasons the account can't be deleted yet (empty when it can)."""
    blockers = []
    if scalar(conn, "select exists(select 1 from user_roles where user_id = cast(:u as uuid) and role = 'admin')", u=uid):
        blockers.append("This is an admin account. Remove its admin access first.")
    open_orders = scalar(conn, """select count(*) from orders where (buyer_id = cast(:u as uuid) or seller_id = cast(:u as uuid))
                                  and status::text = any(:s)""", u=uid, s=list(OPEN_ORDER_STATES))
    if open_orders:
        blockers.append(f"{open_orders} open order{'s' if open_orders != 1 else ''} must be completed or cancelled first.")
    if scalar(conn, "select exists(select 1 from seller_profiles where user_id = cast(:u as uuid))", u=uid):
        balance = pay_svc.seller_balance(conn, uid)["balance_paise"]
        if balance:
            who = "CampCart owes this seller" if balance > 0 else "This seller owes CampCart"
            blockers.append(f"{who} ₹{abs(balance) / 100:,.2f}. Settle the balance first (Finance).")
    return blockers


def delete_account(conn: Connection, uid: str) -> dict:
    """Delete or anonymise everything personal about one account. Runs in the caller's transaction."""
    p = row(conn, "select id::text, deleted_at from profiles where id = cast(:u as uuid) for update", u=uid)
    if not p:
        raise not_found("User")
    if p["deleted_at"]:
        raise conflict("already_deleted", "This account has already been deleted.")
    if scalar(conn, "select exists(select 1 from seller_profiles where user_id = cast(:u as uuid))", u=uid):
        # Lock the seller row as settlements do, so a payment can't be recorded while we check the balance.
        execute(conn, "select 1 from seller_profiles where user_id = cast(:u as uuid) for update", u=uid)
    blockers = deletion_blockers(conn, uid)
    if blockers:
        raise conflict("cannot_delete_yet", " ".join(blockers))

    files = {
        "avatars": [r["p"] for r in rows(conn, "select avatar_path as p from profiles where id = cast(:u as uuid) and avatar_path is not null", u=uid)],
        "seller-documents": [r["p"] for r in rows(conn, "select storage_path as p from seller_verification_documents where seller_id = cast(:u as uuid)", u=uid)],
        "product-images": [r["p"] for r in rows(conn, """select i.storage_path as p from product_images i join products pr on pr.id = i.product_id
                                                         where pr.seller_id = cast(:u as uuid)""", u=uid)],
    }

    # What belongs only to the person: deleted.
    for table in ("cart_items", "wishlist_items", "notifications", "push_tokens"):
        execute(conn, f"delete from {table} where user_id = cast(:u as uuid)", u=uid)
    execute(conn, "delete from seller_verification_documents where seller_id = cast(:u as uuid)", u=uid)
    execute(conn, "delete from product_images where product_id in (select id from products where seller_id = cast(:u as uuid))", u=uid)
    execute(conn, "delete from user_roles where user_id = cast(:u as uuid) and role <> 'buyer'", u=uid)

    # Records kept for accounts and disputes: name and contact details removed.
    execute(conn, """update orders set contact_name = :n, contact_phone = 'removed', buyer_note = null
                     where buyer_id = cast(:u as uuid)""", n=DELETED_NAME, u=uid)
    execute(conn, "update products set status = 'inactive' where seller_id = cast(:u as uuid)", u=uid)
    execute(conn, """update seller_profiles set store_name = 'Deleted seller ' || left(user_id::text, 8), description = null,
                       college_id_number = 'removed', department = null, pickup_location = 'removed',
                       payout_upi_id = null, status = 'suspended', rejection_reason = null
                     where user_id = cast(:u as uuid)""", u=uid)
    execute(conn, """update profiles set full_name = :n, email = null, phone = null, avatar_path = null,
                       status = 'suspended', suspended_reason = 'Account deleted at the user''s request', deleted_at = now()
                     where id = cast(:u as uuid)""", n=DELETED_NAME, u=uid)

    # Sign-in: identities (Google link), sessions and pending email links go; the user row is kept only
    # because the records above point at it, with its email replaced and sign-in banned.
    for table in ("identities", "sessions", "one_time_tokens"):
        if scalar(conn, f"select to_regclass('auth.{table}') is not null"):
            execute(conn, f"delete from auth.{table} where user_id = cast(:u as uuid)", u=uid)
    execute(conn, """update auth.users set email = 'deleted+' || id::text || '@campcart.invalid', phone = null,
                       encrypted_password = null, raw_user_meta_data = '{}'::jsonb,
                       banned_until = 'infinity', deleted_at = now()
                     where id = cast(:u as uuid)""", u=uid)
    return {"deleted": True, "files": {b: paths for b, paths in files.items() if paths}}
