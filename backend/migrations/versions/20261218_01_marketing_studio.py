"""Create Clarioft Marketing Studio tables.

Revision ID: 20261218_01
"""
from alembic import op

from app.marketing.database import Base
from app.marketing import models  # noqa: F401

revision = "20261218_01"
down_revision = None
branch_labels = None
depends_on = None

TABLES = [
    "marketing_campaigns",
    "marketing_posts",
    "marketing_sessions",
    "marketing_approvals",
    "marketing_connections",
    "marketing_publish_jobs",
    "marketing_audit_events",
]


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind, tables=[Base.metadata.tables[name] for name in TABLES])


def downgrade() -> None:
    bind = op.get_bind()
    Base.metadata.drop_all(bind=bind, tables=[Base.metadata.tables[name] for name in reversed(TABLES)])
