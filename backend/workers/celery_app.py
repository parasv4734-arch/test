"""
Celery application factory for the Court Intelligence Pipeline.

Queues:
  downloads   – Playwright/HTTP fetching (low concurrency, IO-bound)
  processing  – OCR + normalisation (CPU-bound)
  ai          – Groq API calls (IO-bound, rate-limited)
  notifications – email / push (IO-bound)
  default     – anything else
"""

import os
from celery import Celery
from kombu import Queue, Exchange

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")

# ── Celery app ────────────────────────────────────────────────────────────────
celery_app = Celery(
    "court_intelligence",
    broker=REDIS_URL,
    backend=REDIS_URL,
    include=[
        "workers.court_tasks",
    ]
)

# ── Exchanges ─────────────────────────────────────────────────────────────────
default_exchange = Exchange("default", type="direct")
court_exchange = Exchange("court", type="direct")

# ── Queues ────────────────────────────────────────────────────────────────────
celery_app.conf.task_queues = (
    Queue("default", default_exchange, routing_key="default"),
    Queue("downloads", court_exchange, routing_key="downloads"),
    Queue("processing", court_exchange, routing_key="processing"),
    Queue("ai", court_exchange, routing_key="ai"),
    Queue("notifications", court_exchange, routing_key="notifications"),
)

celery_app.conf.task_default_queue = "default"
celery_app.conf.task_default_exchange = "default"
celery_app.conf.task_default_routing_key = "default"

# ── Task routing ──────────────────────────────────────────────────────────────
celery_app.conf.task_routes = {
    "workers.court_tasks.download_court_file": {
        "queue": "downloads",
        "routing_key": "downloads",
    },
    "workers.court_tasks.process_downloaded_file": {
        "queue": "processing",
        "routing_key": "processing",
    },
    "workers.court_tasks.run_ai_extraction": {
        "queue": "ai",
        "routing_key": "ai",
    },
    "workers.court_tasks.generate_case_intelligence_task": {
        "queue": "ai",
        "routing_key": "ai",
    },
    "workers.court_tasks.send_hearing_alerts": {
        "queue": "notifications",
        "routing_key": "notifications",
    },
    "workers.court_tasks.sync_court_cause_list": {
        "queue": "downloads",
        "routing_key": "downloads",
    },
}

# ── Serialisation ─────────────────────────────────────────────────────────────
celery_app.conf.task_serializer = "json"
celery_app.conf.result_serializer = "json"
celery_app.conf.accept_content = ["json"]

# ── Time limits ───────────────────────────────────────────────────────────────
celery_app.conf.task_time_limit = 600          # hard kill at 10 min
celery_app.conf.task_soft_time_limit = 540     # SoftTimeLimitExceeded at 9 min
celery_app.conf.task_acks_late = True          # re-queue on worker crash
celery_app.conf.worker_prefetch_multiplier = 1 # fair dispatch

# ── Retry defaults ────────────────────────────────────────────────────────────
celery_app.conf.task_max_retries = 3

# ── Beat schedule ─────────────────────────────────────────────────────────────
# (Detailed schedule also added to scheduler.py; Celery Beat is an alternative)
celery_app.conf.beat_schedule = {
    "sync-all-courts-daily-6am": {
        "task": "workers.court_tasks.sync_all_courts",
        "schedule": "0 6 * * *",   # cron; requires celery[beat]
    },
    "send-hearing-alerts-daily-7am": {
        "task": "workers.court_tasks.send_hearing_alerts",
        "schedule": "0 7 * * *",
    },
}

celery_app.conf.timezone = "Asia/Kolkata"
