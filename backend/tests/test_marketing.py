import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool
from sqlalchemy.orm import sessionmaker

from app.main import app
from app.marketing.database import Base, get_db
from app.marketing import models
from app.marketing.router import hash_password


@pytest.fixture()
def client(monkeypatch):
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    Base.metadata.create_all(engine)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    monkeypatch.setenv("MARKETING_ADMIN_EMAIL", "admin@clarioft.test")
    monkeypatch.setenv("MARKETING_ADMIN_PASSWORD_HASH", hash_password("correct horse battery staple"))
    monkeypatch.setenv("MARKETING_COOKIE_SECURE", "false")

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def login(client):
    response = client.post(
        "/api/marketing/auth/login",
        json={"email": "admin@clarioft.test", "password": "correct horse battery staple"},
    )
    assert response.status_code == 200
    return client.cookies.get("clarioft_marketing_csrf")


def test_marketing_routes_require_authentication(client):
    assert client.get("/api/marketing/posts").status_code == 401
    assert client.get("/api/marketing/connections").status_code == 401


def test_login_rejects_wrong_password(client):
    response = client.post(
        "/api/marketing/auth/login",
        json={"email": "admin@clarioft.test", "password": "incorrect password long enough"},
    )
    assert response.status_code == 401


def test_post_requires_csrf_and_can_be_saved(client):
    csrf = login(client)
    payload = {
        "title": "Clarioft launch",
        "caption": "Introducing practical business technology for Kenyan businesses.",
        "platforms": ["Facebook", "LinkedIn"],
    }
    assert client.post("/api/marketing/posts", json=payload).status_code == 403
    response = client.post(
        "/api/marketing/posts",
        json=payload,
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 201
    data = response.json()
    assert data["status"] == "draft"
    assert data["revision"] == 1
    assert data["approved_revision"] is None
    assert client.get("/api/marketing/posts").json()[0]["id"] == data["id"]


def test_approval_is_invalidated_when_post_is_edited(client):
    csrf = login(client)
    headers = {"X-CSRF-Token": csrf}
    created = client.post(
        "/api/marketing/posts",
        json={
            "title": "Clarioft launch",
            "caption": "Introducing practical business technology for Kenyan businesses.",
            "platforms": ["Facebook"],
        },
        headers=headers,
    )
    post_id = created.json()["id"]
    approved = client.post(f"/api/marketing/posts/{post_id}/approve", headers=headers)
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"
    assert approved.json()["approved_revision"] == 1

    edited = client.patch(
        f"/api/marketing/posts/{post_id}",
        json={"caption": "Updated campaign caption with a changed message."},
        headers=headers,
    )
    assert edited.status_code == 200
    assert edited.json()["status"] == "draft"
    assert edited.json()["revision"] == 2
    assert edited.json()["approved_revision"] is None


def test_publish_endpoint_is_explicitly_disabled(client):
    csrf = login(client)
    headers = {"X-CSRF-Token": csrf}
    created = client.post(
        "/api/marketing/posts",
        json={
            "title": "Clarioft launch",
            "caption": "Introducing practical business technology for Kenyan businesses.",
            "platforms": ["Facebook"],
        },
        headers=headers,
    )
    response = client.post(
        f"/api/marketing/posts/{created.json()['id']}/publish",
        headers=headers,
    )
    assert response.status_code == 501


def test_duplicate_platforms_are_rejected(client):
    csrf = login(client)
    response = client.post(
        "/api/marketing/posts",
        json={
            "title": "Duplicate platform",
            "caption": "A caption with a sufficient number of characters.",
            "platforms": ["Facebook", "Facebook"],
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 422


def test_ai_caption_generation_requires_authentication(client):
    response = client.post(
        "/api/marketing/ai/generate-caption",
        json={"brief": "Explain the value of a simple retail POS system.", "platforms": ["Facebook"]},
    )
    assert response.status_code == 401


def test_ai_caption_generation_requires_local_model_configuration(client, monkeypatch):
    monkeypatch.delenv("MARKETING_OLLAMA_MODEL", raising=False)
    csrf = login(client)
    response = client.post(
        "/api/marketing/ai/generate-caption",
        json={"brief": "Explain the value of a simple retail POS system.", "platforms": ["Facebook"]},
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 503
    assert "Local AI is not configured" in response.json()["detail"]


def test_ai_status_requires_authentication(client):
    assert client.get("/api/marketing/ai/status").status_code == 401


def test_ai_status_reports_local_model_unconfigured(client, monkeypatch):
    monkeypatch.delenv("MARKETING_OLLAMA_MODEL", raising=False)
    login(client)
    response = client.get("/api/marketing/ai/status")
    assert response.status_code == 200
    assert response.json()["configured"] is False
    assert response.json()["provider"] == "Ollama (local)"


def test_mcp_endpoint_requires_bearer_token(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough")
    response = client.post("/api/marketing/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert response.status_code == 401


def test_mcp_initialize_and_list_tools(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough")
    headers = {"Authorization": "Bearer test-secret-token-long-enough"}
    initialized = client.post("/api/marketing/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "test", "version": "1.0"}}})
    assert initialized.status_code == 200
    assert initialized.json()["result"]["serverInfo"]["name"] == "clarioft-marketing-studio"
    listed = client.post("/api/marketing/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    names = [tool["name"] for tool in listed.json()["result"]["tools"]]
    assert "create_campaign_bundle" in names
    assert "create_post" in names
    assert "update_post" in names


def test_mcp_campaign_bundle_saves_posts_as_drafts(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough")
    headers = {"Authorization": "Bearer test-secret-token-long-enough"}
    response = client.post("/api/marketing/mcp", headers=headers, json={
        "jsonrpc": "2.0", "id": 3, "method": "tools/call",
        "params": {"name": "create_campaign_bundle", "arguments": {
            "name": "ChatGPT test campaign",
            "posts": [
                {"title": "Facebook test post", "caption": "A practical caption for a test campaign.", "platforms": ["Facebook"]},
                {"title": "LinkedIn test post", "caption": "A professional caption for a test campaign.", "platforms": ["LinkedIn"]}
            ]
        }}
    })
    assert response.status_code == 200
    payload = json.loads(response.json()["result"]["content"][0]["text"])
    assert payload["saved_as"] == "draft"
    assert len(payload["posts"]) == 2
    assert all(item["status"] == "draft" for item in payload["posts"])


def test_authenticated_campaign_import_is_atomic_and_saves_drafts(client):
    csrf = login(client)
    response = client.post("/api/marketing/campaigns/import", headers={"X-CSRF-Token": csrf}, json={
        "name": "ChatGPT campaign import",
        "description": "Campaign created with ChatGPT and reviewed before saving.",
        "posts": [
            {"title": "Facebook post", "caption": "A useful caption for Facebook.", "platforms": ["Facebook"]},
            {"title": "Instagram post", "caption": "A useful caption for Instagram.", "platforms": ["Instagram"]}
        ]
    })
    assert response.status_code == 201
    payload = response.json()
    assert payload["saved_as"] == "draft"
    assert len(payload["posts"]) == 2
    assert all(post["status"] == "draft" for post in payload["posts"])
