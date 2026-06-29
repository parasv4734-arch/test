import os
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, HTTPException, Depends, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from sqlalchemy.future import select

from core.logger import setup_structured_logging
from core.security_middleware import SecurityHeadersMiddleware
from core.exceptions import CourtAPIError, FinalSyncFailure
from workers.scheduler import start_scheduler, shutdown_scheduler

# Routers
from routers.auth import router as auth_router
from routers.contracts import router as contracts_router, matters_router
from routers.templates import router as templates_router
from routers.clauses import router as clauses_router
from routers.cause_list import router as cause_list_router
from routers.diligence import router as diligence_router
from routers.legal_research import router as legal_research_router

# Initialize structured logging
setup_structured_logging()
logger = logging.getLogger("lexdocx.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # ─── STARTUP ENVIRONMENT VARIABLE VALIDATION ───
    REQUIRED_ENV_VARS = [
        "DATABASE_URL", "SECRET_KEY", "GROQ_API_KEY", "FIRM_NAME", "ADMIN_EMAIL"
    ]
    missing_vars = [v for v in REQUIRED_ENV_VARS if not os.getenv(v)]
    if missing_vars:
        logger.critical(f"Startup check failed. Missing required env vars: {', '.join(missing_vars)}")
        raise RuntimeError(f"Required environment variables missing: {', '.join(missing_vars)}")
    
    sec_key = os.getenv("SECRET_KEY", "")
    if len(sec_key) < 32 and not sec_key.startswith("lexdocx-local"):
        logger.warning("SECRET_KEY length is under 32 characters. Stronger key recommended for production.")

    # Start background scheduler
    logger.info("Starting background scheduler...")
    await start_scheduler()
    
    yield
    
    # Stop background scheduler
    logger.info("Shutting down background scheduler...")
    shutdown_scheduler()


app = FastAPI(
    title="LEXDOCX Enterprise Legal API Engine",
    description="Production-grade API backend for Legal Practice Management & Contract Lifecycle Management",
    version="1.0.0",
    lifespan=lifespan
)

# Attach Security Headers Middleware
app.add_middleware(SecurityHeadersMiddleware)

# CORS configuration
ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
]
env_origins = os.getenv("ALLOWED_ORIGINS")
if env_origins:
    ALLOWED_ORIGINS.extend([o.strip() for o in env_origins.split(",") if o.strip()])

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

# Exception Handlers
@app.exception_handler(CourtAPIError)
async def court_api_error_handler(request: Request, exc: CourtAPIError):
    logger.warning(f"CourtAPIError: {exc.detail} (Court: {exc.court_code})")
    return JSONResponse(
        status_code=status.HTTP_502_BAD_GATEWAY,
        content={"detail": exc.detail or str(exc), "court_code": exc.court_code}
    )

@app.exception_handler(FinalSyncFailure)
async def final_sync_failure_handler(request: Request, exc: FinalSyncFailure):
    logger.error(f"FinalSyncFailure: {exc.detail} (Court: {exc.court_code})")
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={"detail": exc.detail or str(exc), "courts_failed": [exc.court_code]}
    )

@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    if isinstance(exc, HTTPException):
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail}
        )
    if isinstance(exc, RequestValidationError):
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"detail": exc.errors()}
        )
    
    logger.error(f"Unhandled error on {request.method} {request.url.path}: {str(exc)}", exc_info=True)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An internal server error occurred."}
    )

app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# Include Routers
app.include_router(auth_router)
app.include_router(contracts_router)
app.include_router(templates_router)
app.include_router(clauses_router)
app.include_router(matters_router)
app.include_router(cause_list_router)
app.include_router(diligence_router)
app.include_router(legal_research_router)


@app.get("/")
async def root():
    return {
        "app": "LEXDOCX Engine",
        "status": "online",
        "version": "1.0.0",
        "docs_url": "/docs"
    }


@app.get("/health")
async def health_check():
    """Production health check verifying database connectivity."""
    db_status = "disconnected"
    try:
        from models.clm import async_session
        async with async_session() as session:
            await session.execute(select(1))
            db_status = "connected"
    except Exception as err:
        logger.error(f"Health check database ping failed: {err}")

    return {
        "status": "healthy" if db_status == "connected" else "degraded",
        "database": db_status,
        "version": "1.0.0"
    }
