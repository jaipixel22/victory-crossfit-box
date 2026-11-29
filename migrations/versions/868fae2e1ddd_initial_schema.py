"""initial schema

Revision ID: 868fae2e1ddd
Revises:
Create Date: 2026-11-28 22:42:21.900777

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '868fae2e1ddd'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('plans',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('nombre', sa.String(length=100), nullable=False),
    sa.Column('precio', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('duracion_dias', sa.Integer(), nullable=False),
    sa.Column('descripcion', sa.String(length=255), nullable=True),
    sa.Column('is_active', sa.Boolean(), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_plans_id'), 'plans', ['id'], unique=False)
    op.create_table('users',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('nombre', sa.String(length=120), nullable=False),
    sa.Column('email', sa.String(length=255), nullable=False),
    sa.Column('hashed_password', sa.String(length=255), nullable=False),
    sa.Column('is_active', sa.Boolean(), nullable=False),
    sa.Column('is_admin', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_users_email'), 'users', ['email'], unique=True)
    op.create_index(op.f('ix_users_id'), 'users', ['id'], unique=False)
    op.create_table('wods',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('titulo', sa.String(length=100), nullable=False),
    sa.Column('tipo', sa.String(length=50), nullable=False),
    sa.Column('descripcion', sa.Text(), nullable=False),
    sa.Column('fecha_programada', sa.Date(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_wods_fecha_programada'), 'wods', ['fecha_programada'], unique=False)
    op.create_index(op.f('ix_wods_id'), 'wods', ['id'], unique=False)
    op.create_table('membership_payments',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('plan_id', sa.Integer(), nullable=False),
    sa.Column('monto_pagado', sa.Numeric(precision=10, scale=2), nullable=False),
    sa.Column('metodo_pago', sa.String(length=50), nullable=False),
    sa.Column('referencia', sa.String(length=100), nullable=True),
    sa.Column('estado', sa.Enum('pendiente', 'activo', 'vencido', 'rechazado', name='paymentstatus'), nullable=False),
    sa.Column('fecha_inicio', sa.Date(), nullable=False),
    sa.Column('fecha_fin', sa.Date(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.ForeignKeyConstraint(['plan_id'], ['plans.id'], ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_membership_payments_estado'), 'membership_payments', ['estado'], unique=False)
    op.create_index(op.f('ix_membership_payments_id'), 'membership_payments', ['id'], unique=False)
    op.create_index(op.f('ix_membership_payments_plan_id'), 'membership_payments', ['plan_id'], unique=False)
    op.create_index(op.f('ix_membership_payments_user_id'), 'membership_payments', ['user_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_membership_payments_user_id'), table_name='membership_payments')
    op.drop_index(op.f('ix_membership_payments_plan_id'), table_name='membership_payments')
    op.drop_index(op.f('ix_membership_payments_id'), table_name='membership_payments')
    op.drop_index(op.f('ix_membership_payments_estado'), table_name='membership_payments')
    op.drop_table('membership_payments')
    op.drop_index(op.f('ix_wods_id'), table_name='wods')
    op.drop_index(op.f('ix_wods_fecha_programada'), table_name='wods')
    op.drop_table('wods')
    op.drop_index(op.f('ix_users_id'), table_name='users')
    op.drop_index(op.f('ix_users_email'), table_name='users')
    op.drop_table('users')
    op.drop_index(op.f('ix_plans_id'), table_name='plans')
    op.drop_table('plans')
