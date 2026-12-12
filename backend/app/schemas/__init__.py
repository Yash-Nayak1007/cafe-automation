from app.schemas.auth_schema import ChangePasswordSchema, LoginSchema, RegisterSchema
from app.schemas.cafe_schema import CafeUpdateSchema
from app.schemas.discount_schema import DiscountCreateSchema, DiscountUpdateSchema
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
    CustomerOrderCreateSchema,
    OrderPaymentUpdateSchema,
    OrderQuoteSchema,
    OrderStatusUpdateSchema,
)
from app.schemas.payment_schema import PaymentCreateOrderSchema, PaymentVerifySchema
from app.schemas.user_schema import UserActiveSchema, UserCreateSchema, UserUpdateSchema

__all__ = [
    "RegisterSchema",
    "LoginSchema",
    "ChangePasswordSchema",
    "CafeUpdateSchema",
    "UserCreateSchema",
    "UserUpdateSchema",
    "UserActiveSchema",
    "CategoryCreateSchema",
    "CategoryUpdateSchema",
    "CategoryReorderSchema",
    "MenuItemCreateSchema",
    "MenuItemUpdateSchema",
    "AvailabilityToggleSchema",
    "VariantInputSchema",
    "VariantUpdateSchema",
    "VariantReplaceSchema",
    "AddonGroupCreateSchema",
    "AddonGroupUpdateSchema",
    "AddonCreateSchema",
    "AddonUpdateSchema",
    "ItemAddonGroupsAttachSchema",
    "DiscountCreateSchema",
    "DiscountUpdateSchema",
    "OrderQuoteSchema",
    "CustomerOrderCreateSchema",
    "AdminOrderUpdateSchema",
    "OrderStatusUpdateSchema",
    "OrderPaymentUpdateSchema",
    "PaymentCreateOrderSchema",
    "PaymentVerifySchema",
]
