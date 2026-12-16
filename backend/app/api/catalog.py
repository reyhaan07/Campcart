"""Public catalogue. Only approved products of approved, active sellers in active categories are visible."""
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.engine import Connection

from app.core.db import get_db, row, rows, scalar
from app.core.errors import not_found
from app.core.security import CurrentUser, get_optional_user
from app.services.payments import upi_settings
from app.services.common import Page, fetch_images, page_params, public_url, sort_clause

router = APIRouter(prefix="/catalog", tags=["catalog"])

PUBLIC_FROM = """
  from products p
  join seller_profiles s on s.user_id = p.seller_id and s.status = 'approved'
  join profiles sp on sp.id = p.seller_id and sp.status = 'active'
  join categories c on c.id = p.category_id and c.is_active
  left join lateral (select round(avg(rating)::numeric, 1) as rating_avg, count(*) as rating_count
                     from reviews r where r.product_id = p.id) rv on true
  where p.status = 'approved'
"""

CARD_COLUMNS = """
  p.id::text, p.name, p.price_paise, p.discount_price_paise,
  coalesce(p.discount_price_paise, p.price_paise) as effective_price_paise,
  p.stock, p.stock > 0 as in_stock, p.sold_count, p.is_featured, p.created_at,
  c.id::text as category_id, c.name as category_name,
  s.user_id::text as seller_id, s.store_name,
  rv.rating_avg, rv.rating_count
"""

SORTS = {
    "newest": "p.created_at desc",
    "price_asc": "coalesce(p.discount_price_paise, p.price_paise) asc, p.created_at desc",
    "price_desc": "coalesce(p.discount_price_paise, p.price_paise) desc, p.created_at desc",
    "popular": "p.sold_count desc, p.created_at desc",
    "rating": "rv.rating_avg desc nulls last, p.created_at desc",
}


def attach_images(conn: Connection, items: list[dict]) -> list[dict]:
    imgs = fetch_images(conn, [i["id"] for i in items])
    for i in items:
        lst = imgs.get(i["id"], [])
        i["image_url"] = lst[0]["url"] if lst else None
        i["image_path"] = lst[0]["path"] if lst else None
        i["rating_avg"] = float(i["rating_avg"]) if i.get("rating_avg") is not None else None
    return items


def query_cards(conn: Connection, extra_where: str = "", order: str = SORTS["newest"],
                limit: int = 10, offset: int = 0, **params) -> list[dict]:
    items = rows(conn, f"select {CARD_COLUMNS} {PUBLIC_FROM} {extra_where} order by {order} limit :lim offset :off",
                 lim=limit, off=offset, **params)
    return attach_images(conn, items)


@router.get("/categories")
def categories(conn: Connection = Depends(get_db)):
    cats = rows(conn, """
        select c.id::text, c.name, c.slug, c.description, c.image_path,
               (select count(*) from products p join seller_profiles s on s.user_id = p.seller_id and s.status = 'approved'
                where p.category_id = c.id and p.status = 'approved') as product_count
        from categories c where c.is_active order by c.sort_order, c.name""")
    for c in cats:
        c["image_url"] = public_url("category-images", c.pop("image_path"))
    return cats


@router.get("/products")
def list_products(
    q: str | None = Query(None, max_length=100),
    category_id: UUID | None = None,
    seller_id: UUID | None = None,
    min_price_paise: int | None = Query(None, ge=0),
    max_price_paise: int | None = Query(None, ge=0),
    in_stock: bool | None = None,
    on_offer: bool | None = None,
    sort: Literal["newest", "price_asc", "price_desc", "popular", "rating", "relevance"] = "newest",
    pg: Page = Depends(page_params),
    conn: Connection = Depends(get_db),
):
    where, params = [], {}
    order = sort_clause(sort, SORTS, "newest")
    if q:
        where.append("and (p.search_vector @@ websearch_to_tsquery('simple', :q) or p.name ilike :like)")
        params.update(q=q, like=f"%{q.replace('%', '').replace('_', '')}%")
        if sort == "relevance":
            order = "ts_rank(p.search_vector, websearch_to_tsquery('simple', :q)) desc, p.created_at desc"
    if category_id:
        where.append("and p.category_id = cast(:cat as uuid)"); params["cat"] = str(category_id)
    if seller_id:
        where.append("and p.seller_id = cast(:sid as uuid)"); params["sid"] = str(seller_id)
    if min_price_paise is not None:
        where.append("and coalesce(p.discount_price_paise, p.price_paise) >= :minp"); params["minp"] = min_price_paise
    if max_price_paise is not None:
        where.append("and coalesce(p.discount_price_paise, p.price_paise) <= :maxp"); params["maxp"] = max_price_paise
    if in_stock:
        where.append("and p.stock > 0")
    if on_offer:
        where.append("and p.discount_price_paise is not null")
    w = " ".join(where)
    total = scalar(conn, f"select count(*) {PUBLIC_FROM} {w}", **params)
    items = query_cards(conn, w, order, pg.page_size, pg.offset, **params)
    return pg.wrap(items, total)


@router.get("/home")
def home(user: CurrentUser | None = Depends(get_optional_user), conn: Connection = Depends(get_db)):
    recommended: list[dict] = []
    if user:
        # Products from categories the buyer has ordered from or wishlisted, excluding what they already bought.
        recommended = query_cards(conn, """
            and p.category_id in (
                select pr.category_id from order_items oi join orders o on o.id = oi.order_id
                join products pr on pr.id = oi.product_id where o.buyer_id = cast(:uid as uuid)
                union select pr.category_id from wishlist_items w join products pr on pr.id = w.product_id
                where w.user_id = cast(:uid as uuid))
            and p.seller_id <> cast(:uid as uuid)
            and not exists (select 1 from order_items oi join orders o on o.id = oi.order_id
                            where oi.product_id = p.id and o.buyer_id = cast(:uid as uuid))""",
            SORTS["rating"], 10, uid=user.id)
    if not recommended:
        recommended = query_cards(conn, "", SORTS["rating"], 10)
    return {
        "featured": query_cards(conn, "and p.is_featured", SORTS["newest"], 10),
        "recent": query_cards(conn, "", SORTS["newest"], 10),
        "popular": query_cards(conn, "and p.sold_count > 0", SORTS["popular"], 10),
        "offers": query_cards(conn, "and p.discount_price_paise is not null", SORTS["newest"], 10),
        "recommended": recommended,
        "categories": categories(conn),
    }


@router.get("/products/{product_id}")
def product_detail(product_id: UUID, conn: Connection = Depends(get_db)):
    items = query_cards(conn, "and p.id = cast(:pid as uuid)", SORTS["newest"], 1, pid=str(product_id))
    if not items:
        raise not_found("Product")
    p = items[0]
    p["description"] = scalar(conn, "select description from products where id = cast(:id as uuid)", id=p["id"])
    p["images"] = fetch_images(conn, [p["id"]]).get(p["id"], [])
    p["attributes"] = rows(conn, "select name, value from product_attributes where product_id = cast(:id as uuid) order by name", id=p["id"])
    p["seller"] = row(conn, """select s.user_id::text as id, s.store_name, s.description, s.pickup_location, s.created_at,
                                (select count(*) from orders o where o.seller_id = s.user_id and o.status = 'completed') as completed_orders
                               from seller_profiles s where s.user_id = cast(:sid as uuid)""", sid=p["seller_id"])
    p["reviews"] = rows(conn, """select r.id::text, r.rating, r.comment, r.created_at, pr.full_name as buyer_name
                                 from reviews r join profiles pr on pr.id = r.buyer_id
                                 where r.product_id = cast(:id as uuid) order by r.created_at desc limit 20""", id=p["id"])
    return p


@router.get("/sellers/{seller_id}")
def seller_store(seller_id: UUID, conn: Connection = Depends(get_db)):
    s = row(conn, """select s.user_id::text as id, s.store_name, s.description, s.pickup_location, s.created_at
                     from seller_profiles s join profiles p on p.id = s.user_id
                     where s.user_id = cast(:id as uuid) and s.status = 'approved' and p.status = 'active'""", id=str(seller_id))
    if not s:
        raise not_found("Seller")
    s["products"] = query_cards(conn, "and p.seller_id = cast(:sid as uuid)", SORTS["newest"], 50, sid=s["id"])
    return s


@router.get("/sellers")
def search_sellers(q: str = Query(min_length=1, max_length=80), conn: Connection = Depends(get_db)):
    return rows(conn, """select s.user_id::text as id, s.store_name, s.description
                         from seller_profiles s join profiles p on p.id = s.user_id
                         where s.status = 'approved' and p.status = 'active' and s.store_name ilike :like
                         order by s.store_name limit 20""", like=f"%{q.replace('%', '').replace('_', '')}%")


@router.get("/payment-options")
def payment_options(conn: Connection = Depends(get_db)):
    """Which ways to pay the app should offer. The UPI ID itself is shown only on an order that is due."""
    return {"cash": True, "admin_upi": upi_settings(conn)["enabled"]}
