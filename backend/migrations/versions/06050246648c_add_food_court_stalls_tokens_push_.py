"""add_food_court_stalls_tokens_push_incentives

Revision ID: 06050246648c
Revises: 2a40f79f8b7e
Create Date: 2026-12-14 13:42:01.330952

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '06050246648c'
down_revision = '2a40f79f8b7e'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'push_subscriptions',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('order_id', sa.Integer(), nullable=False),
        sa.Column('endpoint', sa.Text(), nullable=True),
        sa.Column('p256dh', sa.Text(), nullable=True),
        sa.Column('auth', sa.Text(), nullable=True),
        sa.Column('platform', sa.String(length=20), server_default='web', nullable=False),
        sa.Column('fcm_token', sa.Text(), nullable=True),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(['order_id'], ['orders.order_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('order_id', 'endpoint', name='uq_push_sub_order_endpoint'),
    )
    with op.batch_alter_table('push_subscriptions', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_push_subscriptions_order_id'), ['order_id'], unique=False)

    with op.batch_alter_table('cafes', schema=None) as batch_op:
        batch_op.add_column(sa.Column('outlet_type', sa.String(length=20), server_default='cafe', nullable=False))
        batch_op.add_column(sa.Column('token_prefix', sa.String(length=8), server_default='A', nullable=False))
        batch_op.add_column(sa.Column('online_incentive_type', sa.String(length=20), server_default='none', nullable=False))
        batch_op.add_column(sa.Column('online_incentive_value', sa.Numeric(precision=10, scale=2), server_default='0.00', nullable=False))
        batch_op.add_column(sa.Column('online_incentive_cap', sa.Numeric(precision=10, scale=2), nullable=True))
        batch_op.add_column(sa.Column('prioritise_paid_orders', sa.Boolean(), server_default=sa.text('true'), nullable=False))
        batch_op.create_check_constraint('ck_cafes_outlet_type', "outlet_type IN ('cafe', 'stall')")
        batch_op.create_check_constraint(
            'ck_cafes_online_incentive_type',
            "online_incentive_type IN ('none', 'percent', 'flat')",
        )

    with op.batch_alter_table('orders', schema=None) as batch_op:
        batch_op.add_column(sa.Column('token_date', sa.Date(), nullable=True))
        batch_op.add_column(sa.Column('token_no', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('token_label', sa.String(length=24), nullable=True))
        batch_op.add_column(sa.Column('pickup_code', sa.String(length=4), nullable=True))
        batch_op.add_column(sa.Column('payment_mode', sa.String(length=20), server_default='counter', nullable=False))
        batch_op.add_column(sa.Column('online_discount_amount', sa.Numeric(precision=10, scale=2), server_default='0.00', nullable=False))
        batch_op.add_column(sa.Column('ready_at', sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column('handed_over_at', sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column('handed_over_by', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('pickup_verify_attempts', sa.Integer(), server_default='0', nullable=False))
        batch_op.add_column(sa.Column('pickup_verify_locked_until', sa.DateTime(timezone=True), nullable=True))
        batch_op.create_index(batch_op.f('ix_orders_token_date'), ['token_date'], unique=False)
        batch_op.create_index(batch_op.f('ix_orders_token_label'), ['token_label'], unique=False)
        batch_op.create_unique_constraint('uq_orders_cafe_token_date_no', ['cafe_id', 'token_date', 'token_no'])
        batch_op.create_check_constraint('ck_orders_payment_mode', "payment_mode IN ('online', 'counter')")
        batch_op.create_foreign_key(
            'fk_orders_handed_over_by_users',
            'users',
            ['handed_over_by'],
            ['user_id'],
            ondelete='SET NULL',
        )

    op.execute("UPDATE cafes SET outlet_type = 'stall' WHERE food_court_id IS NOT NULL")
    op.execute("UPDATE orders SET payment_mode = 'online' WHERE payment_method = 'razorpay'")


def downgrade():
    with op.batch_alter_table('orders', schema=None) as batch_op:
        batch_op.drop_constraint('fk_orders_handed_over_by_users', type_='foreignkey')
        batch_op.drop_constraint('ck_orders_payment_mode', type_='check')
        batch_op.drop_constraint('uq_orders_cafe_token_date_no', type_='unique')
        batch_op.drop_index(batch_op.f('ix_orders_token_label'))
        batch_op.drop_index(batch_op.f('ix_orders_token_date'))
        batch_op.drop_column('pickup_verify_locked_until')
        batch_op.drop_column('pickup_verify_attempts')
        batch_op.drop_column('handed_over_by')
        batch_op.drop_column('handed_over_at')
        batch_op.drop_column('ready_at')
        batch_op.drop_column('online_discount_amount')
        batch_op.drop_column('payment_mode')
        batch_op.drop_column('pickup_code')
        batch_op.drop_column('token_label')
        batch_op.drop_column('token_no')
        batch_op.drop_column('token_date')

    with op.batch_alter_table('cafes', schema=None) as batch_op:
        batch_op.drop_constraint('ck_cafes_online_incentive_type', type_='check')
        batch_op.drop_constraint('ck_cafes_outlet_type', type_='check')
        batch_op.drop_column('prioritise_paid_orders')
        batch_op.drop_column('online_incentive_cap')
        batch_op.drop_column('online_incentive_value')
        batch_op.drop_column('online_incentive_type')
        batch_op.drop_column('token_prefix')
        batch_op.drop_column('outlet_type')

    with op.batch_alter_table('push_subscriptions', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_push_subscriptions_order_id'))

    op.drop_table('push_subscriptions')
