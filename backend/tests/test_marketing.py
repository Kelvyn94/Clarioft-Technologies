import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.main import app
from app.marketing.database import Base, configure_database, get_db
from app.marketing import models
from app.marketing.router import hash_password


@pytest.fixture(scope="module")
def _shared_test_client():
    # MCP's Streamable HTTP session manager is intentionally started once per app lifespan.
    with TestClient(app, base_url="http://localhost") as test_client:
        yield test_client


@pytest.fixture()
def client(_shared_test_client, monkeypatch, tmp_path):
    database_path = tmp_path / "marketing-test.db"
    database_url = f"sqlite:///{database_path.as_posix()}"
    engine = create_engine(database_url, connect_args={"check_same_thread": False})
    TestingSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    Base.metadata.create_all(engine)
    configure_database(database_url, reset=True)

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

    yield _shared_test_client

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
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough-0123456789")
    response = client.post("/api/marketing/mcp", headers={"Accept": "application/json, text/event-stream"}, json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert response.status_code == 401


def test_mcp_initialize_and_list_tools(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough-0123456789")
    headers = {"Authorization": "Bearer test-secret-token-long-enough-0123456789", "Accept": "application/json, text/event-stream"}
    initialized = client.post("/api/marketing/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "test", "version": "1.0"}}})
    assert initialized.status_code == 200
    assert initialized.json()["result"]["serverInfo"]["name"] == "clarioft-marketing-studio"
    headers["MCP-Protocol-Version"] = initialized.json()["result"]["protocolVersion"]
    listed = client.post("/api/marketing/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    names = [tool["name"] for tool in listed.json()["result"]["tools"]]
    assert "create_campaign_bundle" in names
    assert "create_post" in names
    assert "update_post" in names
    assert "get_brand_identity" in names


def test_mcp_brand_identity_is_available_as_a_tool(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough-0123456789")
    headers = {
        "Authorization": "Bearer test-secret-token-long-enough-0123456789",
        "Accept": "application/json, text/event-stream",
    }
    response = client.post("/api/marketing/mcp", headers=headers, json={
        "jsonrpc": "2.0",
        "id": 12,
        "method": "tools/call",
        "params": {"name": "get_brand_identity", "arguments": {}},
    })
    assert response.status_code == 200
    result = response.json()["result"]
    payload = json.loads(result["content"][0]["text"])
    guide = payload["brand_guide"]
    assert payload["source"] == "BRAND.md"
    assert payload["resource_uri"] == "clarioft://brand/identity"
    assert "Clarioft Technologies" in guide
    assert "Simplifying Business Through Technology" in guide
    assert "#19C6B1" in guide
    assert "#101F30" in guide


def test_mcp_brand_assets_returns_exact_public_svg_urls(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough-0123456789")
    headers = {
        "Authorization": "Bearer test-secret-token-long-enough-0123456789",
        "Accept": "application/json, text/event-stream",
    }
    response = client.post("/api/marketing/mcp", headers=headers, json={
        "jsonrpc": "2.0", "id": 13, "method": "tools/call",
        "params": {"name": "get_brand_assets", "arguments": {}},
    })
    assert response.status_code == 200
    payload = json.loads(response.json()["result"]["content"][0]["text"])
    assets = {item["name"]: item for item in payload["assets"]}
    assert assets["official_three_bar_mark"]["url"].endswith("/brand/clarioft-mark.svg")
    assert assets["official_horizontal_lockup"]["url"].endswith("/brand/clarioft-logo.svg")
    assert payload["colours"]["teal"] == "#19C6B1"


def test_mcp_campaign_bundle_saves_posts_as_drafts(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough-0123456789")
    headers = {"Authorization": "Bearer test-secret-token-long-enough-0123456789", "Accept": "application/json, text/event-stream"}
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


def test_mcp_normalizes_platform_names_case_insensitively(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough-0123456789")
    headers = {
        "Authorization": "Bearer test-secret-token-long-enough-0123456789",
        "Accept": "application/json, text/event-stream",
    }
    response = client.post("/api/marketing/mcp", headers=headers, json={
        "jsonrpc": "2.0", "id": 14, "method": "tools/call",
        "params": {"name": "create_post", "arguments": {
            "title": "Normalized platform test",
            "caption": "A platform normalization test draft.",
            "platforms": ["facebook", "LINKEDIN"],
        }},
    })
    assert response.status_code == 200
    payload = json.loads(response.json()["result"]["content"][0]["text"])
    assert payload["platforms"] == ["Facebook", "LinkedIn"]
    assert payload["status"] == "draft"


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


def test_mcp_exposes_read_only_brand_identity_resource(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough-0123456789")
    headers = {"Authorization": "Bearer test-secret-token-long-enough-0123456789", "Accept": "application/json, text/event-stream"}
    listed = client.post("/api/marketing/mcp", headers=headers, json={
        "jsonrpc": "2.0", "id": 10, "method": "resources/list"
    })
    assert listed.status_code == 200
    resources = listed.json()["result"]["resources"]
    assert resources[0]["uri"] == "clarioft://brand/identity"

    read = client.post("/api/marketing/mcp", headers=headers, json={
        "jsonrpc": "2.0", "id": 11, "method": "resources/read",
        "params": {"uri": "clarioft://brand/identity"}
    })
    assert read.status_code == 200
    brand_text = read.json()["result"]["contents"][0]["text"]
    assert "#19C6B1" in brand_text
    assert "three-bar" in brand_text.lower() or "three teal" in brand_text.lower()


def test_mcp_rejects_get_transport_probe(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough-0123456789")
    # An unauthenticated GET must be rejected before the SDK opens an SSE stream.
    response = client.get("/api/marketing/mcp")
    assert response.status_code == 401


def test_media_endpoints_validate_canva_urls_and_link_assets_to_posts(client):
    csrf = login(client)
    headers = {"X-CSRF-Token": csrf}
    created = client.post("/api/marketing/posts", headers=headers, json={
        "title": "Retail stock control",
        "caption": "Help your team keep stock records clearer.",
        "platforms": ["Facebook"],
    })
    post_id = created.json()["id"]
    invalid = client.post(f"/api/marketing/posts/{post_id}/media", headers=headers, json={
        "asset_type": "image", "title": "Invalid link", "share_url": "https://evil.example/design/123"
    })
    assert invalid.status_code == 422
    invalid_preview = client.post(f"/api/marketing/posts/{post_id}/media", headers=headers, json={
        "asset_type": "image", "title": "Invalid preview",
        "share_url": "https://www.canva.com/design/DAF-example/share",
        "preview_url": "https://evil.example/image.png",
    })
    assert invalid_preview.status_code == 422
    attached = client.post(f"/api/marketing/posts/{post_id}/media", headers=headers, json={
        "asset_type": "image", "title": "Retail stock visual",
        "share_url": "https://www.canva.com/design/DAF-example/share",
        "preview_url": "https://media.canva.com/v2/document-image/example",
    })
    assert attached.status_code == 201
    assert attached.json()["post_id"] == post_id
    fetched = client.get(f"/api/marketing/posts/{post_id}")
    assert fetched.status_code == 200
    assert len(fetched.json()["media_assets"]) == 1
    assert fetched.json()["media_assets"][0]["title"] == "Retail stock visual"
    removed = client.delete(f"/api/marketing/posts/{post_id}/media/{attached.json()['id']}", headers=headers)
    assert removed.status_code == 204
    assert client.get(f"/api/marketing/posts/{post_id}").json()["media_assets"] == []


def test_carousel_requires_exactly_three_pages(client):
    csrf = login(client)
    post = client.post("/api/marketing/posts", headers={"X-CSRF-Token": csrf}, json={
        "title": "Carousel test", "caption": "A useful three slide carousel test.", "platforms": ["LinkedIn"]
    }).json()
    response = client.post(f"/api/marketing/posts/{post['id']}/media", headers={"X-CSRF-Token": csrf}, json={
        "asset_type": "carousel", "title": "Three slide guide",
        "share_url": "https://www.canva.com/design/DAF-example/share", "page_count": 4
    })
    assert response.status_code == 422


def test_reject_post_requires_auth_and_can_be_edited_back_to_draft(client):
    csrf = login(client)
    headers = {"X-CSRF-Token": csrf}
    post = client.post("/api/marketing/posts", headers=headers, json={
        "title": "Review test", "caption": "A complete post ready for review.", "platforms": ["LinkedIn"]
    }).json()
    rejected = client.post(f"/api/marketing/posts/{post['id']}/reject", headers=headers)
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "rejected"
    assert rejected.json()["approved_revision"] is None
    revised = client.patch(f"/api/marketing/posts/{post['id']}", headers=headers, json={
        "caption": "An improved caption after reviewer feedback."
    })
    assert revised.status_code == 200
    assert revised.json()["status"] == "draft"
    assert revised.json()["revision"] == 2


def test_mcp_exposes_media_tools_without_removing_existing_tools(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough-0123456789")
    headers = {"Authorization": "Bearer test-secret-token-long-enough-0123456789", "Accept": "application/json, text/event-stream"}
    initialized = client.post("/api/marketing/mcp", headers=headers, json={
        "jsonrpc": "2.0", "id": 31, "method": "initialize",
        "params": {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "test", "version": "1.0"}}
    })
    assert initialized.status_code == 200
    headers["MCP-Protocol-Version"] = initialized.json()["result"]["protocolVersion"]
    listed = client.post("/api/marketing/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 32, "method": "tools/list"})
    names = {tool["name"] for tool in listed.json()["result"]["tools"]}
    assert {"list_campaigns", "list_posts", "create_post", "update_post", "get_brand_identity"} <= names
    assert {"attach_media_to_post", "list_post_media", "remove_post_media"} <= names


def test_vertical_video_media_requires_9_16_metadata(client):
    csrf = login(client)
    headers = {"X-CSRF-Token": csrf}
    post = client.post("/api/marketing/posts", headers=headers, json={
        "title": "Vertical video test", "caption": "A vertical video media validation test.", "platforms": ["Instagram"]
    }).json()
    base = {
        "asset_type": "video", "title": "Vertical retail video",
        "share_url": "https://www.canva.com/design/DAF-example/share",
        "duration_seconds": 15,
    }
    invalid = client.post(f"/api/marketing/posts/{post['id']}/media", headers=headers, json=base)
    assert invalid.status_code == 422
    valid = client.post(f"/api/marketing/posts/{post['id']}/media", headers=headers, json={
        **base, "metadata": {"width": 768, "height": 1344}
    })
    assert valid.status_code == 201
    assert valid.json()["metadata"]["aspect_ratio"] == "768:1344"
    assert valid.json()["width"] == 768
    assert valid.json()["height"] == 1344


def test_standalone_canva_asset_can_attach_without_share_url_and_keeps_dimensions(client):
    csrf = login(client)
    headers = {"X-CSRF-Token": csrf}
    post = client.post("/api/marketing/posts", headers=headers, json={
        "title": "Standalone Canva video", "caption": "A standalone Canva video attachment test.", "platforms": ["Instagram"]
    }).json()
    attached = client.post(f"/api/marketing/posts/{post['id']}/media", headers=headers, json={
        "asset_type": "video",
        "title": "Clarioft Retail Stock Control - Vertical Explainer",
        "external_asset_id": "VAHeElI1KmE",
        "preview_url": "https://media.canva.com/v2/files/thumbnail.jpg",
        "duration_seconds": 15,
        "metadata": {"width": 768, "height": 1344}
    })
    assert attached.status_code == 201
    result = attached.json()
    assert result["share_url"] is None
    assert result["external_asset_id"] == "VAHeElI1KmE"
    assert result["width"] == 768
    assert result["height"] == 1344
    assert result["metadata"]["aspect_ratio"] == "768:1344"
    assert client.get(f"/api/marketing/posts/{post['id']}").json()["media_assets"][0]["id"] == result["id"]


def test_standalone_canva_asset_requires_asset_id_when_share_url_missing(client):
    csrf = login(client)
    headers = {"X-CSRF-Token": csrf}
    post = client.post("/api/marketing/posts", headers=headers, json={
        "title": "Missing Canva identifier", "caption": "A test for required media identifiers.", "platforms": ["Instagram"]
    }).json()
    response = client.post(f"/api/marketing/posts/{post['id']}/media", headers=headers, json={
        "asset_type": "video", "title": "Missing identifier", "duration_seconds": 15,
        "metadata": {"width": 768, "height": 1344}
    })
    assert response.status_code == 422
    assert "Canva share URL or a Canva asset ID" in response.json()["detail"]


def test_mcp_attaches_standalone_canva_asset_without_share_url(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough-0123456789")
    headers = {"Authorization": "Bearer test-secret-token-long-enough-0123456789", "Accept": "application/json, text/event-stream"}
    post = client.post("/api/marketing/posts", headers={"X-CSRF-Token": login(client)}, json={
        "title": "MCP standalone asset", "caption": "A draft for standalone Canva media.", "platforms": ["Instagram"]
    }).json()
    response = client.post("/api/marketing/mcp", headers=headers, json={
        "jsonrpc": "2.0", "id": 88, "method": "tools/call",
        "params": {"name": "attach_media_to_post", "arguments": {
            "post_id": post["id"], "asset_type": "video",
            "title": "Clarioft vertical test video",
            "external_asset_id": "VAHeElI1KmE",
            "preview_url": "https://media.canva.com/v2/files/thumbnail.jpg",
            "duration_seconds": 15,
            "metadata": {"width": 768, "height": 1344}
        }}
    })
    assert response.status_code == 200
    payload = json.loads(response.json()["result"]["content"][0]["text"])
    assert payload["external_asset_id"] == "VAHeElI1KmE"
    assert payload["share_url"] is None
    assert payload["metadata"]["aspect_ratio"] == "768:1344"


def test_mcp_campaign_bundle_persists_sector_and_target_audience(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough-0123456789")
    headers = {
        "Authorization": "Bearer test-secret-token-long-enough-0123456789",
        "Accept": "application/json, text/event-stream",
    }
    response = client.post("/api/marketing/mcp", headers=headers, json={
        "jsonrpc": "2.0", "id": 101, "method": "tools/call",
        "params": {"name": "create_campaign_bundle", "arguments": {
            "name": "Retail stock visibility",
            "description": "Practical stock-control education for Kenyan SMEs.",
            "sector": "retail_wholesale",
            "target_audience": "Independent retailers and wholesalers",
            "posts": [
                {"title": "Know what is in stock", "caption": "A useful draft for retail teams.", "platforms": ["Facebook"]},
                {"title": "Bulk stock visibility", "caption": "A useful draft for wholesale teams.", "platforms": ["LinkedIn"]},
            ],
        }},
    })
    assert response.status_code == 200
    payload = json.loads(response.json()["result"]["content"][0]["text"])
    assert payload["sector"] == "retail_wholesale"
    assert payload["target_audience"] == "Independent retailers and wholesalers"
    assert payload["description"] == "Practical stock-control education for Kenyan SMEs."
    assert payload["saved_as"] == "draft"
    assert all(item["status"] == "draft" for item in payload["posts"])


def test_rest_campaign_sector_metadata_filter_and_templates(client):
    csrf = login(client)
    headers = {"X-CSRF-Token": csrf}
    created = client.post("/api/marketing/campaigns", headers=headers, json={
        "name": "Clinic workflow education",
        "description": "Practical administrative workflow content.",
        "sector": "healthcare",
        "target_audience": "Clinic administrators",
    })
    assert created.status_code == 201
    assert created.json()["sector"] == "healthcare"
    assert created.json()["target_audience"] == "Clinic administrators"
    assert created.json()["description"] == "Practical administrative workflow content."

    filtered = client.get("/api/marketing/campaigns?sector=healthcare")
    assert filtered.status_code == 200
    assert any(item["id"] == created.json()["id"] for item in filtered.json())
    assert client.get("/api/marketing/campaigns?sector=education").json() == []

    templates = client.get("/api/marketing/campaign-templates")
    assert templates.status_code == 200
    assert {item["sector"] for item in templates.json()} >= {
        "retail_wholesale", "healthcare", "education", "hardware",
        "agriculture", "professional_services", "general_sme",
    }


def test_analytics_status_is_authenticated_and_explicitly_not_connected(client):
    assert client.get("/api/marketing/analytics/status").status_code == 401
    login(client)
    response = client.get("/api/marketing/analytics/status")
    assert response.status_code == 200
    payload = response.json()
    assert payload["enabled"] is False
    assert payload["storage_ready"] is True
    assert payload["missing_storage_objects"] == []
    assert payload["source_connections"] == []
    assert "qualified_enquiries" in payload["supported_metrics"]
    assert "post_id" in payload["required_dimensions"]



def test_analytics_import_requires_authentication(client):
    response = client.post(
        "/api/marketing/analytics/import",
        content="post_id,platform,metric_name,metric_value,reporting_date\n",
        headers={"Content-Type": "text/csv"},
    )
    assert response.status_code == 401
    assert client.get("/api/marketing/analytics/summary").status_code == 401


def test_analytics_csv_import_is_aggregate_only_and_summarized(client):
    csrf = login(client)
    headers = {"X-CSRF-Token": csrf, "Content-Type": "text/csv"}
    created = client.post(
        "/api/marketing/posts",
        json={
            "title": "Analytics test post",
            "caption": "Aggregate metrics test content for campaign analytics.",
            "platforms": ["Facebook"],
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert created.status_code == 201
    post_id = created.json()["id"]
    csv_content = (
        "post_id,platform,metric_name,metric_value,reporting_date\n"
        f"{post_id},Facebook,impressions,120,2026-12-18\n"
        f"{post_id},Facebook,clicks,7,2026-12-18\n"
    )
    imported = client.post(
        "/api/marketing/analytics/import",
        content=csv_content,
        headers=headers,
    )
    assert imported.status_code == 200
    assert imported.json()["accepted_rows"] == 2
    assert imported.json()["rejected_rows"] == 0
    summary = client.get("/api/marketing/analytics/summary")
    assert summary.status_code == 200
    totals = {(row["platform"], row["metric"]): row["total"] for row in summary.json()}
    assert totals[("Facebook", "impressions")] == 120
    assert totals[("Facebook", "clicks")] == 7
    duplicate = client.post(
        "/api/marketing/analytics/import",
        content=csv_content,
        headers=headers,
    )
    assert duplicate.status_code == 409


def test_analytics_csv_rejects_customer_identifiers(client):
    csrf = login(client)
    csv_content = (
        "post_id,platform,metric_name,metric_value,reporting_date,customer_email\n"
        "post-1,Facebook,clicks,1,2026-12-18,person@example.test\n"
    )
    response = client.post(
        "/api/marketing/analytics/import",
        content=csv_content,
        headers={"X-CSRF-Token": csrf, "Content-Type": "text/csv"},
    )
    assert response.status_code == 422


def test_mcp_analytics_readiness_reports_real_storage_without_connecting_sources(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough-0123456789")
    headers = {
        "Authorization": "Bearer test-secret-token-long-enough-0123456789",
        "Accept": "application/json, text/event-stream",
    }
    response = client.post("/api/marketing/mcp", headers=headers, json={
        "jsonrpc": "2.0", "id": 61, "method": "tools/call",
        "params": {"name": "get_analytics_readiness", "arguments": {}},
    })
    assert response.status_code == 200
    payload = json.loads(response.json()["result"]["content"][0]["text"])
    assert payload["storage_ready"] is True
    assert payload["missing_storage_objects"] == []
    assert payload["manual_csv_import_enabled"] is True
    assert payload["automatic_collection_enabled"] is False
    assert payload["source_connections"] == []
    assert payload["import_count"] == 0
    assert payload["metric_record_count"] == 0


def test_mcp_analytics_summary_returns_empty_verified_data_not_estimates(client, monkeypatch):
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-secret-token-long-enough-0123456789")
    headers = {
        "Authorization": "Bearer test-secret-token-long-enough-0123456789",
        "Accept": "application/json, text/event-stream",
    }
    response = client.post("/api/marketing/mcp", headers=headers, json={
        "jsonrpc": "2.0", "id": 62, "method": "tools/call",
        "params": {"name": "get_analytics_summary", "arguments": {
            "platform": "Facebook", "metric_name": "reach", "limit": 25,
        }},
    })
    assert response.status_code == 200
    payload = json.loads(response.json()["result"]["content"][0]["text"])
    assert payload["filters"] == {"platform": "Facebook", "metric_name": "reach"}
    assert payload["returned_groups"] == 0
    assert payload["rows"] == []
    assert "not estimates" in payload["note"]


def test_ai_assistant_requires_authentication(client):
    response = client.post(
        "/api/marketing/ai/assistant",
        json={"prompt": "Plan a useful campaign for retail businesses", "task": "strategy"},
    )
    assert response.status_code == 401


def test_ai_assistant_requires_csrf(client):
    login(client)
    response = client.post(
        "/api/marketing/ai/assistant",
        json={"prompt": "Plan a useful campaign for retail businesses", "task": "strategy"},
    )
    assert response.status_code == 403


def test_ai_assistant_reports_missing_claude_configuration(client, monkeypatch):
    csrf = login(client)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("MARKETING_ANTHROPIC_MODEL", raising=False)
    response = client.post(
        "/api/marketing/ai/assistant",
        headers={"X-CSRF-Token": csrf},
        json={"prompt": "Plan a useful campaign for retail businesses", "task": "strategy"},
    )
    assert response.status_code == 503
    assert "ANTHROPIC_API_KEY" in response.json()["detail"]


def test_ai_assistant_uses_claude_and_returns_reviewable_proposal(client, monkeypatch):
    from types import SimpleNamespace

    csrf = login(client)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key-not-real")
    monkeypatch.setenv("MARKETING_ANTHROPIC_MODEL", "claude-test-model")
    monkeypatch.setenv("MARKETING_MCP_TOKEN", "test-mcp-token-with-sufficient-length-123456")
    captured = {}

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"content": [{"type": "text", "text": "A practical campaign proposal."}]}

    def fake_post(url, **kwargs):
        captured["url"] = url
        captured["payload"] = kwargs["json"]
        captured["headers"] = kwargs["headers"]
        return FakeResponse()

    monkeypatch.setattr("app.marketing.router.httpx.post", fake_post)
    response = client.post(
        "/api/marketing/ai/assistant",
        headers={"X-CSRF-Token": csrf},
        json={"prompt": "Plan a useful campaign for retail businesses", "task": "strategy"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["answer"] == "A practical campaign proposal."
    assert body["model"] == "claude-test-model"
    assert body["requires_approval"] is True
    assert captured["url"] == "https://api.anthropic.com/v1/messages"
    assert captured["headers"]["x-api-key"] == "test-key-not-real"
    assert captured["headers"]["anthropic-beta"] == "mcp-client-2025-11-20"
    assert captured["payload"]["mcp_servers"][0]["authorization_token"] == "test-mcp-token-with-sufficient-length-123456"
    enabled_tools = captured["payload"]["tools"][0]["configs"]
    assert "get_analytics_summary" in enabled_tools
    assert "create_campaign" not in enabled_tools
    assert "recent_posts" in captured["payload"]["messages"][0]["content"]


def test_social_connections_report_platforms_without_enabling_publishing(client):
    login(client)
    response = client.get("/api/marketing/connections")
    assert response.status_code == 200
    body = response.json()
    assert {provider["platform"] for provider in body["providers"]} == {
        "Facebook", "Instagram", "LinkedIn", "TikTok"
    }
    assert body["publishing_enabled"] is False
    assert all(provider["connect_enabled"] is False for provider in body["providers"])
