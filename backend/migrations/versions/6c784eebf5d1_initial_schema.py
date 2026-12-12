"""Initial schema

Revision ID: 6c784eebf5d1
Revises:
Create Date: 2026-12-11 17:20:27.747355

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '6c784eebf5d1'
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'cafes',
        sa.Column('cafe_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=150), nullable=False),
        sa.Column('slug', sa.String(length=150), nullable=False),
        sa.Column('owner_name', sa.String(length=150), nullable=False),
        sa.Column('phone', sa.String(length=30), nullable=True),
        sa.Column('email', sa.String(length=255), nullable=True),
        sa.Column('address', sa.Text(), nullable=True),
        sa.Column('currency', sa.String(length=10), server_default='INR', nullable=False),
        sa.Column('tax_percent', sa.Numeric(precision=5, scale=2), server_default='5.00', nullable=False),
        sa.Column('is_active', sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('cafe_id'),
    )
    with op.batch_alter_table('cafes', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_cafes_slug'), ['slug'], unique=True)

    op.create_table(
        'addon_groups',
        sa.Column('group_id', sa.Integer(), nullable=False),
        sa.Column('cafe_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('min_select', sa.Integer(), server_default='0', nullable=False),
        sa.Column('max_select', sa.Integer(), server_default='1', nullable=False),
        sa.CheckConstraint('max_select >= min_select', name='ck_addon_groups_max_ge_min'),
        sa.CheckConstraint('min_select >= 0', name='ck_addon_groups_min_select'),
        sa.ForeignKeyConstraint(['cafe_id'], ['cafes.cafe_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('group_id'),
    )
    with op.batch_alter_table('addon_groups', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_addon_groups_cafe_id'), ['cafe_id'], unique=False)

    op.create_table(
        'categories',
        sa.Column('category_id', sa.Integer(), nullable=False),
        sa.Column('cafe_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('display_order', sa.Integer(), server_default='0', nullable=False),
        sa.Column('is_active', sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.ForeignKeyConstraint(['cafe_id'], ['cafes.cafe_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('category_id'),
        sa.UniqueConstraint('cafe_id', 'name', name='uq_categories_cafe_name'),
    )
    with op.batch_alter_table('categories', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_categories_cafe_id'), ['cafe_id'], unique=False)

    op.create_table(
        'discounts',
        sa.Column('discount_id', sa.Integer(), nullable=False),
        sa.Column('cafe_id', sa.Integer(), nullable=False),
        sa.Column('code', sa.String(length=50), nullable=False),
        sa.Column('type', sa.String(length=20), nullable=False),
        sa.Column('value', sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column('min_order_amount', sa.Numeric(precision=10, scale=2), server_default='0.00', nullable=False),
        sa.Column('max_discount', sa.Numeric(precision=10, scale=2), nullable=True),
        sa.Column('valid_from', sa.DateTime(timezone=True), nullable=True),
        sa.Column('valid_to', sa.DateTime(timezone=True), nullable=True),
        sa.Column('usage_limit', sa.Integer(), nullable=True),
        sa.Column('used_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('is_active', sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.CheckConstraint("type IN ('percent', 'flat')", name='ck_discounts_type'),
        sa.ForeignKeyConstraint(['cafe_id'], ['cafes.cafe_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('discount_id'),
        sa.UniqueConstraint('cafe_id', 'code', name='uq_discounts_cafe_code'),
    )
    with op.batch_alter_table('discounts', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_discounts_cafe_id'), ['cafe_id'], unique=False)

    op.create_table(
        'orders',
        sa.Column('order_id', sa.Integer(), nullable=False),
        sa.Column('cafe_id', sa.Integer(), nullable=False),
        sa.Column('table_no', sa.String(length=50), nullable=True),
        sa.Column('customer_name', sa.String(length=150), nullable=True),
        sa.Column('customer_phone', sa.String(length=30), nullable=True),
        sa.Column('status', sa.String(length=20), server_default='pending', nullable=False),
        sa.Column('subtotal', sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column('discount_amount', sa.Numeric(precision=10, scale=2), server_default='0.00', nullable=False),
        sa.Column('discount_code', sa.String(length=50), nullable=True),
        sa.Column('tax', sa.Numeric(precision=10, scale=2), server_default='0.00', nullable=False),
        sa.Column('total', sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column('payment_status', sa.String(length=20), server_default='pending', nullable=False),
        sa.Column('payment_method', sa.String(length=50), nullable=True),
        sa.Column('razorpay_order_id', sa.String(length=100), nullable=True),
        sa.Column('razorpay_payment_id', sa.String(length=100), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("payment_status IN ('pending', 'paid', 'failed')", name='ck_orders_payment_status'),
        sa.CheckConstraint("status IN ('pending', 'preparing', 'ready', 'served', 'cancelled')", name='ck_orders_status'),
        sa.ForeignKeyConstraint(['cafe_id'], ['cafes.cafe_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('order_id'),
    )
    with op.batch_alter_table('orders', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_orders_cafe_id'), ['cafe_id'], unique=False)
        batch_op.create_index('ix_orders_cafe_status_created', ['cafe_id', 'status', 'created_at'], unique=False)

    op.create_table(
        'users',
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('cafe_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=150), nullable=False),
        sa.Column('email', sa.String(length=255), nullable=False),
        sa.Column('password_hash', sa.String(length=255), nullable=False),
        sa.Column('role', sa.String(length=20), nullable=False),
        sa.Column('is_active', sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("role IN ('owner', 'manager', 'staff')", name='ck_users_role'),
        sa.ForeignKeyConstraint(['cafe_id'], ['cafes.cafe_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id'),
    )
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_users_cafe_id'), ['cafe_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_users_email'), ['email'], unique=True)

    op.create_table(
        'addons',
        sa.Column('addon_id', sa.Integer(), nullable=False),
        sa.Column('group_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('price', sa.Numeric(precision=10, scale=2), server_default='0.00', nullable=False),
        sa.Column('is_available', sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.ForeignKeyConstraint(['group_id'], ['addon_groups.group_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('addon_id'),
    )
    with op.batch_alter_table('addons', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_addons_group_id'), ['group_id'], unique=False)

    op.create_table(
        'menu_items',
        sa.Column('item_id', sa.Integer(), nullable=False),
        sa.Column('cafe_id', sa.Integer(), nullable=False),
        sa.Column('category_id', sa.Integer(), nullable=True),
        sa.Column('name', sa.String(length=150), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('base_price', sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column('image_url', sa.String(length=500), nullable=True),
        sa.Column('is_veg', sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column('is_available', sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column('is_deleted', sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column('prep_time_min', sa.Integer(), server_default='10', nullable=True),
        sa.Column('available_from', sa.Time(), nullable=True),
        sa.Column('available_to', sa.Time(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(['cafe_id'], ['cafes.cafe_id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['category_id'], ['categories.category_id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('item_id'),
    )
    with op.batch_alter_table('menu_items', schema=None) as batch_op:
        batch_op.create_index('ix_menu_items_cafe_deleted_avail', ['cafe_id', 'is_deleted', 'is_available'], unique=False)
        batch_op.create_index(batch_op.f('ix_menu_items_cafe_id'), ['cafe_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_menu_items_category_id'), ['category_id'], unique=False)

    op.create_index(
        'uq_menu_items_cafe_lower_name_active',
        'menu_items',
        ['cafe_id', sa.text('lower(name)')],
        unique=True,
        postgresql_where=sa.text('is_deleted = false'),
        sqlite_where=sa.text('is_deleted = 0'),
    )

    op.create_table(
        'item_addon_groups',
        sa.Column('item_id', sa.Integer(), nullable=False),
        sa.Column('group_id', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['group_id'], ['addon_groups.group_id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['item_id'], ['menu_items.item_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('item_id', 'group_id'),
    )

    op.create_table(
        'item_variants',
        sa.Column('variant_id', sa.Integer(), nullable=False),
        sa.Column('item_id', sa.Integer(), nullable=False),
        sa.Column('label', sa.String(length=100), nullable=False),
        sa.Column('price', sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column('is_default', sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.ForeignKeyConstraint(['item_id'], ['menu_items.item_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('variant_id'),
        sa.UniqueConstraint('item_id', 'label', name='uq_item_variants_item_label'),
    )
    with op.batch_alter_table('item_variants', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_item_variants_item_id'), ['item_id'], unique=False)

    op.create_table(
        'order_items',
        sa.Column('order_item_id', sa.Integer(), nullable=False),
        sa.Column('order_id', sa.Integer(), nullable=False),
        sa.Column('item_id', sa.Integer(), nullable=True),
        sa.Column('variant_id', sa.Integer(), nullable=True),
        sa.Column('item_name_snapshot', sa.String(length=150), nullable=False),
        sa.Column('variant_snapshot', sa.String(length=100), nullable=True),
        sa.Column('unit_price_snapshot', sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column('quantity', sa.Integer(), nullable=False),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(['item_id'], ['menu_items.item_id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['order_id'], ['orders.order_id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['variant_id'], ['item_variants.variant_id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('order_item_id'),
    )
    with op.batch_alter_table('order_items', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_order_items_order_id'), ['order_id'], unique=False)

    op.create_table(
        'order_item_addons',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('order_item_id', sa.Integer(), nullable=False),
        sa.Column('addon_id', sa.Integer(), nullable=True),
        sa.Column('name_snapshot', sa.String(length=120), nullable=False),
        sa.Column('price_snapshot', sa.Numeric(precision=10, scale=2), nullable=False),
        sa.ForeignKeyConstraint(['addon_id'], ['addons.addon_id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['order_item_id'], ['order_items.order_item_id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    with op.batch_alter_table('order_item_addons', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_order_item_addons_order_item_id'), ['order_item_id'], unique=False)

    if op.get_bind().dialect.name == 'postgresql':
        op.execute(
            """
            CREATE OR REPLACE FUNCTION set_updated_at_timestamp()
            RETURNS TRIGGER AS $$
            BEGIN
                NEW.updated_at = NOW();
                RETURN NEW;
            END;
            $$ LANGUAGE plpgsql;
            """
        )
        op.execute(
            """
            CREATE TRIGGER trg_menu_items_updated_at
            BEFORE UPDATE ON menu_items
            FOR EACH ROW
            EXECUTE FUNCTION set_updated_at_timestamp();
            """
        )
        op.execute(
            """
            CREATE TRIGGER trg_orders_updated_at
            BEFORE UPDATE ON orders
            FOR EACH ROW
            EXECUTE FUNCTION set_updated_at_timestamp();
            """
        )


def downgrade():
    if op.get_bind().dialect.name == 'postgresql':
        op.execute('DROP TRIGGER IF EXISTS trg_orders_updated_at ON orders;')
        op.execute('DROP TRIGGER IF EXISTS trg_menu_items_updated_at ON menu_items;')
        op.execute('DROP FUNCTION IF EXISTS set_updated_at_timestamp();')

    with op.batch_alter_table('order_item_addons', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_order_item_addons_order_item_id'))
    op.drop_table('order_item_addons')

    with op.batch_alter_table('order_items', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_order_items_order_id'))
    op.drop_table('order_items')

    with op.batch_alter_table('item_variants', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_item_variants_item_id'))
    op.drop_table('item_variants')

    op.drop_table('item_addon_groups')

    op.drop_index('uq_menu_items_cafe_lower_name_active', table_name='menu_items')
    with op.batch_alter_table('menu_items', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_menu_items_category_id'))
        batch_op.drop_index(batch_op.f('ix_menu_items_cafe_id'))
        batch_op.drop_index('ix_menu_items_cafe_deleted_avail')
    op.drop_table('menu_items')

    with op.batch_alter_table('addons', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_addons_group_id'))
    op.drop_table('addons')

    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_users_email'))
        batch_op.drop_index(batch_op.f('ix_users_cafe_id'))
    op.drop_table('users')

    with op.batch_alter_table('orders', schema=None) as batch_op:
        batch_op.drop_index('ix_orders_cafe_status_created')
        batch_op.drop_index(batch_op.f('ix_orders_cafe_id'))
    op.drop_table('orders')

    with op.batch_alter_table('discounts', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_discounts_cafe_id'))
    op.drop_table('discounts')

    with op.batch_alter_table('categories', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_categories_cafe_id'))
    op.drop_table('categories')

    with op.batch_alter_table('addon_groups', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_addon_groups_cafe_id'))
    op.drop_table('addon_groups')

    with op.batch_alter_table('cafes', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_cafes_slug'))
    op.drop_table('cafes')
