from functools import lru_cache
from typing import Annotated

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: str = "development"  # development | test | production
    database_url: str
    # Supabase project URL, e.g. https://<ref>.supabase.co. Used for JWT issuer/JWKS and image URLs.
    supabase_url: str = ""
    # Only needed if the project still signs tokens with the legacy shared HS256 secret.
    supabase_jwt_secret: str = ""
    jwt_audience: str = "authenticated"
    # Comma-separated in the environment, e.g. https://admin.campcart.app,http://localhost:5173
    cors_origins: Annotated[list[str], NoDecode] = []
    rate_limit_per_minute: int = 120
    push_notifications_enabled: bool = False
    # Online payments stay disabled until a gateway is configured. See app/services/payments.py.
    payment_provider: str = ""  # "" | "razorpay"
    razorpay_key_id: str = ""        # rzp_test_... or rzp_live_... (public; sent to the checkout page)
    razorpay_key_secret: str = ""    # secret: backend only
    razorpay_webhook_secret: str = ""  # secret chosen when creating the webhook in the Razorpay dashboard
    # Public base URL of this API (used in the hosted checkout page). Falls back to the request URL.
    public_api_url: str = ""
    log_level: str = "INFO"

    @field_validator("cors_origins", mode="before")
    @classmethod
    def split_origins(cls, v):
        if isinstance(v, str):
            return [o.strip() for o in v.split(",") if o.strip()]
        return v

    @field_validator("supabase_url")
    @classmethod
    def strip_slash(cls, v: str) -> str:
        return v.rstrip("/")

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
