from celery import Celery
from celery.schedules import crontab
from celery.signals import setup_logging

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.modules.system import errorlog

settings = get_settings()

celery_app = Celery("escapism", broker=settings.redis_url, include=["app.workers.tasks"])
celery_app.conf.update(
    task_ignore_result=True,  # results live in the jobs table
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_time_limit=10 * 60,  # a last resort: jobs time out on their own after nine minutes
    broker_connection_retry_on_startup=True,
    # Announcing a job must fail quickly when Redis is down; the sweep will repeat it.
    task_publish_retry=False,
    broker_transport_options={"socket_connect_timeout": 2, "socket_timeout": 5},
    timezone="UTC",
    # A sweep that waited longer than its own interval is replaced by the next one.
    beat_schedule={
        "sweep-jobs": {"task": "jobs.sweep", "schedule": 60.0, "options": {"expires": 55}},
        "watch-system": {"task": "system.watch", "schedule": 300.0, "options": {"expires": 290}},
        "purge-diagnostics": {"task": "diagnostics.purge", "schedule": 86400.0},
        # Midnight in Kyiv is one of these two hours; the other run finds everything decided.
        "showcase-decide": {"task": "showcase.decide", "schedule": crontab(minute=1, hour="21,22")},
        # On Mondays in Kyiv it opens a week and decides the last one; other runs find nothing to do.
        "duels-turn-week": {"task": "duels.turn_week", "schedule": crontab(minute=2, hour="21,22")},
        "spotlight-decide": {"task": "spotlight.decide", "schedule": crontab(minute=3, hour="21,22")},
    },
)


@setup_logging.connect
def _configure(**_: object) -> None:
    configure_logging(settings.log_level)
    errorlog.install(settings.redis_url)
