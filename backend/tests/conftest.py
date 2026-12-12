import pytest
from sqlalchemy import event
from sqlalchemy.engine import Engine

from app import create_app
from app.extensions import db


@event.listens_for(Engine, "connect")
def _set_sqlite_pragma(dbapi_connection, connection_record):
    # Enforce ON DELETE CASCADE / SET NULL during SQLite test runs
    module_name = type(dbapi_connection).__module__
    if module_name.startswith("sqlite3"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


@pytest.fixture()
def app():
    application = create_app("testing")
    with application.app_context():
        db.create_all()
        yield application
        db.session.remove()
        db.drop_all()


@pytest.fixture()
def client(app):
    return app.test_client()


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def register_cafe_owner(
    client,
    cafe_name: str = "Demo Roasters",
    owner_name: str = "Alice Owner",
    email: str = "alice@demo.test",
    password: str = "Secret@123",
    tax_percent: float = 5.0,
    slug: str | None = None,
):
    payload = {
        "cafe_name": cafe_name,
        "owner_name": owner_name,
        "email": email,
        "password": password,
        "tax_percent": tax_percent,
    }
    if slug is not None:
        payload["slug"] = slug
    res = client.post("/auth/register", json=payload)
    assert res.status_code == 201, res.get_json()
    return res.get_json()
