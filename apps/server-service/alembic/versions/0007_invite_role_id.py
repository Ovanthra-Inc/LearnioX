"""Add nullable role_id foreign key to institution_invites."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0007_invite_role_id"
down_revision = "0007_course_wizard_drafts"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("SET lock_timeout = '3s'")
    op.execute("SET statement_timeout = '30s'")
    op.add_column(
        "institution_invites",
        sa.Column("role_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_institution_invites_role_id",
        "institution_invites",
        "roles",
        ["role_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade():
    op.drop_constraint("fk_institution_invites_role_id", "institution_invites", type_="foreignkey")
    op.drop_column("institution_invites", "role_id")
