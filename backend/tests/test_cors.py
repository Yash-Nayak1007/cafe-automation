from app import create_app
from app.config import DEFAULT_CORS_ORIGINS, _parse_origins


def test_cors_preflight_allows_netlify_origin(client):
    res = client.options(
        "/auth/login",
        headers={
            "Origin": "https://cafe-automation-oox9.netlify.app",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,authorization",
        },
    )
    assert res.status_code in (200, 204)
    assert (
        res.headers.get("Access-Control-Allow-Origin")
        == "https://cafe-automation-oox9.netlify.app"
    )
    allowed_methods = {
        m.strip().upper()
        for m in (res.headers.get("Access-Control-Allow-Methods") or "").split(",")
        if m.strip()
    }
    for method in ("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"):
        assert method in allowed_methods

    allowed_headers = {
        h.strip().lower()
        for h in (res.headers.get("Access-Control-Allow-Headers") or "").split(",")
        if h.strip()
    }
    assert "content-type" in allowed_headers
    assert "authorization" in allowed_headers
    assert res.headers.get("Access-Control-Max-Age") == "600"


def test_cors_preflight_blocks_disallowed_origin(client):
    res = client.options(
        "/auth/login",
        headers={
            "Origin": "https://disallowed.example.com",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,authorization",
        },
    )
    assert res.headers.get("Access-Control-Allow-Origin") is None

    protected_res = client.options(
        "/auth/me",
        headers={
            "Origin": "https://cafe-automation-oox9.netlify.app",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )
    assert protected_res.status_code in (200, 204)
    assert (
        protected_res.headers.get("Access-Control-Allow-Origin")
        == "https://cafe-automation-oox9.netlify.app"
    )


def test_cors_headers_on_error_responses(app, client):
    origin = "https://cafe-automation-oox9.netlify.app"

    @app.get("/_test_cors_500")
    def _boom():
        raise RuntimeError("boom")

    res_401 = client.get("/auth/me", headers={"Origin": origin})
    assert res_401.status_code == 401
    assert res_401.headers.get("Access-Control-Allow-Origin") == origin

    res_404 = client.get("/nonexistent-cors-check", headers={"Origin": origin})
    assert res_404.status_code == 404
    assert res_404.headers.get("Access-Control-Allow-Origin") == origin

    res_500 = client.get("/_test_cors_500", headers={"Origin": origin})
    assert res_500.status_code == 500
    assert res_500.headers.get("Access-Control-Allow-Origin") == origin


def test_cors_origins_env_parsing_and_fallback(monkeypatch):
    monkeypatch.setattr(
        "app.services.super_admin_service.ensure_bootstrap_super_admin",
        lambda: None,
    )
    assert _parse_origins(None) == DEFAULT_CORS_ORIGINS
    assert _parse_origins("") == DEFAULT_CORS_ORIGINS
    assert _parse_origins(" , * ") == DEFAULT_CORS_ORIGINS
    assert _parse_origins(
        " https://cafe-automation-oox9.netlify.app/ , http://localhost:5173/ , * "
    ) == ["https://cafe-automation-oox9.netlify.app", "http://localhost:5173"]

    monkeypatch.setenv("CORS_ORIGINS", "https://cafe-automation-oox9.netlify.app/")
    prod_app = create_app("production")
    assert prod_app.config["CORS_ORIGINS"] == ["https://cafe-automation-oox9.netlify.app"]

    prod_client = prod_app.test_client()
    ok = prod_client.options(
        "/auth/login",
        headers={
            "Origin": "https://cafe-automation-oox9.netlify.app",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,authorization",
        },
    )
    assert ok.status_code in (200, 204)
    assert (
        ok.headers.get("Access-Control-Allow-Origin")
        == "https://cafe-automation-oox9.netlify.app"
    )
    bad = prod_client.options(
        "/auth/login",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert bad.headers.get("Access-Control-Allow-Origin") is None

    monkeypatch.setenv("CORS_ORIGINS", "")
    fallback_app = create_app("production")
    assert fallback_app.config["CORS_ORIGINS"] == DEFAULT_CORS_ORIGINS

    monkeypatch.setenv("CORS_ORIGINS", "https://env-override.example.com/")
    dev_app = create_app("development")
    assert dev_app.config["CORS_ORIGINS"] == ["https://env-override.example.com"]
