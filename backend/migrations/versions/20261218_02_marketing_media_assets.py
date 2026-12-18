"""Add persistent Canva media assets to Marketing Studio.

Revision ID: 20261218_02
"""
from alembic import op
import sqlalchemy as sa

revision = "20261218_02"
down_revision = "20261218_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "marketing_media_assets",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("post_id", sa.String(length=36), sa.ForeignKey("marketing_posts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("provider", sa.String(length=24), nullable=False, server_default="canva"),
        sa.Column("asset_type", sa.String(length=24), nullable=False),
        sa.Column("title", sa.String(length=180), nullable=False),
        sa.Column("external_asset_id", sa.String(length=180), nullable=True),
        sa.Column("share_url", sa.Text(), nullable=False),
        sa.Column("preview_url", sa.Text(), nullable=True),
        sa.Column("page_count", sa.Integer(), nullable=True),
        sa.Column("duration_seconds", sa.Integer(), nullable=True),
        sa.Column("metadata_json", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column("created_by", sa.String(length=254), nullable=False, server_default="mcp:clarioft-marketing"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_marketing_media_assets_post_id", "marketing_media_assets", ["post_id"])


def downgrade() -> None:
    op.drop_index("ix_marketing_media_assets_post_id", table_name="marketing_media_assets")
    op.drop_table("marketing_media_assets")
