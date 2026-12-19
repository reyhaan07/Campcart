"""Request bodies. Every field the client can send is validated here; anything else is ignored.
Fields the client must never control (prices, totals, roles, statuses, owner ids) are absent on purpose."""
from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

PHONE = r"^\+?[0-9]{10,15}$"


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


# ---------------------------------------------------------------- profile
class ProfileUpdate(Strict):
    full_name: str | None = Field(None, min_length=2, max_length=120)
    phone: str | None = Field(None, pattern=PHONE)
    avatar_path: str | None = Field(None, max_length=200)
    accept_terms: bool | None = None


class PushTokenIn(Strict):
    token: str = Field(min_length=10, max_length=200)
    platform: Literal["ios", "android", "web"]


# ---------------------------------------------------------------- cart / wishlist
class CartItemUpdate(Strict):
    quantity: int = Field(ge=1, le=99)


class WishlistAdd(Strict):
    product_id: UUID


# ---------------------------------------------------------------- checkout
class CheckoutItem(Strict):
    product_id: UUID
    quantity: int = Field(ge=1, le=99)


class CheckoutRequest(Strict):
    idempotency_key: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    contact_name: str = Field(min_length=2, max_length=120)
    contact_phone: str = Field(pattern=PHONE)
    buyer_note: str | None = Field(None, max_length=500)
    # pay_on_collection = cash to the seller at pickup; admin_upi = pay CampCart's UPI after the seller accepts
    payment_method: Literal["pay_on_collection", "admin_upi"] = "pay_on_collection"
    # "Buy now": checkout these items instead of the cart.
    items: list[CheckoutItem] | None = Field(None, min_length=1, max_length=20)


class UpiPaymentIn(Strict):
    utr: str = Field(pattern=r"^[0-9]{12}$")          # 12-digit UPI reference number from the buyer's app
    proof_path: str | None = Field(None, max_length=300)  # optional screenshot in the payment-proofs bucket


class PaymentReview(Strict):
    action: Literal["approve", "reject"]
    reason: str | None = Field(None, max_length=500)


class RefundSent(Strict):
    reference: str = Field(min_length=4, max_length=100)


class SettlementIn(Strict):
    direction: Literal["to_seller", "from_seller"]
    amount_paise: int = Field(gt=0, le=10_000_000)
    method: Literal["upi", "cash", "bank"]
    reference: str | None = Field(None, max_length=100)
    note: str | None = Field(None, max_length=500)
    # The balance the admin was looking at. If it changed meanwhile (e.g. another admin just recorded
    # the same payment), the settlement is refused so the seller isn't paid twice.
    expected_balance_paise: int | None = None


class UpiSettingsIn(Strict):
    upi_id: str = Field(max_length=320)   # empty string turns UPI payments off
    payee_name: str = Field(min_length=2, max_length=60)


class CancelRequest(Strict):
    reason: str = Field(min_length=3, max_length=500)


class ReviewIn(Strict):
    product_id: UUID
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(None, max_length=1000)


# ---------------------------------------------------------------- seller
class SellerDocument(Strict):
    doc_type: Literal["college_id", "government_id", "other"]
    storage_path: str = Field(max_length=200)


class SellerApplication(Strict):
    store_name: str = Field(min_length=2, max_length=80)
    description: str | None = Field(None, max_length=1000)
    college_id_number: str = Field(min_length=2, max_length=40)
    department: str | None = Field(None, max_length=80)
    pickup_location: str = Field(min_length=2, max_length=200)
    payout_upi_id: str | None = Field(None, max_length=320)   # where CampCart pays the seller's UPI earnings
    accept_terms: Literal[True]
    documents: list[SellerDocument] = Field(min_length=1, max_length=4)


class SellerProfileUpdate(Strict):
    description: str | None = Field(None, max_length=1000)
    pickup_location: str | None = Field(None, min_length=2, max_length=200)
    payout_upi_id: str | None = Field(None, max_length=320)   # "" removes it


class Attribute(Strict):
    name: str = Field(min_length=1, max_length=40)
    value: str = Field(min_length=1, max_length=200)


class ProductIn(Strict):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field("", max_length=4000)
    category_id: UUID
    price_paise: int = Field(gt=0, le=100_000_000)
    discount_price_paise: int | None = Field(None, gt=0)
    stock: int = Field(ge=0, le=100_000)
    attributes: list[Attribute] = Field(default_factory=list, max_length=15)
    image_paths: list[str] = Field(default_factory=list, max_length=6)

    @model_validator(mode="after")
    def check_discount(self):
        if self.discount_price_paise is not None and self.discount_price_paise >= self.price_paise:
            raise ValueError("Discount price must be lower than the price")
        names = [a.name.lower() for a in self.attributes]
        if len(names) != len(set(names)):
            raise ValueError("Attribute names must be unique")
        return self


class ProductPatch(Strict):
    name: str | None = Field(None, min_length=2, max_length=120)
    description: str | None = Field(None, max_length=4000)
    category_id: UUID | None = None
    price_paise: int | None = Field(None, gt=0, le=100_000_000)
    discount_price_paise: int | None = Field(None, gt=0)
    clear_discount: bool = False
    stock: int | None = Field(None, ge=0, le=100_000)
    attributes: list[Attribute] | None = Field(None, max_length=15)
    image_paths: list[str] | None = Field(None, max_length=6)


class PayoutRequest(Strict):
    amount_paise: int = Field(gt=0)
    note: str | None = Field(None, max_length=300)


class OrderNote(Strict):
    note: str | None = Field(None, max_length=500)


class CompleteOrder(Strict):
    payment_received: Literal[True]


# ---------------------------------------------------------------- complaints
class ComplaintIn(Strict):
    type: Literal["order_issue", "product_report", "seller_report", "buyer_report", "payment_issue", "other"]
    order_id: UUID | None = None
    product_id: UUID | None = None
    against_user_id: UUID | None = None
    subject: str = Field(min_length=3, max_length=150)
    description: str = Field(min_length=10, max_length=4000)
    evidence_paths: list[str] = Field(default_factory=list, max_length=5)

    @model_validator(mode="after")
    def check_target(self):
        if self.type == "order_issue" and not self.order_id:
            raise ValueError("order_id is required for an order issue")
        if self.type == "product_report" and not self.product_id:
            raise ValueError("product_id is required for a product report")
        if self.type in ("seller_report", "buyer_report") and not (self.against_user_id or self.order_id):
            raise ValueError("Specify the user or the order you are reporting")
        return self


class ComplaintMessage(Strict):
    message: str = Field(min_length=1, max_length=4000)


# ---------------------------------------------------------------- admin
class ReasonIn(Strict):
    reason: str = Field(min_length=3, max_length=1000)


class ProductRejection(Strict):
    reason: str = Field(min_length=3, max_length=1000)
    required_corrections: str | None = Field(None, max_length=2000)


class FeatureIn(Strict):
    is_featured: bool


class CategoryIn(Strict):
    name: str = Field(min_length=2, max_length=60)
    slug: str | None = Field(None, pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=60)
    description: str | None = Field(None, max_length=300)
    image_path: str | None = Field(None, max_length=200)
    sort_order: int = Field(0, ge=0, le=1000)
    is_active: bool = True


class CategoryPatch(Strict):
    name: str | None = Field(None, min_length=2, max_length=60)
    description: str | None = Field(None, max_length=300)
    image_path: str | None = Field(None, max_length=200)
    sort_order: int | None = Field(None, ge=0, le=1000)
    is_active: bool | None = None


class AdminCancel(Strict):
    reason: str = Field(min_length=3, max_length=500)


class ComplaintUpdate(Strict):
    status: Literal["open", "investigating", "resolved", "rejected"] | None = None
    assign_to_me: bool | None = None
    note: str | None = Field(None, min_length=1, max_length=4000)
    note_is_internal: bool = True
    resolution: str | None = Field(None, max_length=2000)

    @model_validator(mode="after")
    def need_resolution(self):
        if self.status in ("resolved", "rejected") and not self.resolution:
            raise ValueError("A resolution summary is required to close a complaint")
        return self


class PayoutUpdate(Strict):
    status: Literal["processing", "paid", "failed", "cancelled"]
    reference: str | None = Field(None, max_length=120)
    note: str | None = Field(None, max_length=300)

    @field_validator("reference")
    @classmethod
    def strip(cls, v):
        return v or None

    @model_validator(mode="after")
    def need_reference(self):
        if self.status == "paid" and not self.reference:
            raise ValueError("A bank/UPI transaction reference is required to mark a payout paid")
        return self


class CommissionIn(Strict):
    commission_rate_bps: int = Field(ge=0, le=5000)


class NoticeIn(Strict):
    title: str = Field(min_length=2, max_length=120)
    body: str | None = Field(None, max_length=2000)


class EventIn(Strict):
    title: str = Field(min_length=2, max_length=120)
    starts_on: date
    location: str | None = Field(None, max_length=120)
