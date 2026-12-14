"""Cria a trilha append-only de auditoria.

Revision ID: 0003
Revises: 0002
"""

from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "auditoria_eventos",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("acao", sa.String(length=60), nullable=False),
        sa.Column("ator_id", sa.Uuid(), nullable=True),
        sa.Column("ator_perfil", sa.String(length=20), nullable=True),
        sa.Column("alvo_id", sa.Uuid(), nullable=True),
        sa.Column("detalhe", sa.String(length=500), nullable=True),
        sa.Column("ip", sa.String(length=45), nullable=True),
        sa.Column(
            "criado_em",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_auditoria_eventos_acao", "auditoria_eventos", ["acao"])
    op.create_index("ix_auditoria_eventos_ator_id", "auditoria_eventos", ["ator_id"])
    op.create_index("ix_auditoria_eventos_alvo_id", "auditoria_eventos", ["alvo_id"])
    op.create_index(
        "ix_auditoria_eventos_criado_em", "auditoria_eventos", ["criado_em"]
    )


def downgrade() -> None:
    op.drop_index("ix_auditoria_eventos_criado_em", table_name="auditoria_eventos")
    op.drop_index("ix_auditoria_eventos_alvo_id", table_name="auditoria_eventos")
    op.drop_index("ix_auditoria_eventos_ator_id", table_name="auditoria_eventos")
    op.drop_index("ix_auditoria_eventos_acao", table_name="auditoria_eventos")
    op.drop_table("auditoria_eventos")
