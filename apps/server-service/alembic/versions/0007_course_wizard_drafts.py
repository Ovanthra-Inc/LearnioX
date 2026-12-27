"""Persist educator course wizard drafts with tenant and owner isolation."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision = "0007_course_wizard_drafts"
down_revision = "0006_consolidate_indexes"


def upgrade():
    op.create_table(
        "course_wizard_drafts",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("institution_id", UUID(as_uuid=True), sa.ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_by", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("draft_data", JSONB, nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("institution_id", "created_by", name="uq_course_wizard_draft_owner"),
    )
    op.create_index("ix_course_wizard_drafts_institution_id", "course_wizard_drafts", ["institution_id"])


def downgrade():
    op.drop_index("ix_course_wizard_drafts_institution_id", table_name="course_wizard_drafts")
    op.drop_table("course_wizard_drafts")
