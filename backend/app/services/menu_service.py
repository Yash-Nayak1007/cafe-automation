from sqlalchemy import func
from sqlalchemy.orm import joinedload

from app.extensions import db
from app.models.addon import Addon, AddonGroup, ItemAddonGroup
from app.models.category import Category
from app.models.menu_item import MenuItem
from app.models.variant import ItemVariant
from app.utils.error_handlers import BadRequestError, ConflictError, NotFoundError


def get_cafe_category(cafe_id: int, category_id: int) -> Category:
    category = Category.query.filter_by(cafe_id=cafe_id, category_id=category_id).first()
    if category is None:
        raise NotFoundError("Category not found")
    return category


def ensure_unique_category_name(
    cafe_id: int, name: str, exclude_category_id: int | None = None
) -> None:
    query = Category.query.filter(
        Category.cafe_id == cafe_id,
        func.lower(Category.name) == name.strip().lower(),
    )
    if exclude_category_id is not None:
        query = query.filter(Category.category_id != exclude_category_id)
    if query.first() is not None:
        raise ConflictError(f"Category '{name}' already exists for this cafe")


def delete_empty_category(cafe_id: int, category_id: int) -> None:
    category = get_cafe_category(cafe_id, category_id)
    active_items_count = MenuItem.query.filter_by(
        cafe_id=cafe_id, category_id=category_id, is_deleted=False
    ).count()
    if active_items_count > 0:
        raise ConflictError("Cannot delete a category that still contains menu items")

    # Detach any soft-deleted historical items before removing the category
    MenuItem.query.filter_by(
        cafe_id=cafe_id, category_id=category_id, is_deleted=True
    ).update({"category_id": None})
    db.session.delete(category)
    db.session.commit()


def get_cafe_menu_item(
    cafe_id: int, item_id: int, include_relations: bool = False
) -> MenuItem:
    query = MenuItem.query.filter_by(
        cafe_id=cafe_id, item_id=item_id, is_deleted=False
    )
    if include_relations:
        query = query.options(
            joinedload(MenuItem.category),
            joinedload(MenuItem.variants),
            joinedload(MenuItem.addon_groups).joinedload(AddonGroup.addons),
        )
    item = query.first()
    if item is None:
        raise NotFoundError("Menu item not found")
    return item


def ensure_unique_menu_item_name(
    cafe_id: int, name: str, exclude_item_id: int | None = None
) -> None:
    query = MenuItem.query.filter(
        MenuItem.cafe_id == cafe_id,
        MenuItem.is_deleted.is_(False),
        func.lower(MenuItem.name) == name.strip().lower(),
    )
    if exclude_item_id is not None:
        query = query.filter(MenuItem.item_id != exclude_item_id)
    if query.first() is not None:
        raise ConflictError(f"Menu item '{name}' already exists in this cafe")


def attach_addon_groups_to_item(
    cafe_id: int, item: MenuItem, addon_group_ids: list[int]
) -> MenuItem:
    unique_ids = list(dict.fromkeys(addon_group_ids))
    if not unique_ids:
        item.addon_groups = []
        return item

    groups = AddonGroup.query.filter(
        AddonGroup.cafe_id == cafe_id,
        AddonGroup.group_id.in_(unique_ids),
    ).all()
    found_map = {g.group_id: g for g in groups}
    missing = [gid for gid in unique_ids if gid not in found_map]
    if missing:
        raise NotFoundError(f"Addon group(s) not found in this cafe: {missing}")

    item.addon_groups = [found_map[gid] for gid in unique_ids]
    return item


def replace_item_variants(
    item: MenuItem, variants_data: list[dict]
) -> list[ItemVariant]:
    labels = [v["label"].strip().lower() for v in variants_data]
    if len(labels) != len(set(labels)):
        raise ConflictError("Variant labels must be unique per menu item")

    ItemVariant.query.filter_by(item_id=item.item_id).delete(synchronize_session=False)
    db.session.flush()

    default_seen = False
    new_variants: list[ItemVariant] = []
    for entry in variants_data:
        is_default = bool(entry.get("is_default", False))
        if is_default:
            if default_seen:
                raise BadRequestError("Only one variant can be marked as default")
            default_seen = True
        variant = ItemVariant(
            item_id=item.item_id,
            label=entry["label"],
            price=entry["price"],
            is_default=is_default,
        )
        db.session.add(variant)
        new_variants.append(variant)

    db.session.flush()
    return new_variants


def get_cafe_addon_group(cafe_id: int, group_id: int) -> AddonGroup:
    group = (
        AddonGroup.query.options(joinedload(AddonGroup.addons))
        .filter_by(cafe_id=cafe_id, group_id=group_id)
        .first()
    )
    if group is None:
        raise NotFoundError("Addon group not found")
    return group


def get_cafe_addon(cafe_id: int, addon_id: int) -> Addon:
    addon = (
        Addon.query.join(AddonGroup, Addon.group_id == AddonGroup.group_id)
        .filter(AddonGroup.cafe_id == cafe_id, Addon.addon_id == addon_id)
        .first()
    )
    if addon is None:
        raise NotFoundError("Addon not found")
    return addon
