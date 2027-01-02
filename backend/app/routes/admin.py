from datetime import datetime, timezone

from flask import Blueprint, current_app, g, request
from sqlalchemy import func, or_
from sqlalchemy.orm import joinedload

from app.extensions import db
from app.models.addon import Addon, AddonGroup
from app.models.cafe import Cafe
from app.models.cafe_table import CafeTable
from app.models.category import Category
from app.models.menu_item import MenuItem
from app.models.order import Order, OrderItem
from app.models.user import User
from app.models.variant import ItemVariant
from app.routes.auth import (
    admin_cafe_login_handler,
    change_password_handler,
    login_handler,
    me_handler,
    register_cafe_owner_handler,
)
from app.schemas.cafe_schema import CafeUpdateSchema
from app.schemas.table_schema import (
    CafeTableBulkCreateSchema,
    CafeTableCreateSchema,
    CafeTableUpdateSchema,
)
from app.schemas.menu_schema import (
    AddonCreateSchema,
    AddonGroupCreateSchema,
    AddonGroupUpdateSchema,
    AddonUpdateSchema,
    AvailabilityToggleSchema,
    CategoryCreateSchema,
    CategoryReorderSchema,
    CategoryUpdateSchema,
    ItemAddonGroupsAttachSchema,
    MenuItemCreateSchema,
    MenuItemUpdateSchema,
    VariantInputSchema,
    VariantReplaceSchema,
    VariantUpdateSchema,
)
from app.schemas.order_schema import (
    AdminOrderUpdateSchema,
    OrderPaymentUpdateSchema,
    OrderStatusUpdateSchema,
    VALID_ORDER_STATUSES,
    VALID_PAYMENT_STATUSES,
)
from app.schemas.user_schema import UserCreateSchema, UserUpdateSchema
from app.services.menu_service import (
    attach_addon_groups_to_item,
    delete_empty_category,
    ensure_unique_category_name,
    ensure_unique_menu_item_name,
    get_cafe_addon,
    get_cafe_addon_group,
    get_cafe_category,
    get_cafe_menu_item,
    replace_item_variants,
)
from app.services.order_service import (
    cancel_order,
    get_cafe_order,
    sync_food_court_order_payment_status,
    transition_order_status,
)
from app.services.subscription_service import (
    check_cafe_plan_limit,
    check_cafe_write_allowed,
    check_stall_user_limit,
)
from app.utils.decorators import role_required
from app.utils.error_handlers import BadRequestError, ConflictError, NotFoundError
from app.utils.helpers import (
    get_json_body,
    parse_optional_bool,
    parse_optional_int,
    parse_pagination,
    slugify,
)

admin_bp = Blueprint("admin", __name__, url_prefix="/admin")

cafe_update_schema = CafeUpdateSchema()
user_create_schema = UserCreateSchema()
user_update_schema = UserUpdateSchema()
category_create_schema = CategoryCreateSchema()
category_update_schema = CategoryUpdateSchema()
category_reorder_schema = CategoryReorderSchema()
menu_item_create_schema = MenuItemCreateSchema()
menu_item_update_schema = MenuItemUpdateSchema()
availability_toggle_schema = AvailabilityToggleSchema()
variant_input_schema = VariantInputSchema()
variant_update_schema = VariantUpdateSchema()
variant_replace_schema = VariantReplaceSchema()
addon_group_create_schema = AddonGroupCreateSchema()
addon_group_update_schema = AddonGroupUpdateSchema()
addon_create_schema = AddonCreateSchema()
addon_update_schema = AddonUpdateSchema()
item_addon_groups_attach_schema = ItemAddonGroupsAttachSchema()
admin_order_update_schema = AdminOrderUpdateSchema()
order_status_update_schema = OrderStatusUpdateSchema()
order_payment_update_schema = OrderPaymentUpdateSchema()
cafe_table_create_schema = CafeTableCreateSchema()
cafe_table_update_schema = CafeTableUpdateSchema()
cafe_table_bulk_create_schema = CafeTableBulkCreateSchema()


# ---------------------------------------------------------------------------
# Cafe Settings
# ---------------------------------------------------------------------------
@role_required("owner", "manager", "staff")
def get_cafe_handler():
    return {"cafe": g.current_cafe.to_dict()}, 200


@role_required("owner")
def update_cafe_handler():
    payload = cafe_update_schema.load(get_json_body())
    cafe = g.current_cafe

    if "slug" in payload:
        normalized_slug = slugify(payload["slug"])
        duplicate = Cafe.query.filter(
            Cafe.slug == normalized_slug, Cafe.cafe_id != cafe.cafe_id
        ).first()
        if duplicate is not None:
            raise ConflictError(f"Cafe slug '{normalized_slug}' is already taken")
        cafe.slug = normalized_slug

    for field in (
        "name",
        "owner_name",
        "phone",
        "email",
        "address",
        "cuisine",
        "logo_url",
        "currency",
        "tax_percent",
        "is_active",
        "is_open",
        "token_prefix",
        "online_incentive_type",
        "online_incentive_value",
        "online_incentive_cap",
        "prioritise_paid_orders",
    ):
        if field in payload:
            setattr(cafe, field, payload[field])

    db.session.commit()
    return {"cafe": cafe.to_dict()}, 200


# ---------------------------------------------------------------------------
# Users / Staff Management
# ---------------------------------------------------------------------------
@role_required("owner", "manager")
def list_users_handler():
    limit, offset = parse_pagination()
    role_filter = request.args.get("role")
    is_active_filter = parse_optional_bool(request.args.get("is_active"), "is_active")
    search = request.args.get("search")

    query = User.query.filter_by(cafe_id=g.current_cafe_id)
    if role_filter:
        query = query.filter(User.role == role_filter.strip().lower())
    if is_active_filter is not None:
        query = query.filter(User.is_active.is_(is_active_filter))
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(or_(User.name.ilike(pattern), User.email.ilike(pattern)))

    total = query.count()
    users = (
        query.order_by(User.user_id.asc()).limit(limit).offset(offset).all()
    )
    return {
        "users": [u.to_dict() for u in users],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@role_required("owner")
def create_user_handler():
    payload = user_create_schema.load(get_json_body())
    check_cafe_plan_limit(g.current_cafe_id, "staff", target_role=payload["role"])

    if User.query.filter_by(email=payload["email"]).first() is not None:
        raise ConflictError("A user with this email already exists")

    user = User(
        cafe_id=g.current_cafe_id,
        name=payload["name"],
        email=payload["email"],
        role=payload["role"],
        is_active=payload.get("is_active", True),
    )
    user.set_password(payload["password"])
    db.session.add(user)
    db.session.commit()
    return {"user": user.to_dict()}, 201


@role_required("owner", "manager")
def get_user_handler(user_id: int):
    user = User.query.filter_by(cafe_id=g.current_cafe_id, user_id=user_id).first()
    if user is None:
        raise NotFoundError("User not found")
    return {"user": user.to_dict()}, 200


def _count_other_active_owners(cafe_id: int, exclude_user_id: int) -> int:
    return User.query.filter(
        User.cafe_id == cafe_id,
        User.role == "owner",
        User.is_active.is_(True),
        User.user_id != exclude_user_id,
    ).count()


@role_required("owner")
def update_user_handler(user_id: int):
    payload = user_update_schema.load(get_json_body())
    user = User.query.filter_by(cafe_id=g.current_cafe_id, user_id=user_id).first()
    if user is None:
        raise NotFoundError("User not found")

    if "email" in payload and payload["email"] != user.email:
        if User.query.filter_by(email=payload["email"]).first() is not None:
            raise ConflictError("A user with this email already exists")

    new_role = payload.get("role", user.role)
    new_active = payload.get("is_active", user.is_active)
    if new_role != user.role:
        check_stall_user_limit(
            g.current_cafe_id, target_role=new_role, exclude_user_id=user.user_id
        )
    if user.role == "owner" and user.is_active and (new_role != "owner" or not new_active):
        if _count_other_active_owners(g.current_cafe_id, user.user_id) == 0:
            raise ConflictError("Cannot deactivate or demote the last active owner")

    for field in ("name", "email", "role", "is_active"):
        if field in payload:
            setattr(user, field, payload[field])
    if "password" in payload:
        user.set_password(payload["password"])

    db.session.commit()
    return {"user": user.to_dict()}, 200


@role_required("owner")
def delete_user_handler(user_id: int):
    user = User.query.filter_by(cafe_id=g.current_cafe_id, user_id=user_id).first()
    if user is None:
        raise NotFoundError("User not found")

    if user.role == "owner" and user.is_active:
        if _count_other_active_owners(g.current_cafe_id, user.user_id) == 0:
            raise ConflictError("Cannot delete the last active owner")

    db.session.delete(user)
    db.session.commit()
    return {"message": "User deleted"}, 200


# ---------------------------------------------------------------------------
# Categories
# ---------------------------------------------------------------------------
@role_required("owner", "manager", "staff")
def list_categories_handler():
    limit, offset = parse_pagination(default_limit=50, max_limit=200)
    is_active_filter = parse_optional_bool(request.args.get("is_active"), "is_active")

    query = Category.query.filter_by(cafe_id=g.current_cafe_id)
    if is_active_filter is not None:
        query = query.filter(Category.is_active.is_(is_active_filter))

    total = query.count()
    categories = (
        query.order_by(Category.display_order.asc(), Category.category_id.asc())
        .limit(limit)
        .offset(offset)
        .all()
    )
    return {
        "categories": [c.to_dict() for c in categories],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@role_required("owner", "manager")
def create_category_handler():
    check_cafe_write_allowed(g.current_cafe_id)
    payload = category_create_schema.load(get_json_body())
    ensure_unique_category_name(g.current_cafe_id, payload["name"])

    category = Category(
        cafe_id=g.current_cafe_id,
        name=payload["name"],
        display_order=payload.get("display_order", 0),
        is_active=payload.get("is_active", True),
    )
    db.session.add(category)
    db.session.commit()
    return {"category": category.to_dict()}, 201


@role_required("owner", "manager")
def reorder_categories_handler():
    payload = category_reorder_schema.load(get_json_body())
    entries = payload["categories"]

    target_ids = [item["category_id"] for item in entries]
    categories = Category.query.filter(
        Category.cafe_id == g.current_cafe_id,
        Category.category_id.in_(target_ids),
    ).all()
    cat_map = {c.category_id: c for c in categories}

    missing = [cid for cid in target_ids if cid not in cat_map]
    if missing:
        raise NotFoundError(f"Categories not found in this cafe: {missing}")

    for item in entries:
        cat_map[item["category_id"]].display_order = item["display_order"]

    db.session.commit()
    updated = (
        Category.query.filter_by(cafe_id=g.current_cafe_id)
        .order_by(Category.display_order.asc(), Category.category_id.asc())
        .all()
    )
    return {"categories": [c.to_dict() for c in updated]}, 200


@role_required("owner", "manager", "staff")
def get_category_handler(category_id: int):
    category = get_cafe_category(g.current_cafe_id, category_id)
    return {"category": category.to_dict()}, 200


@role_required("owner", "manager")
def update_category_handler(category_id: int):
    payload = category_update_schema.load(get_json_body())
    category = get_cafe_category(g.current_cafe_id, category_id)

    if "name" in payload:
        ensure_unique_category_name(
            g.current_cafe_id, payload["name"], exclude_category_id=category.category_id
        )
        category.name = payload["name"]
    if "display_order" in payload:
        category.display_order = payload["display_order"]
    if "is_active" in payload:
        category.is_active = payload["is_active"]

    db.session.commit()
    return {"category": category.to_dict()}, 200


@role_required("owner", "manager")
def delete_category_handler(category_id: int):
    delete_empty_category(g.current_cafe_id, category_id)
    return {"message": "Category deleted"}, 200


# ---------------------------------------------------------------------------
# Menu Items
# ---------------------------------------------------------------------------
@role_required("owner", "manager", "staff")
def list_menu_items_handler():
    limit, offset = parse_pagination(default_limit=50, max_limit=200)
    category_id = parse_optional_int(request.args.get("category_id"), "category_id")
    is_available = parse_optional_bool(request.args.get("is_available"), "is_available")
    is_veg = parse_optional_bool(request.args.get("is_veg"), "is_veg")
    search = request.args.get("search")

    query = (
        MenuItem.query.options(
            joinedload(MenuItem.category),
            joinedload(MenuItem.variants),
            joinedload(MenuItem.addon_groups).joinedload(AddonGroup.addons),
        )
        .filter(MenuItem.cafe_id == g.current_cafe_id, MenuItem.is_deleted.is_(False))
    )

    if category_id is not None:
        query = query.filter(MenuItem.category_id == category_id)
    if is_available is not None:
        query = query.filter(MenuItem.is_available.is_(is_available))
    if is_veg is not None:
        query = query.filter(MenuItem.is_veg.is_(is_veg))
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(MenuItem.name.ilike(pattern), MenuItem.description.ilike(pattern))
        )

    total = query.count()
    items = (
        query.order_by(MenuItem.item_id.asc()).limit(limit).offset(offset).all()
    )
    return {
        "menu_items": [item.to_dict(include_relations=True) for item in items],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@role_required("owner", "manager")
def create_menu_item_handler():
    check_cafe_plan_limit(g.current_cafe_id, "menu_items")
    payload = menu_item_create_schema.load(get_json_body())
    get_cafe_category(g.current_cafe_id, payload["category_id"])
    ensure_unique_menu_item_name(g.current_cafe_id, payload["name"])

    item = MenuItem(
        cafe_id=g.current_cafe_id,
        category_id=payload["category_id"],
        name=payload["name"],
        description=payload.get("description"),
        base_price=payload["base_price"],
        image_url=payload.get("image_url"),
        is_veg=payload.get("is_veg", True),
        is_available=payload.get("is_available", True),
        is_deleted=False,
        prep_time_min=payload.get("prep_time_min"),
        available_from=payload.get("available_from"),
        available_to=payload.get("available_to"),
    )
    db.session.add(item)
    db.session.flush()

    if payload.get("variants") is not None:
        replace_item_variants(item, payload["variants"])

    if payload.get("addon_group_ids") is not None:
        attach_addon_groups_to_item(g.current_cafe_id, item, payload["addon_group_ids"])

    db.session.commit()
    item = get_cafe_menu_item(g.current_cafe_id, item.item_id, include_relations=True)
    return {"menu_item": item.to_dict(include_relations=True)}, 201


@role_required("owner", "manager", "staff")
def get_menu_item_handler(item_id: int):
    item = get_cafe_menu_item(g.current_cafe_id, item_id, include_relations=True)
    return {"menu_item": item.to_dict(include_relations=True)}, 200


@role_required("owner", "manager")
def update_menu_item_handler(item_id: int):
    check_cafe_write_allowed(g.current_cafe_id)
    payload = menu_item_update_schema.load(get_json_body())
    item = get_cafe_menu_item(g.current_cafe_id, item_id, include_relations=True)

    if "category_id" in payload:
        get_cafe_category(g.current_cafe_id, payload["category_id"])
        item.category_id = payload["category_id"]

    if "name" in payload:
        ensure_unique_menu_item_name(
            g.current_cafe_id, payload["name"], exclude_item_id=item.item_id
        )
        item.name = payload["name"]

    for field in (
        "description",
        "base_price",
        "image_url",
        "is_veg",
        "is_available",
        "prep_time_min",
        "available_from",
        "available_to",
    ):
        if field in payload:
            setattr(item, field, payload[field])

    db.session.commit()
    item = get_cafe_menu_item(g.current_cafe_id, item.item_id, include_relations=True)
    return {"menu_item": item.to_dict(include_relations=True)}, 200


@role_required("owner", "manager", "staff")
def toggle_menu_item_availability_handler(item_id: int):
    item = get_cafe_menu_item(g.current_cafe_id, item_id)
    raw = request.get_json(silent=True)
    if raw is None:
        item.is_available = not item.is_available
    elif isinstance(raw, dict):
        payload = availability_toggle_schema.load(raw)
        if payload.get("is_available") is None:
            item.is_available = not item.is_available
        else:
            item.is_available = payload["is_available"]
    else:
        raise BadRequestError("Request body must be a JSON object")

    db.session.commit()
    return {"menu_item": item.to_dict()}, 200


@role_required("owner", "manager")
def delete_menu_item_handler(item_id: int):
    item = get_cafe_menu_item(g.current_cafe_id, item_id)
    item.is_deleted = True
    item.is_available = False
    db.session.commit()
    return {"message": "Menu item deleted"}, 200


# ---------------------------------------------------------------------------
# Variants
# ---------------------------------------------------------------------------
@role_required("owner", "manager", "staff")
def list_variants_handler(item_id: int):
    item = get_cafe_menu_item(g.current_cafe_id, item_id, include_relations=True)
    return {"variants": [v.to_dict() for v in item.variants]}, 200


@role_required("owner", "manager")
def add_variant_handler(item_id: int):
    payload = variant_input_schema.load(get_json_body())
    item = get_cafe_menu_item(g.current_cafe_id, item_id, include_relations=True)

    duplicate = ItemVariant.query.filter(
        ItemVariant.item_id == item.item_id,
        func.lower(ItemVariant.label) == payload["label"].strip().lower(),
    ).first()
    if duplicate is not None:
        raise ConflictError(f"Variant '{payload['label']}' already exists for this item")

    is_default = bool(payload.get("is_default", False))
    if is_default:
        ItemVariant.query.filter_by(item_id=item.item_id, is_default=True).update(
            {"is_default": False}, synchronize_session=False
        )

    variant = ItemVariant(
        item_id=item.item_id,
        label=payload["label"],
        price=payload["price"],
        is_default=is_default,
    )
    db.session.add(variant)
    db.session.commit()
    return {"variant": variant.to_dict()}, 201


@role_required("owner", "manager")
def replace_variants_handler(item_id: int):
    raw = request.get_json(silent=True)
    if raw is None or not isinstance(raw, (dict, list)):
        raise BadRequestError("Request body must be a JSON object or list of variants")
    payload = variant_replace_schema.load(raw)
    item = get_cafe_menu_item(g.current_cafe_id, item_id)
    variants = replace_item_variants(item, payload["variants"])
    db.session.commit()
    return {"variants": [v.to_dict() for v in variants]}, 200


@role_required("owner", "manager")
def update_variant_handler(item_id: int, variant_id: int):
    payload = variant_update_schema.load(get_json_body())
    item = get_cafe_menu_item(g.current_cafe_id, item_id)
    variant = ItemVariant.query.filter_by(
        item_id=item.item_id, variant_id=variant_id
    ).first()
    if variant is None:
        raise NotFoundError("Variant not found")

    if "label" in payload:
        duplicate = ItemVariant.query.filter(
            ItemVariant.item_id == item.item_id,
            ItemVariant.variant_id != variant.variant_id,
            func.lower(ItemVariant.label) == payload["label"].strip().lower(),
        ).first()
        if duplicate is not None:
            raise ConflictError(f"Variant '{payload['label']}' already exists for this item")
        variant.label = payload["label"]

    if "price" in payload:
        variant.price = payload["price"]

    if payload.get("is_default") is True:
        ItemVariant.query.filter(
            ItemVariant.item_id == item.item_id,
            ItemVariant.variant_id != variant.variant_id,
        ).update({"is_default": False}, synchronize_session=False)
        variant.is_default = True
    elif payload.get("is_default") is False:
        variant.is_default = False

    db.session.commit()
    return {"variant": variant.to_dict()}, 200


@role_required("owner", "manager")
def delete_variant_handler(item_id: int, variant_id: int):
    item = get_cafe_menu_item(g.current_cafe_id, item_id)
    variant = ItemVariant.query.filter_by(
        item_id=item.item_id, variant_id=variant_id
    ).first()
    if variant is None:
        raise NotFoundError("Variant not found")

    db.session.delete(variant)
    db.session.commit()
    return {"message": "Variant deleted"}, 200


# ---------------------------------------------------------------------------
# Addon Groups & Addons
# ---------------------------------------------------------------------------
@role_required("owner", "manager", "staff")
def list_addon_groups_handler():
    limit, offset = parse_pagination(default_limit=50, max_limit=200)
    query = AddonGroup.query.options(joinedload(AddonGroup.addons)).filter_by(
        cafe_id=g.current_cafe_id
    )
    total = AddonGroup.query.filter_by(cafe_id=g.current_cafe_id).count()
    groups = (
        query.order_by(AddonGroup.group_id.asc()).limit(limit).offset(offset).all()
    )
    return {
        "addon_groups": [grp.to_dict(include_addons=True) for grp in groups],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@role_required("owner", "manager")
def create_addon_group_handler():
    payload = addon_group_create_schema.load(get_json_body())

    group = AddonGroup(
        cafe_id=g.current_cafe_id,
        name=payload["name"],
        min_select=payload.get("min_select", 0),
        max_select=payload.get("max_select", 1),
    )
    db.session.add(group)
    db.session.flush()

    if payload.get("addons"):
        for addon_data in payload["addons"]:
            db.session.add(
                Addon(
                    group_id=group.group_id,
                    name=addon_data["name"],
                    price=addon_data.get("price", 0),
                    is_available=addon_data.get("is_available", True),
                )
            )

    db.session.commit()
    group = get_cafe_addon_group(g.current_cafe_id, group.group_id)
    return {"addon_group": group.to_dict(include_addons=True)}, 201


@role_required("owner", "manager", "staff")
def get_addon_group_handler(group_id: int):
    group = get_cafe_addon_group(g.current_cafe_id, group_id)
    return {"addon_group": group.to_dict(include_addons=True)}, 200


@role_required("owner", "manager")
def update_addon_group_handler(group_id: int):
    payload = addon_group_update_schema.load(get_json_body())
    group = get_cafe_addon_group(g.current_cafe_id, group_id)

    new_min = payload.get("min_select", group.min_select)
    new_max = payload.get("max_select", group.max_select)
    if new_max < new_min:
        raise BadRequestError("max_select must be >= min_select")

    if "name" in payload:
        group.name = payload["name"]
    group.min_select = new_min
    group.max_select = new_max

    db.session.commit()
    return {"addon_group": group.to_dict(include_addons=True)}, 200


@role_required("owner", "manager")
def delete_addon_group_handler(group_id: int):
    group = get_cafe_addon_group(g.current_cafe_id, group_id)
    db.session.delete(group)
    db.session.commit()
    return {"message": "Addon group deleted"}, 200


@role_required("owner", "manager")
def add_addon_to_group_handler(group_id: int):
    payload = addon_create_schema.load(get_json_body())
    group = get_cafe_addon_group(g.current_cafe_id, group_id)

    addon = Addon(
        group_id=group.group_id,
        name=payload["name"],
        price=payload.get("price", 0),
        is_available=payload.get("is_available", True),
    )
    db.session.add(addon)
    db.session.commit()
    return {"addon": addon.to_dict()}, 201


@role_required("owner", "manager")
def update_addon_handler(addon_id: int):
    payload = addon_update_schema.load(get_json_body())
    addon = get_cafe_addon(g.current_cafe_id, addon_id)

    for field in ("name", "price", "is_available"):
        if field in payload:
            setattr(addon, field, payload[field])

    db.session.commit()
    return {"addon": addon.to_dict()}, 200


@role_required("owner", "manager", "staff")
def toggle_addon_availability_handler(addon_id: int):
    addon = get_cafe_addon(g.current_cafe_id, addon_id)
    raw = request.get_json(silent=True)
    if raw is None:
        addon.is_available = not addon.is_available
    elif isinstance(raw, dict):
        payload = availability_toggle_schema.load(raw)
        if payload.get("is_available") is None:
            addon.is_available = not addon.is_available
        else:
            addon.is_available = payload["is_available"]
    else:
        raise BadRequestError("Request body must be a JSON object")

    db.session.commit()
    return {"addon": addon.to_dict()}, 200


@role_required("owner", "manager")
def delete_addon_handler(addon_id: int):
    addon = get_cafe_addon(g.current_cafe_id, addon_id)
    db.session.delete(addon)
    db.session.commit()
    return {"message": "Addon deleted"}, 200


@role_required("owner", "manager")
def replace_item_addon_groups_handler(item_id: int):
    payload = item_addon_groups_attach_schema.load(get_json_body())
    item = get_cafe_menu_item(g.current_cafe_id, item_id, include_relations=True)
    attach_addon_groups_to_item(g.current_cafe_id, item, payload["addon_group_ids"])
    db.session.commit()
    item = get_cafe_menu_item(g.current_cafe_id, item.item_id, include_relations=True)
    return {"menu_item": item.to_dict(include_relations=True)}, 200


# ---------------------------------------------------------------------------
# Orders Management
# ---------------------------------------------------------------------------
@role_required("owner", "manager", "staff")
def list_orders_handler():
    limit, offset = parse_pagination(default_limit=20, max_limit=100)
    status = request.args.get("status")
    payment_status = request.args.get("payment_status") or request.args.get("payment")
    table_no = request.args.get("table_no") or request.args.get("table")
    phone = request.args.get("customer_phone") or request.args.get("phone")

    query = Order.query.filter_by(cafe_id=g.current_cafe_id)

    if status:
        status_clean = status.strip().lower()
        if status_clean not in VALID_ORDER_STATUSES:
            raise BadRequestError(f"Invalid status filter '{status}'")
        query = query.filter(Order.status == status_clean)

    if payment_status:
        pay_clean = payment_status.strip().lower()
        if pay_clean not in VALID_PAYMENT_STATUSES:
            raise BadRequestError(f"Invalid payment_status filter '{payment_status}'")
        query = query.filter(Order.payment_status == pay_clean)

    if table_no:
        query = query.filter(Order.table_no == table_no.strip())

    if phone:
        query = query.filter(Order.customer_phone == phone.strip())

    total = query.count()
    orders = (
        query.options(joinedload(Order.items).joinedload(OrderItem.addons))
        .order_by(Order.created_at.desc(), Order.order_id.desc())
        .limit(limit)
        .offset(offset)
        .all()
    )
    return {
        "orders": [order.to_dict(include_items=True) for order in orders],
        "total": total,
        "limit": limit,
        "offset": offset,
    }, 200


@role_required("owner", "manager", "staff")
def get_order_handler(order_id: int):
    order = get_cafe_order(g.current_cafe_id, order_id)
    return {"order": order.to_dict(include_items=True)}, 200


@role_required("owner", "manager", "staff")
def update_order_handler(order_id: int):
    payload = admin_order_update_schema.load(get_json_body())
    order = get_cafe_order(g.current_cafe_id, order_id)

    for field in ("table_no", "customer_name", "customer_phone", "payment_method"):
        if field in payload:
            setattr(order, field, payload[field])

    db.session.commit()
    return {"order": order.to_dict(include_items=True)}, 200


@role_required("owner", "manager", "staff")
def update_order_status_handler(order_id: int):
    payload = order_status_update_schema.load(get_json_body())
    order = get_cafe_order(g.current_cafe_id, order_id)
    order = transition_order_status(order, payload["status"])
    return {"order": order.to_dict(include_items=True)}, 200


@role_required("owner", "manager", "staff")
def update_order_payment_handler(order_id: int):
    payload = order_payment_update_schema.load(get_json_body())
    order = get_cafe_order(g.current_cafe_id, order_id)

    new_pay_status = payload["payment_status"]
    order.payment_status = new_pay_status
    if new_pay_status == "refunded":
        order.refunded_at = order.refunded_at or datetime.now(timezone.utc)
    elif new_pay_status == "paid":
        order.refunded_at = None
    if "payment_method" in payload and payload["payment_method"] is not None:
        order.payment_method = payload["payment_method"]

    if order.fc_order_id:
        sync_food_court_order_payment_status(order.fc_order_id)

    db.session.commit()
    return {"order": order.to_dict(include_items=True)}, 200


@role_required("owner", "manager", "staff")
def cancel_order_handler(order_id: int):
    order = get_cafe_order(g.current_cafe_id, order_id)
    order = cancel_order(order, customer_only=False)
    return {"order": order.to_dict(include_items=True)}, 200


# ---------------------------------------------------------------------------
# Cafe Tables & QR Codes
# ---------------------------------------------------------------------------
def _frontend_base_url() -> str:
    return (current_app.config.get("FRONTEND_URL") or "http://localhost:5173").rstrip("/")


@role_required("owner", "manager", "staff")
def list_tables_handler():
    is_active_filter = parse_optional_bool(request.args.get("is_active"), "is_active")
    query = CafeTable.query.filter_by(cafe_id=g.current_cafe_id)
    if is_active_filter is not None:
        query = query.filter(CafeTable.is_active.is_(is_active_filter))
    tables = query.order_by(CafeTable.table_id.asc()).all()
    frontend_url = _frontend_base_url()
    return {
        "tables": [t.to_dict(frontend_url) for t in tables],
        "frontend_url": frontend_url,
        "total": len(tables),
    }, 200


@role_required("owner", "manager")
def create_table_handler():
    check_cafe_write_allowed(g.current_cafe_id)
    payload = cafe_table_create_schema.load(get_json_body())
    existing = CafeTable.query.filter_by(
        cafe_id=g.current_cafe_id, table_no=payload["table_no"]
    ).first()
    if existing is not None:
        raise ConflictError(f"Table '{payload['table_no']}' already exists")

    table = CafeTable(
        cafe_id=g.current_cafe_id,
        table_no=payload["table_no"],
        label=payload.get("label"),
        capacity=payload.get("capacity"),
        is_active=payload.get("is_active", True),
    )
    db.session.add(table)
    db.session.commit()
    return {"table": table.to_dict(_frontend_base_url())}, 201


@role_required("owner", "manager")
def bulk_create_tables_handler():
    check_cafe_write_allowed(g.current_cafe_id)
    payload = cafe_table_bulk_create_schema.load(get_json_body())
    start_no = payload["start_no"]
    end_no = payload["end_no"]
    prefix = payload.get("prefix") or ""
    capacity = payload.get("capacity")

    existing_rows = CafeTable.query.filter_by(cafe_id=g.current_cafe_id).all()
    existing_nos = {row.table_no for row in existing_rows}

    created = []
    skipped = []
    for num in range(start_no, end_no + 1):
        table_no = f"{prefix}{num}"
        if table_no in existing_nos:
            skipped.append(table_no)
            continue
        table = CafeTable(
            cafe_id=g.current_cafe_id,
            table_no=table_no,
            label=f"Table {table_no}",
            capacity=capacity,
            is_active=True,
        )
        db.session.add(table)
        created.append(table)

    db.session.commit()
    frontend_url = _frontend_base_url()
    return {
        "tables": [t.to_dict(frontend_url) for t in created],
        "created_count": len(created),
        "skipped": skipped,
        "frontend_url": frontend_url,
    }, 201


@role_required("owner", "manager")
def update_table_handler(table_id: int):
    payload = cafe_table_update_schema.load(get_json_body())
    table = CafeTable.query.filter_by(cafe_id=g.current_cafe_id, table_id=table_id).first()
    if table is None:
        raise NotFoundError("Table not found")

    if "table_no" in payload and payload["table_no"] != table.table_no:
        dup = CafeTable.query.filter(
            CafeTable.cafe_id == g.current_cafe_id,
            CafeTable.table_no == payload["table_no"],
            CafeTable.table_id != table.table_id,
        ).first()
        if dup is not None:
            raise ConflictError(f"Table '{payload['table_no']}' already exists")
        table.table_no = payload["table_no"]

    for field in ("label", "capacity", "is_active"):
        if field in payload:
            setattr(table, field, payload[field])

    db.session.commit()
    return {"table": table.to_dict(_frontend_base_url())}, 200


@role_required("owner", "manager")
def delete_table_handler(table_id: int):
    table = CafeTable.query.filter_by(cafe_id=g.current_cafe_id, table_id=table_id).first()
    if table is None:
        raise NotFoundError("Table not found")
    db.session.delete(table)
    db.session.commit()
    return {"message": "Table deleted"}, 200


# ---------------------------------------------------------------------------
# Shared Blueprint Route Registration Helper
# ---------------------------------------------------------------------------
def register_shared_routes(
    bp: Blueprint,
    *,
    include_register: bool = True,
    include_cafe_patch: bool = True,
    users_prefix: str = "/users",
    allow_user_write: bool = True,
    login_view_func=login_handler,
) -> None:
    """Mount shared auth, cafe, staff/users, menu, and order handlers on a blueprint."""
    # Auth & Cafe Settings
    if include_register:
        bp.add_url_rule("/register", view_func=register_cafe_owner_handler, methods=["POST"])
    bp.add_url_rule("/login", view_func=login_view_func, methods=["POST"])
    bp.add_url_rule("/me", view_func=me_handler, methods=["GET"])
    bp.add_url_rule("/change-password", view_func=change_password_handler, methods=["POST"])
    bp.add_url_rule("/cafe", view_func=get_cafe_handler, methods=["GET"])
    if include_cafe_patch:
        bp.add_url_rule("/cafe", view_func=update_cafe_handler, methods=["PATCH"])

    # Users / Staff
    bp.add_url_rule(users_prefix, view_func=list_users_handler, methods=["GET"])
    bp.add_url_rule(
        f"{users_prefix}/<int:user_id>", view_func=get_user_handler, methods=["GET"]
    )
    if allow_user_write:
        bp.add_url_rule(users_prefix, view_func=create_user_handler, methods=["POST"])
        bp.add_url_rule(
            f"{users_prefix}/<int:user_id>",
            view_func=update_user_handler,
            methods=["PATCH"],
        )
        bp.add_url_rule(
            f"{users_prefix}/<int:user_id>",
            view_func=delete_user_handler,
            methods=["DELETE"],
        )

    # Categories
    bp.add_url_rule("/categories", view_func=list_categories_handler, methods=["GET"])
    bp.add_url_rule("/categories", view_func=create_category_handler, methods=["POST"])
    bp.add_url_rule(
        "/categories/reorder", view_func=reorder_categories_handler, methods=["PATCH"]
    )
    bp.add_url_rule(
        "/categories/<int:category_id>",
        view_func=get_category_handler,
        methods=["GET"],
    )
    bp.add_url_rule(
        "/categories/<int:category_id>",
        view_func=update_category_handler,
        methods=["PATCH"],
    )
    bp.add_url_rule(
        "/categories/<int:category_id>",
        view_func=delete_category_handler,
        methods=["DELETE"],
    )

    # Menu Items
    bp.add_url_rule("/menu-items", view_func=list_menu_items_handler, methods=["GET"])
    bp.add_url_rule("/menu-items", view_func=create_menu_item_handler, methods=["POST"])
    bp.add_url_rule(
        "/menu-items/<int:item_id>", view_func=get_menu_item_handler, methods=["GET"]
    )
    bp.add_url_rule(
        "/menu-items/<int:item_id>", view_func=update_menu_item_handler, methods=["PATCH"]
    )
    bp.add_url_rule(
        "/menu-items/<int:item_id>/availability",
        view_func=toggle_menu_item_availability_handler,
        methods=["PATCH"],
    )
    bp.add_url_rule(
        "/menu-items/<int:item_id>",
        view_func=delete_menu_item_handler,
        methods=["DELETE"],
    )

    # Variants
    bp.add_url_rule(
        "/menu-items/<int:item_id>/variants",
        view_func=list_variants_handler,
        methods=["GET"],
    )
    bp.add_url_rule(
        "/menu-items/<int:item_id>/variants",
        view_func=add_variant_handler,
        methods=["POST"],
    )
    bp.add_url_rule(
        "/menu-items/<int:item_id>/variants",
        view_func=replace_variants_handler,
        methods=["PUT"],
    )
    bp.add_url_rule(
        "/menu-items/<int:item_id>/variants/<int:variant_id>",
        view_func=update_variant_handler,
        methods=["PATCH"],
    )
    bp.add_url_rule(
        "/menu-items/<int:item_id>/variants/<int:variant_id>",
        view_func=delete_variant_handler,
        methods=["DELETE"],
    )

    # Addon Groups & Addons
    bp.add_url_rule("/addon-groups", view_func=list_addon_groups_handler, methods=["GET"])
    bp.add_url_rule("/addon-groups", view_func=create_addon_group_handler, methods=["POST"])
    bp.add_url_rule(
        "/addon-groups/<int:group_id>",
        view_func=get_addon_group_handler,
        methods=["GET"],
    )
    bp.add_url_rule(
        "/addon-groups/<int:group_id>",
        view_func=update_addon_group_handler,
        methods=["PATCH"],
    )
    bp.add_url_rule(
        "/addon-groups/<int:group_id>",
        view_func=delete_addon_group_handler,
        methods=["DELETE"],
    )
    bp.add_url_rule(
        "/addon-groups/<int:group_id>/addons",
        view_func=add_addon_to_group_handler,
        methods=["POST"],
    )
    bp.add_url_rule(
        "/addons/<int:addon_id>", view_func=update_addon_handler, methods=["PATCH"]
    )
    bp.add_url_rule(
        "/addons/<int:addon_id>/availability",
        view_func=toggle_addon_availability_handler,
        methods=["PATCH"],
    )
    bp.add_url_rule(
        "/addons/<int:addon_id>", view_func=delete_addon_handler, methods=["DELETE"]
    )
    bp.add_url_rule(
        "/menu-items/<int:item_id>/addon-groups",
        view_func=replace_item_addon_groups_handler,
        methods=["PUT"],
    )

    # Orders Management
    bp.add_url_rule("/orders", view_func=list_orders_handler, methods=["GET"])
    bp.add_url_rule("/orders/<int:order_id>", view_func=get_order_handler, methods=["GET"])
    bp.add_url_rule(
        "/orders/<int:order_id>", view_func=update_order_handler, methods=["PATCH"]
    )
    bp.add_url_rule(
        "/orders/<int:order_id>/status",
        view_func=update_order_status_handler,
        methods=["PATCH"],
    )
    bp.add_url_rule(
        "/orders/<int:order_id>/payment",
        view_func=update_order_payment_handler,
        methods=["PATCH"],
    )
    bp.add_url_rule(
        "/orders/<int:order_id>/cancel", view_func=cancel_order_handler, methods=["POST"]
    )

    # Tables & QR
    bp.add_url_rule("/tables", view_func=list_tables_handler, methods=["GET"])
    bp.add_url_rule("/tables", view_func=create_table_handler, methods=["POST"])
    bp.add_url_rule("/tables/bulk", view_func=bulk_create_tables_handler, methods=["POST"])
    bp.add_url_rule("/tables/<int:table_id>", view_func=update_table_handler, methods=["PATCH"])
    bp.add_url_rule("/tables/<int:table_id>", view_func=delete_table_handler, methods=["DELETE"])


register_shared_routes(
    admin_bp,
    include_register=True,
    include_cafe_patch=True,
    users_prefix="/users",
    allow_user_write=True,
    login_view_func=admin_cafe_login_handler,
)
