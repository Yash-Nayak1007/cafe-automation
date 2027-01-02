"""per_cafe_gateway_and_subscription_billing

Revision ID: 9c4d1e7a8b20
Revises: 06050246648c
Create Date: 2027-01-02 13:50:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '9c4d1e7a8b20'
down_revision = '06050246648c'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'cafe_payment_gateways',
        sa.Column('gateway_id', sa.Integer(), nullable=False),
        sa.Column('cafe_id', sa.Integer(), nullable=False),
        sa.Column('key_id', sa.String(length=100), nullable=False),
        sa.Column('key_secret_encrypted', sa.Text(), nullable=False),
        sa.Column('webhook_secret_encrypted', sa.Text(), nullable=True),
        sa.Column('is_enabled', sa.Boolean(), server_default=sa.text('true'), nullable=False),
        sa.Column('verified_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['cafe_id'], ['cafes.cafe_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('gateway_id'),
        sa.UniqueConstraint('cafe_id', name='uq_cafe_payment_gateways_cafe_id'),
    )
    with op.batch_alter_table('cafe_payment_gateways', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_cafe_payment_gateways_cafe_id'), ['cafe_id'], unique=True)

    if op.get_bind().dialect.name == 'postgresql':
        op.execute(
            """
            CREATE TRIGGER trg_cafe_payment_gateways_updated_at
            BEFORE UPDATE ON cafe_payment_gateways
            FOR EACH ROW
            EXECUTE FUNCTION set_updated_at_timestamp();
            """
        )

    with op.batch_alter_table('subscriptions', schema=None) as batch_op:
        batch_op.add_column(sa.Column('pending_plan_id', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('pending_billing_cycle', sa.String(length=20), nullable=True))
        batch_op.create_foreign_key(
            'fk_subscriptions_pending_plan_id',
            'plans',
            ['pending_plan_id'],
            ['plan_id'],
            ondelete='SET NULL',
        )

    with op.batch_alter_table('invoices', schema=None) as batch_op:
        batch_op.add_column(sa.Column('invoice_type', sa.String(length=30), server_default='manual', nullable=False))
        batch_op.add_column(sa.Column('billing_cycle', sa.String(length=20), nullable=True))
        batch_op.add_column(sa.Column('plan_amount', sa.Numeric(precision=10, scale=2), server_default='0.00', nullable=False))
        batch_op.add_column(sa.Column('proration_credit', sa.Numeric(precision=10, scale=2), server_default='0.00', nullable=False))
        batch_op.add_column(sa.Column('commission_percent', sa.Numeric(precision=5, scale=2), server_default='0.00', nullable=False))
        batch_op.add_column(sa.Column('commission_order_gmv', sa.Numeric(precision=10, scale=2), server_default='0.00', nullable=False))
        batch_op.add_column(sa.Column('commission_orders_count', sa.Integer(), server_default='0', nullable=False))
        batch_op.add_column(sa.Column('commission_amount', sa.Numeric(precision=10, scale=2), server_default='0.00', nullable=False))
        batch_op.add_column(sa.Column('commission_adjustment_amount', sa.Numeric(precision=10, scale=2), server_default='0.00', nullable=False))
        batch_op.add_column(sa.Column('razorpay_order_id', sa.String(length=100), nullable=True))
        batch_op.add_column(sa.Column('razorpay_payment_id', sa.String(length=100), nullable=True))
        batch_op.add_column(sa.Column('period_applied_at', sa.DateTime(timezone=True), nullable=True))
        batch_op.create_index(batch_op.f('ix_invoices_razorpay_order_id'), ['razorpay_order_id'], unique=False)

    with op.batch_alter_table('orders', schema=None) as batch_op:
        batch_op.drop_constraint('ck_orders_payment_status', type_='check')
        batch_op.create_check_constraint(
            'ck_orders_payment_status',
            "payment_status IN ('pending', 'paid', 'failed', 'refunded')",
        )
        batch_op.add_column(sa.Column('refunded_at', sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column('commission_invoice_id', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('commission_adjusted_invoice_id', sa.Integer(), nullable=True))
        batch_op.create_index(batch_op.f('ix_orders_commission_invoice_id'), ['commission_invoice_id'], unique=False)
        batch_op.create_index(
            batch_op.f('ix_orders_commission_adjusted_invoice_id'),
            ['commission_adjusted_invoice_id'],
            unique=False,
        )
        batch_op.create_foreign_key(
            'fk_orders_commission_invoice_id',
            'invoices',
            ['commission_invoice_id'],
            ['invoice_id'],
            ondelete='SET NULL',
        )
        batch_op.create_foreign_key(
            'fk_orders_commission_adjusted_invoice_id',
            'invoices',
            ['commission_adjusted_invoice_id'],
            ['invoice_id'],
            ondelete='SET NULL',
        )


def downgrade():
    with op.batch_alter_table('orders', schema=None) as batch_op:
        batch_op.drop_constraint('fk_orders_commission_adjusted_invoice_id', type_='foreignkey')
        batch_op.drop_constraint('fk_orders_commission_invoice_id', type_='foreignkey')
        batch_op.drop_index(batch_op.f('ix_orders_commission_adjusted_invoice_id'))
        batch_op.drop_index(batch_op.f('ix_orders_commission_invoice_id'))
        batch_op.drop_column('commission_adjusted_invoice_id')
        batch_op.drop_column('commission_invoice_id')
        batch_op.drop_column('refunded_at')
        batch_op.drop_constraint('ck_orders_payment_status', type_='check')
        batch_op.create_check_constraint(
            'ck_orders_payment_status',
            "payment_status IN ('pending', 'paid', 'failed')",
        )

    with op.batch_alter_table('invoices', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_invoices_razorpay_order_id'))
        batch_op.drop_column('period_applied_at')
        batch_op.drop_column('razorpay_payment_id')
        batch_op.drop_column('razorpay_order_id')
        batch_op.drop_column('commission_adjustment_amount')
        batch_op.drop_column('commission_amount')
        batch_op.drop_column('commission_orders_count')
        batch_op.drop_column('commission_order_gmv')
        batch_op.drop_column('commission_percent')
        batch_op.drop_column('proration_credit')
        batch_op.drop_column('plan_amount')
        batch_op.drop_column('billing_cycle')
        batch_op.drop_column('invoice_type')

    with op.batch_alter_table('subscriptions', schema=None) as batch_op:
        batch_op.drop_constraint('fk_subscriptions_pending_plan_id', type_='foreignkey')
        batch_op.drop_column('pending_billing_cycle')
        batch_op.drop_column('pending_plan_id')

    if op.get_bind().dialect.name == 'postgresql':
        op.execute('DROP TRIGGER IF EXISTS trg_cafe_payment_gateways_updated_at ON cafe_payment_gateways;')

    with op.batch_alter_table('cafe_payment_gateways', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_cafe_payment_gateways_cafe_id'))
    op.drop_table('cafe_payment_gateways')
