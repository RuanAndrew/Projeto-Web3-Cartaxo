"""Remove a coluna permissao_especial (perfis ADMIN e ATENDENTE são separados).

Revision ID: 0002
Revises: 0001
"""

from alembic import op
import sqlalchemy as sa

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_column("usuarios", "permissao_especial")


def downgrade() -> None:
    op.add_column(
        "usuarios",
        sa.Column(
            "permissao_especial",
            sa.Boolean(),
            server_default="false",
            nullable=False,
        ),
    )
