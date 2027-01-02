from app.routes.admin import admin_bp
from app.routes.auth import auth_bp
from app.routes.customer import customer_bp
from app.routes.food_court import food_court_bp
from app.routes.manager import manager_bp
from app.routes.owner import owner_bp
from app.routes.stall import stall_bp
from app.routes.super_admin import super_admin_bp
from app.routes.webhooks import webhooks_bp

__all__ = [
    "auth_bp",
    "admin_bp",
    "owner_bp",
    "manager_bp",
    "customer_bp",
    "food_court_bp",
    "stall_bp",
    "super_admin_bp",
    "webhooks_bp",
]
