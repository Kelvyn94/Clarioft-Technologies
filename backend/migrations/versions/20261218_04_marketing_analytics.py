"""Add isolated marketing analytics import and metric records."""
from alembic import op
import sqlalchemy as sa

revision = "20261218_04"
down_revision = "20261218_03"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "marketing_metric_imports",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("source", sa.String(40), nullable=False),
        sa.Column("file_checksum", sa.String(64), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="completed"),
        sa.Column("total_rows", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("accepted_rows", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("rejected_rows", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("imported_by", sa.String(254), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_marketing_metric_imports_file_checksum", "marketing_metric_imports", ["file_checksum"])
    op.create_table(
        "marketing_post_metrics",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("import_id", sa.String(36), sa.ForeignKey("marketing_metric_imports.id", ondelete="CASCADE"), nullable=False),
        sa.Column("post_id", sa.String(36), sa.ForeignKey("marketing_posts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("platform", sa.String(24), nullable=False),
        sa.Column("metric_name", sa.String(40), nullable=False),
        sa.Column("metric_value", sa.Integer(), nullable=False),
        sa.Column("reporting_date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source", sa.String(40), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("metric_value >= 0", name="ck_marketing_post_metrics_nonnegative"),
    )
    op.create_index("ix_marketing_post_metrics_import_id", "marketing_post_metrics", ["import_id"])
    op.create_index("ix_marketing_post_metrics_post_id", "marketing_post_metrics", ["post_id"])


def downgrade() -> None:
    connection = op.get_bind()
    metrics_exist = connection.execute(
        sa.text("SELECT EXISTS (SELECT 1 FROM marketing_post_metrics)")
    ).scalar()
    imports_exist = connection.execute(
        sa.text("SELECT EXISTS (SELECT 1 FROM marketing_metric_imports)")
    ).scalar()
    if metrics_exist or imports_exist:
        raise RuntimeError(
            "Refusing to drop marketing analytics tables while records exist. "
            "Export and intentionally clear analytics data before retrying downgrade."
        )

    op.drop_index("ix_marketing_post_metrics_post_id", table_name="marketing_post_metrics")
    op.drop_index("ix_marketing_post_metrics_import_id", table_name="marketing_post_metrics")
    op.drop_table("marketing_post_metrics")
    op.drop_index("ix_marketing_metric_imports_file_checksum", table_name="marketing_metric_imports")
    op.drop_table("marketing_metric_imports")
