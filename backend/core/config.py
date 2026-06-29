import os
from decouple import config

# Explicitly load .env into os.environ to support direct os.getenv calls in other files
def _load_env_to_environ():
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    env_path = os.path.join(base_dir, ".env")
    if not os.path.exists(env_path):
        env_path = os.path.join(os.getcwd(), ".env")
    if os.path.exists(env_path):
        with open(env_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    key, val = line.split("=", 1)
                    key = key.strip()
                    val = val.strip()
                    if (val.startswith('"') and val.endswith('"')) or (val.startswith("'") and val.endswith("'")):
                        val = val[1:-1]
                    if key not in os.environ:
                        os.environ[key] = val

_load_env_to_environ()

DATABASE_URL = config("DATABASE_URL", default="postgresql+asyncpg://postgres:postgres@db:5432/lexdocx")
JWT_SECRET = config("SECRET_KEY", default="lexdocx-local-jwt-secret-key-1234567890-secure-key")
GEMINI_API_KEY = config("GEMINI_API_KEY", default="")
GROQ_API_KEY = config("GROQ_API_KEY", default="gsk_YOUR_GROQ_API_KEY_HERE")
SENDGRID_API_KEY = config("SENDGRID_API_KEY", default="")
SMTP_HOST = config("SMTP_HOST", default="smtp.gmail.com")
SMTP_PORT = config("SMTP_PORT", default=587, cast=int)
SMTP_USER = config("SMTP_USER", default="")
SMTP_PASS = config("SMTP_PASS", default="")
APP_BASE_URL = config("APP_BASE_URL", default="http://localhost:8000")
FRONTEND_BASE_URL = config("FRONTEND_BASE_URL", default="http://localhost:5173")
FIRM_NAME = config("FIRM_NAME", default="LEXDOCX")
ADMIN_EMAIL = config("ADMIN_EMAIL", default="m.thorne@lexdocx.com")
ADMIN_PASSWORD = config("ADMIN_PASSWORD", default="Password123!")

# Database Connection Pool Configuration
DB_POOL_SIZE = config("DB_POOL_SIZE", default=20, cast=int)
DB_MAX_OVERFLOW = config("DB_MAX_OVERFLOW", default=10, cast=int)
DB_POOL_RECYCLE = config("DB_POOL_RECYCLE", default=3600, cast=int)
