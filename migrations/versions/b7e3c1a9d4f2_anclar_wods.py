"""anclar wods

Revision ID: b7e3c1a9d4f2
Revises: 868fae2e1ddd
Create Date: 2026-11-29 20:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b7e3c1a9d4f2'
down_revision: Union[str, None] = '868fae2e1ddd'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('wods') as batch_op:
        batch_op.add_column(
            sa.Column('is_pinned', sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch_op.create_index('ix_wods_is_pinned', ['is_pinned'], unique=False)
        batch_op.alter_column('is_pinned', server_default=None)


def downgrade() -> None:
    with op.batch_alter_table('wods') as batch_op:
        batch_op.drop_index('ix_wods_is_pinned')
        batch_op.drop_column('is_pinned')
