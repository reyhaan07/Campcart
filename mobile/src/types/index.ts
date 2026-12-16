export interface Paged<T> { items: T[]; page: number; page_size: number; total: number; pages: number }

export interface ProductCard {
  id: string; name: string; price_paise: number; discount_price_paise: number | null; effective_price_paise: number;
  stock: number; in_stock: boolean; sold_count: number; is_featured: boolean; category_id: string; category_name: string;
  seller_id: string; store_name: string; rating_avg: number | null; rating_count: number; image_url: string | null;
}

export interface ProductDetail extends ProductCard {
  description: string;
  images: { url: string | null; path: string }[];
  attributes: { name: string; value: string }[];
  seller: { id: string; store_name: string; description: string | null; pickup_location: string; completed_orders: number };
  reviews: { id: string; rating: number; comment: string | null; created_at: string; buyer_name: string }[];
}

export interface Category { id: string; name: string; slug: string; description: string | null; image_url: string | null; product_count: number }

export interface Me {
  id: string; full_name: string; email: string; phone: string | null; avatar_url: string | null; status: string;
  accepted_terms_at: string | null; roles: string[]; unread_notifications: number; cart_count: number;
  seller: { store_name: string; status: string; rejection_reason: string | null; pickup_location: string } | null;
}

export interface CartItem {
  product_id: string; quantity: number; name: string; unit_price_paise: number; price_paise: number; discount_price_paise: number | null;
  stock: number; store_name: string; pickup_location: string; available: boolean; image_url: string | null;
  line_total_paise: number; issue: "unavailable" | "out_of_stock" | "insufficient_stock" | null;
}
export interface Cart { items: CartItem[]; subtotal_paise: number; total_paise: number; charges: { label: string; amount_paise: number }[]; can_checkout: boolean }

export type OrderStatus = "pending" | "confirmed" | "ready_for_collection" | "completed" | "cancelled";

export interface OrderSummary {
  id: string; order_number: string; status: OrderStatus; payment_method: string; payment_status: string; total_paise: number;
  created_at: string; store_name: string; item_count: number; contact_name: string; seller_earning_paise?: number;
}

export interface OrderDetail extends OrderSummary {
  subtotal_paise: number; contact_phone: string; buyer_note: string | null; pickup_location: string; cancel_reason: string | null;
  buyer_id: string; seller_id: string;
  items: { product_id: string; product_name: string; unit_price_paise: number; quantity: number; line_total_paise: number; image_url: string | null }[];
  history: { from_status: string | null; to_status: string; note: string | null; created_at: string }[];
  payments: { id: string; provider: string; reference: string | null; amount_paise: number; status: string; failure_reason: string | null; verified_at: string | null }[];
  refunds?: { amount_paise: number; status: string; reason: string; reference: string | null }[];
  /** Present when the buyer has to pay CampCart's UPI now (after the seller accepted). */
  upi_payment?: { upi_id: string; payee_name: string; amount_paise: number; note: string; uri: string; qr: string } | null;
  /** Latest UPI payment the buyer reported for this order. */
  upi_claim?: { utr: string; status: string; failure_reason: string | null; created_at: string } | null;
  can_cancel?: boolean; reviewed_product_ids?: string[]; allowed_actions?: string[];
  commission_paise?: number; commission_rate_bps?: number;
}

export interface Notification { id: string; type: string; title: string; body: string; data: Record<string, string>; read_at: string | null; created_at: string }

export interface SellerProduct {
  id: string; name: string; description: string; category_id: string; category_name: string; price_paise: number;
  discount_price_paise: number | null; stock: number; status: string; rejection_reason: string | null; required_corrections: string | null;
  reviewed_at: string | null; submitted_at: string | null; sold_count: number; image_url?: string | null;
  images: { url: string | null; path: string }[]; attributes: { name: string; value: string }[];
  history: { from_status: string | null; to_status: string; reason: string | null; created_at: string }[];
}
