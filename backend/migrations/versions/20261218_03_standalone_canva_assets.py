"""Allow standalone Canva assets without editable design URLs.

Revision ID: 20261218_03
"""
from alembic import op
import sqlalchemy as sa

revision = "20261218_03"
down_revision = "20261218_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "marketing_media_assets",
        "share_url",
        existing_type=sa.Text(),
        nullable=True,
    )


def downgrade() -> None:
    op.execute(
        "DELETE FROM marketing_media_assets WHERE share_url IS NULL"
    )
    op.alter_column(
        "marketing_media_assets",
        "share_url",
        existing_type=sa.Text(),
        nullable=False,
    )
