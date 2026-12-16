from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.engine import Connection

from app.api import admin, cart, catalog, complaints, me, orders, payments, seller
from app.core.config import get_settings
from app.core.db import get_db, scalar
from app.core.errors import install_error_handlers
from app.core.middleware import configure_logging, install_middleware


def create_app() -> FastAPI:
    s = get_settings()
    configure_logging(s.log_level)
    app = FastAPI(
        title="CampCart API",
        version="1.0.0",
        # Interactive docs are handy in development; hide them in production.
        docs_url=None if s.is_production else "/docs",
        redoc_url=None,
        openapi_url=None if s.is_production else "/openapi.json",
    )
    install_error_handlers(app)
    install_middleware(app, s.rate_limit_per_minute)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=s.cors_origins,
        allow_credentials=False,  # auth is a bearer token, not cookies, so CSRF does not apply
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
        max_age=600,
    )

    for r in (catalog.router, me.router, cart.router, orders.router, seller.router, complaints.router, admin.router, payments.router):
        app.include_router(r, prefix="/api/v1")

    @app.get("/health", tags=["health"])
    def health(conn: Connection = Depends(get_db)):
        scalar(conn, "select 1")
        return {"status": "ok", "database": "ok", "environment": s.environment}

    return app


app = create_app()
