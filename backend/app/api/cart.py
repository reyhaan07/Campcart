from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.engine import Connection

from app.core.db import execute, get_db, row, rows
from app.core.errors import bad_request, not_found
from app.core.security import CurrentUser, get_current_user
from app.schemas.requests import CartItemUpdate, WishlistAdd
from app.services.common import fetch_images

router = APIRouter(tags=["cart"])

# A product is purchasable only when it is approved, its seller is approved and active,
# and its category is active.
AVAILABILITY = """
  (p.status = 'approved' and s.status = 'approved' and sp.status = 'active' and c.is_active) as available
"""
JOINS = """
  join products p on p.id = x.product_id
  join seller_profiles s on s.user_id = p.seller_id
  join profiles sp on sp.id = p.seller_id
  join categories c on c.id = p.category_id
"""


def build_cart(conn: Connection, user_id: str) -> dict:
    items = rows(conn, f"""
        select x.product_id::text, x.quantity, p.name, p.price_paise, p.discount_price_paise,
               coalesce(p.discount_price_paise, p.price_paise) as unit_price_paise, p.stock,
               s.user_id::text as seller_id, s.store_name, s.pickup_location, {AVAILABILITY}
        from cart_items x {JOINS}
        where x.user_id = cast(:u as uuid) order by x.created_at""", u=user_id)
    imgs = fetch_images(conn, [i["product_id"] for i in items])
    subtotal, issues = 0, []
    for i in items:
        lst = imgs.get(i["product_id"], [])
        i["image_url"] = lst[0]["url"] if lst else None
        i["line_total_paise"] = i["unit_price_paise"] * i["quantity"]
        if not i["available"]:
            i["issue"] = "unavailable"
        elif i["stock"] == 0:
            i["issue"] = "out_of_stock"
        elif i["quantity"] > i["stock"]:
            i["issue"] = "insufficient_stock"
        else:
            i["issue"] = None
            subtotal += i["line_total_paise"]
        if i["issue"]:
            issues.append({"product_id": i["product_id"], "issue": i["issue"]})
    charges: list[dict] = []  # campus pickup: no delivery fee; the platform commission is paid by the seller
    return {"items": items, "subtotal_paise": subtotal, "charges": charges,
            "total_paise": subtotal + sum(c["amount_paise"] for c in charges),
            "can_checkout": bool(items) and not issues, "issues": issues}


def _assert_purchasable(conn: Connection, product_id: str, user: CurrentUser) -> dict:
    p = row(conn, f"""select p.id, p.stock, p.seller_id::text, {AVAILABILITY}
                     from (select cast(:pid as uuid) as product_id) x {JOINS}""", pid=product_id)
    if not p or not p["available"]:
        raise not_found("Product")
    if p["seller_id"] == user.id:
        raise bad_request("own_product", "You cannot buy your own product")
    return p


@router.get("/cart")
def get_cart(user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    return build_cart(conn, user.id)


@router.put("/cart/items/{product_id}")
def set_cart_item(product_id: UUID, body: CartItemUpdate, user: CurrentUser = Depends(get_current_user),
                  conn: Connection = Depends(get_db)):
    p = _assert_purchasable(conn, str(product_id), user)
    if p["stock"] < body.quantity:
        raise bad_request("insufficient_stock", f"Only {p['stock']} left in stock")
    execute(conn, """insert into cart_items (user_id, product_id, quantity) values (cast(:u as uuid), cast(:p as uuid), :q)
                     on conflict (user_id, product_id) do update set quantity = excluded.quantity""",
            u=user.id, p=str(product_id), q=body.quantity)
    return build_cart(conn, user.id)


@router.delete("/cart/items/{product_id}")
def remove_cart_item(product_id: UUID, user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    execute(conn, "delete from cart_items where user_id = cast(:u as uuid) and product_id = cast(:p as uuid)",
            u=user.id, p=str(product_id))
    return build_cart(conn, user.id)


@router.delete("/cart")
def clear_cart(user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    execute(conn, "delete from cart_items where user_id = cast(:u as uuid)", u=user.id)
    return build_cart(conn, user.id)


@router.get("/wishlist")
def get_wishlist(user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    items = rows(conn, f"""
        select x.product_id::text, x.created_at, p.name, p.price_paise, p.discount_price_paise,
               coalesce(p.discount_price_paise, p.price_paise) as effective_price_paise, p.stock,
               s.store_name, {AVAILABILITY}
        from wishlist_items x {JOINS}
        where x.user_id = cast(:u as uuid) order by x.created_at desc""", u=user.id)
    imgs = fetch_images(conn, [i["product_id"] for i in items])
    for i in items:
        lst = imgs.get(i["product_id"], [])
        i["image_url"] = lst[0]["url"] if lst else None
        i["in_stock"] = i["available"] and i["stock"] > 0
    return items


@router.post("/wishlist")
def add_wishlist(body: WishlistAdd, user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    _assert_purchasable(conn, str(body.product_id), user)
    execute(conn, """insert into wishlist_items (user_id, product_id) values (cast(:u as uuid), cast(:p as uuid))
                     on conflict do nothing""", u=user.id, p=str(body.product_id))
    return {"ok": True}


@router.delete("/wishlist/{product_id}")
def remove_wishlist(product_id: UUID, user: CurrentUser = Depends(get_current_user), conn: Connection = Depends(get_db)):
    execute(conn, "delete from wishlist_items where user_id = cast(:u as uuid) and product_id = cast(:p as uuid)",
            u=user.id, p=str(product_id))
    return {"ok": True}
