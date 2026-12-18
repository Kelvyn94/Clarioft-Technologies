"""Official MCP SDK server for Clarioft Marketing Studio.

All write tools save drafts/campaigns only. Publishing and approval are intentionally
not exposed through this MCP server.
"""
from __future__ import annotations

import hmac
import os
from collections import defaultdict, deque
from pathlib import Path
from threading import Lock
from time import monotonic
from typing import Any

from starlette.responses import JSONResponse

from mcp.server.mcpserver import MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import ToolAnnotations
from sqlalchemy import func, inspect as sa_inspect, select
from sqlalchemy.exc import SQLAlchemyError

from app.marketing.database import configure_database, get_session_factory
from app.marketing.campaign_metadata import decode_campaign_description, encode_campaign_description
from app.marketing.campaign_templates import list_campaign_templates
from app.marketing.models import (
    MarketingCampaign, MarketingMediaAsset, MarketingMetricImport,
    MarketingPost, MarketingPostMetric,
)
from app.marketing.media import media_out, validate_canva_preview_url, validate_canva_url
from app.marketing.router import _audit, _post_out

mcp = MCPServer("clarioft-marketing-studio")

_ALLOWED_PLATFORMS = {"Facebook", "Instagram", "LinkedIn", "TikTok"}
_RATE_LIMIT = 60
_RATE_WINDOW = 60
_attempts: dict[str, deque[float]] = defaultdict(deque)
_attempt_lock = Lock()


def _db_session():
    configure_database()
    factory = get_session_factory()
    if factory is None:
        raise RuntimeError("Marketing database is not configured.")
    return factory()


def _validate_platforms(platforms: list[str]) -> list[str]:
    """Normalize platform spelling while preserving the API's canonical labels."""
    if not isinstance(platforms, list) or not platforms or len(platforms) > 4:
        raise ValueError("Choose between one and four supported platforms: Facebook, Instagram, LinkedIn or TikTok.")
    canonical = {item.casefold(): item for item in _ALLOWED_PLATFORMS}
    normalized: list[str] = []
    for item in platforms:
        if not isinstance(item, str) or item.strip().casefold() not in canonical:
            raise ValueError("Unsupported platform. Use Facebook, Instagram, LinkedIn or TikTok.")
        value = canonical[item.strip().casefold()]
        if value in normalized:
            raise ValueError(f"{value} was selected more than once. Choose each platform only once.")
        normalized.append(value)
    return normalized


def _brand_identity() -> str:
    guide = Path(__file__).resolve().parents[3] / "BRAND.md"
    if guide.is_file():
        return guide.read_text(encoding="utf-8")
    return (
        "# Clarioft Technologies\n\n"
        "Tagline: Simplifying Business Through Technology.\n"
        "Primary teal: #19C6B1; deep navy: #101F30.\n"
        "Official mark: three teal slanted bars, centre bar taller. "
        "Use the compact mark plus separately typeset company name in headers and footers.\n"
        "Never invent customer claims, testimonials, statistics, guarantees or certifications.\n"
    )


@mcp.resource(
    "clarioft://brand/identity",
    name="Clarioft brand identity",
    title="Clarioft Technologies brand identity",
    description="Approved brand identity, logo construction, colours and communication rules.",
    mime_type="text/markdown",
)
def brand_identity() -> str:
    """Read the approved Clarioft brand guide."""
    return _brand_identity()


@mcp.tool(
    title="Get official Clarioft brand identity",
    annotations=ToolAnnotations(read_only_hint=True, destructive_hint=False, open_world_hint=False),
)
def get_brand_identity() -> dict[str, str]:
    """Return the official Clarioft brand guide as text for clients that expose tools but not MCP resources."""
    return {
        "source": "BRAND.md",
        "resource_uri": "clarioft://brand/identity",
        "brand_guide": _brand_identity(),
    }


@mcp.tool(
    title="Get official Clarioft logo assets",
    annotations=ToolAnnotations(read_only_hint=True, destructive_hint=False, open_world_hint=False),
)
def get_brand_assets() -> dict[str, Any]:
    """Return public URLs for the exact approved Clarioft SVG mark and horizontal lockup.

    Use the mark for compact placements and the horizontal lockup where the full wordmark is needed.
    Do not redraw, recolour, crop, rotate or distort these source assets.
    """
    base = os.getenv("MARKETING_PUBLIC_BASE_URL", "https://clarioft-technologies.vercel.app").strip().rstrip("/")
    if not base.startswith("https://"):
        raise ValueError("MARKETING_PUBLIC_BASE_URL must be an HTTPS URL.")
    return {
        "source": "frontend/public/brand",
        "assets": [
            {"name": "official_three_bar_mark", "format": "svg", "url": f"{base}/brand/clarioft-mark.svg", "usage": "Compact logo symbol."},
            {"name": "official_horizontal_lockup", "format": "svg", "url": f"{base}/brand/clarioft-logo.svg", "usage": "Full symbol and wordmark lockup."},
        ],
        "colours": {"teal": "#19C6B1", "navy": "#101F30", "deep_navy": "#0B1725"},
        "tagline": "Simplifying Business Through Technology",
        "note": "Use the original assets unchanged. The reference PNG is not exposed until it is deployed as a tracked public asset.",
    }


@mcp.tool(
    title="List campaigns",
    annotations=ToolAnnotations(read_only_hint=True, destructive_hint=False, open_world_hint=False),
)
def list_campaigns() -> list[dict[str, Any]]:
    """List the latest Clarioft Marketing Studio campaigns."""
    with _db_session() as db:
        rows = db.query(MarketingCampaign).order_by(MarketingCampaign.updated_at.desc()).limit(100).all()
        return [
            {
                "id": row.id,
                "name": row.name,
                **decode_campaign_description(row.description),
                "status": row.status,
                "updated_at": row.updated_at.isoformat(),
            }
            for row in rows
        ]


@mcp.tool(
    title="List sector campaign templates",
    annotations=ToolAnnotations(read_only_hint=True, destructive_hint=False, open_world_hint=False),
)
def list_sector_campaign_templates() -> list[dict[str, Any]]:
    """List reusable sector-specific campaign starter templates."""
    return list_campaign_templates()


@mcp.tool(
    title="Get analytics ingestion readiness",
    annotations=ToolAnnotations(read_only_hint=True, destructive_hint=False, open_world_hint=False),
)
def get_analytics_readiness() -> dict[str, Any]:
    """Report verified analytics storage and connection status without inventing metrics."""
    required_columns = {
        "marketing_metric_imports": {
            "id", "source", "file_checksum", "status", "total_rows",
            "accepted_rows", "rejected_rows", "imported_by", "created_at",
        },
        "marketing_post_metrics": {
            "id", "import_id", "post_id", "platform", "metric_name",
            "metric_value", "reporting_date", "source", "created_at",
        },
    }
    missing: list[str] = []
    try:
        with _db_session() as db:
            inspector = sa_inspect(db.get_bind())
            for table_name, expected in required_columns.items():
                if not inspector.has_table(table_name):
                    missing.append(table_name)
                    continue
                actual = {column["name"] for column in inspector.get_columns(table_name)}
                missing.extend(f"{table_name}.{column}" for column in sorted(expected - actual))
            ready = not missing
            import_count = db.query(MarketingMetricImport).count() if ready else 0
            metric_count = db.query(MarketingPostMetric).count() if ready else 0
    except SQLAlchemyError:
        ready = False
        missing = ["schema_inspection_failed"]
        import_count = 0
        metric_count = 0

    return {
        "enabled": False,
        "storage_ready": ready,
        "missing_storage_objects": missing,
        "manual_csv_import_enabled": ready,
        "automatic_collection_enabled": False,
        "source_connections": [],
        "import_count": import_count,
        "metric_record_count": metric_count,
        "message": (
            "Analytics storage is ready for authenticated manual CSV imports. No social accounts are connected and automatic collection is disabled."
            if ready else
            "Analytics storage is not ready. Apply and verify the approved marketing analytics migration before importing metrics."
        ),
        "supported_metrics": [
            "reach", "impressions", "views", "watch_time_seconds", "likes",
            "comments", "shares", "saves", "clicks", "profile_visits",
            "qualified_enquiries", "demo_bookings", "conversions",
        ],
        "required_dimensions": [
            "platform", "post_id", "metric_name", "metric_value", "reporting_date",
        ],
    }


@mcp.tool(
    title="Get campaign performance summary",
    annotations=ToolAnnotations(read_only_hint=True, destructive_hint=False, open_world_hint=False),
)
def get_analytics_summary(
    platform: str | None = None,
    metric_name: str | None = None,
    limit: int = 100,
) -> dict[str, Any]:
    """Read aggregated post performance by campaign, post, platform, metric and reporting date.

    Only imported aggregate figures are returned. This tool never creates or changes analytics records.
    """
    if not 1 <= limit <= 500:
        raise ValueError("limit must be between 1 and 500.")
    if platform is not None and platform not in _ALLOWED_PLATFORMS:
        raise ValueError("Unsupported platform filter.")
    allowed_metrics = {
        "reach", "impressions", "views", "watch_time_seconds", "likes",
        "comments", "shares", "saves", "clicks", "profile_visits",
        "qualified_enquiries", "demo_bookings", "conversions",
    }
    if metric_name is not None and metric_name not in allowed_metrics:
        raise ValueError("Unsupported metric filter.")

    with _db_session() as db:
        statement = (
            select(
                MarketingPostMetric.post_id,
                MarketingPost.title.label("post_title"),
                MarketingPost.campaign_id,
                MarketingCampaign.name.label("campaign_name"),
                MarketingPostMetric.platform,
                MarketingPostMetric.metric_name,
                MarketingPostMetric.reporting_date,
                func.sum(MarketingPostMetric.metric_value).label("total"),
            )
            .join(MarketingPost, MarketingPost.id == MarketingPostMetric.post_id)
            .outerjoin(MarketingCampaign, MarketingCampaign.id == MarketingPost.campaign_id)
            .group_by(
                MarketingPostMetric.post_id,
                MarketingPost.title,
                MarketingPost.campaign_id,
                MarketingCampaign.name,
                MarketingPostMetric.platform,
                MarketingPostMetric.metric_name,
                MarketingPostMetric.reporting_date,
            )
            .order_by(
                MarketingPostMetric.reporting_date.desc(),
                MarketingPostMetric.platform,
                MarketingPostMetric.metric_name,
                MarketingPost.title,
            )
            .limit(limit)
        )
        if platform is not None:
            statement = statement.where(MarketingPostMetric.platform == platform)
        if metric_name is not None:
            statement = statement.where(MarketingPostMetric.metric_name == metric_name)
        rows = db.execute(statement).all()

    return {
        "filters": {"platform": platform, "metric_name": metric_name},
        "returned_groups": len(rows),
        "rows": [
            {
                "post_id": post_id,
                "post_title": post_title,
                "campaign_id": campaign_id,
                "campaign_name": campaign_name,
                "platform": row_platform,
                "metric_name": row_metric,
                "reporting_date": reporting_date.date().isoformat(),
                "total": total,
            }
            for (
                post_id, post_title, campaign_id, campaign_name, row_platform,
                row_metric, reporting_date, total,
            ) in rows
        ],
        "note": "Values are imported aggregate metrics, not estimates. Missing rows mean no data was imported for that grouping.",
    }


@mcp.tool(
    title="List marketing drafts",
    annotations=ToolAnnotations(read_only_hint=True, destructive_hint=False, open_world_hint=False),
)
def list_posts(limit: int = 30) -> list[dict[str, Any]]:
    """List saved marketing drafts and their approval status."""
    safe_limit = max(1, min(int(limit), 100))
    with _db_session() as db:
        rows = db.query(MarketingPost).order_by(MarketingPost.updated_at.desc()).limit(safe_limit).all()
        return [_post_out(row).model_dump(mode="json") for row in rows]


@mcp.tool(
    title="Create campaign",
    annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, open_world_hint=False),
)
def create_campaign(
    name: str,
    description: str | None = None,
    sector: str | None = None,
    target_audience: str | None = None,
) -> dict[str, Any]:
    """Create a sector-tagged Marketing Studio campaign. This action never publishes content."""
    title = name.strip()
    if not 2 <= len(title) <= 120:
        raise ValueError("Campaign name must be 2–120 characters.")
    stored_description = encode_campaign_description(description, sector, target_audience)
    metadata = decode_campaign_description(stored_description)
    with _db_session() as db:
        campaign = MarketingCampaign(name=title, description=stored_description)
        db.add(campaign)
        db.flush()
        _audit(db, "mcp:clarioft-marketing", "mcp.campaign.created", "campaign", campaign.id)
        db.commit()
        return {"id": campaign.id, "name": campaign.name, **metadata, "status": campaign.status, "saved_as": "campaign"}


@mcp.tool(
    title="Save post draft",
    annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, open_world_hint=False),
)
def create_post(
    title: str,
    caption: str,
    platforms: list[str],
    campaign_id: str | None = None,
) -> dict[str, Any]:
    """Save one social post as a draft. Never approves or publishes."""
    clean_title = title.strip()
    if not 2 <= len(clean_title) <= 160 or len(caption) > 10000:
        raise ValueError("Post title or caption length is invalid.")
    platforms = _validate_platforms(platforms)
    with _db_session() as db:
        if campaign_id and not db.get(MarketingCampaign, campaign_id):
            raise ValueError("Campaign not found.")
        post = MarketingPost(title=clean_title, caption=caption, platforms=platforms, campaign_id=campaign_id)
        db.add(post)
        db.flush()
        _audit(db, "mcp:clarioft-marketing", "mcp.post.created", "post", post.id, {"revision": post.revision})
        db.commit()
        db.refresh(post)
        return _post_out(post).model_dump(mode="json")


@mcp.tool(
    title="Create campaign with drafts",
    annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, open_world_hint=False),
)
def create_campaign_bundle(
    name: str,
    posts: list[dict[str, Any]],
    description: str | None = None,
    sector: str | None = None,
    target_audience: str | None = None,
) -> dict[str, Any]:
    """Create a campaign and 1–20 draft posts atomically. Does not publish or approve."""
    title = name.strip()
    if not 2 <= len(title) <= 120 or not 1 <= len(posts) <= 20:
        raise ValueError("Campaign name must be 2–120 characters and contain 1–20 posts.")
    stored_description = encode_campaign_description(description, sector, target_audience)
    campaign_metadata = decode_campaign_description(stored_description)
    for item in posts:
        post_title = str(item.get("title", "")).strip()
        caption = str(item.get("caption", ""))
        if not 2 <= len(post_title) <= 160 or len(caption) > 10000:
            raise ValueError("A post title or caption length is invalid.")
        item["platforms"] = _validate_platforms(item.get("platforms", []))

    with _db_session() as db:
        try:
            campaign = MarketingCampaign(name=title, description=stored_description)
            db.add(campaign)
            db.flush()
            created = []
            for item in posts:
                post = MarketingPost(
                    title=str(item["title"]).strip(),
                    caption=str(item["caption"]),
                    platforms=item["platforms"],
                    campaign_id=campaign.id,
                )
                db.add(post)
                db.flush()
                created.append({"id": post.id, "title": post.title, "platforms": post.platforms, "status": post.status})
            _audit(
                db,
                "mcp:clarioft-marketing",
                "mcp.campaign_bundle.created",
                "campaign",
                campaign.id,
                {"post_count": len(created)},
            )
            db.commit()
            return {
                "campaign_id": campaign.id,
                "campaign_name": campaign.name,
                **campaign_metadata,
                "posts": created,
                "saved_as": "draft",
            }
        except Exception:
            db.rollback()
            raise



@mcp.tool(
    title="Attach Canva media to a draft",
    annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, open_world_hint=False),
)
def attach_media_to_post(
    post_id: str,
    asset_type: str,
    title: str,
    share_url: str | None = None,
    preview_url: str | None = None,
    external_asset_id: str | None = None,
    page_count: int | None = None,
    duration_seconds: int | None = None,
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Attach a Canva design or standalone Canva asset to a saved post.
    Provide share_url for an editable design, or external_asset_id for a standalone Canva asset ID supplied by the caller. The ID is stored as supplied and is not independently verified against Canva.
    Optional preview_url must be a Canva-hosted image URL. Include actual width/height for media dimensions.
    Carousel assets require exactly 3 pages. This never publishes."""
    if asset_type not in {"image", "canva_design", "carousel", "video"}:
        raise ValueError("Unsupported asset type. Choose image, canva_design, carousel or video.")
    clean_title = title.strip()
    if not 2 <= len(clean_title) <= 180:
        raise ValueError("Media title must be 2–180 characters.")
    if asset_type == "carousel" and page_count != 3:
        raise ValueError("Carousel assets must contain exactly three pages.")
    if page_count is not None and not 1 <= page_count <= 100:
        raise ValueError("page_count must be between 1 and 100.")
    if duration_seconds is not None and not 1 <= duration_seconds <= 3600:
        raise ValueError("duration_seconds must be between 1 and 3600.")
    if metadata is not None and not isinstance(metadata, dict):
        raise ValueError("Media metadata must be a JSON object.")
    if len(str(metadata or {}).encode("utf-8")) > 10000:
        raise ValueError("Media metadata is too large.")
    if asset_type == "video":
        dims = metadata or {}
        width, height = dims.get("width"), dims.get("height")
        if width is None or height is None:
            raise ValueError("Video metadata must include the actual width and height.")
        if not isinstance(width, int) or not isinstance(height, int) or width <= 0 or height <= 0:
            raise ValueError("Video width and height must be positive integers.")
        if width >= height:
            raise ValueError("Video media must be portrait; provide its actual dimensions.")
        dims["aspect_ratio"] = f"{width}:{height}"
    share = validate_canva_url(share_url, required=False)
    if not share and not (external_asset_id and external_asset_id.strip()):
        raise ValueError("Provide a Canva share URL or a Canva asset ID.")
    if external_asset_id and not external_asset_id.strip():
        raise ValueError("Canva asset ID cannot be blank.")
    preview = validate_canva_preview_url(preview_url)
    with _db_session() as db:
        post = db.get(MarketingPost, post_id)
        if not post:
            raise ValueError("Post not found. Save the text draft first, then attach its Canva design.")
        asset = MarketingMediaAsset(post_id=post.id, provider="canva", asset_type=asset_type, title=clean_title, external_asset_id=external_asset_id, share_url=share, preview_url=preview, page_count=page_count, duration_seconds=duration_seconds, metadata_json=metadata or {}, created_by="mcp:clarioft-marketing")
        post.revision += 1
        post.status = "draft"
        post.approved_revision = None
        db.add(asset)
        _audit(db, "mcp:clarioft-marketing", "mcp.media.attached", "media_asset", asset.id, {"post_id": post.id, "asset_type": asset_type, "post_revision": post.revision})
        db.commit()
        db.refresh(asset)
        return media_out(asset)


@mcp.tool(
    title="List media for a draft",
    annotations=ToolAnnotations(read_only_hint=True, destructive_hint=False, open_world_hint=False),
)
def list_post_media(post_id: str) -> list[dict[str, Any]]:
    """List Canva assets attached to one saved marketing draft."""
    with _db_session() as db:
        if not db.get(MarketingPost, post_id):
            raise ValueError("Post not found.")
        rows = db.query(MarketingMediaAsset).filter(MarketingMediaAsset.post_id == post_id).order_by(MarketingMediaAsset.created_at.desc()).all()
        return [media_out(item) for item in rows]


@mcp.tool(
    title="Remove media from a draft",
    annotations=ToolAnnotations(read_only_hint=False, destructive_hint=True, open_world_hint=False),
)
def remove_post_media(post_id: str, asset_id: str) -> dict[str, str]:
    """Remove one attached Canva asset from its matching post. Does not delete the Canva design."""
    with _db_session() as db:
        asset = db.get(MarketingMediaAsset, asset_id)
        if not asset or asset.post_id != post_id:
            raise ValueError("Media asset not found for this post.")
        post = db.get(MarketingPost, post_id)
        if post:
            post.revision += 1
            post.status = "draft"
            post.approved_revision = None
        db.delete(asset)
        _audit(db, "mcp:clarioft-marketing", "mcp.media.removed", "media_asset", asset_id, {"post_id": post_id, "post_revision": post.revision if post else None})
        db.commit()
        return {"removed": asset_id, "post_id": post_id, "canva_design_deleted": "false"}


@mcp.tool(
    title="Update draft",
    annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, open_world_hint=False),
)
def update_post(
    post_id: str,
    title: str | None = None,
    caption: str | None = None,
    platforms: list[str] | None = None,
) -> dict[str, Any]:
    """Revise a saved draft. Edits reset approval and keep the post in draft status."""
    changes: dict[str, Any] = {}
    if title is not None:
        clean_title = title.strip()
        if not 2 <= len(clean_title) <= 160:
            raise ValueError("Post title must be 2–160 characters.")
        changes["title"] = clean_title
    if caption is not None:
        if len(caption) > 10000:
            raise ValueError("Caption must be 10,000 characters or fewer.")
        changes["caption"] = caption
    if platforms is not None:
        changes["platforms"] = _validate_platforms(platforms)
    if not changes:
        raise ValueError("Provide at least one field to update.")

    with _db_session() as db:
        post = db.get(MarketingPost, post_id)
        if not post:
            raise ValueError("Post not found.")
        for key, value in changes.items():
            setattr(post, key, value)
        post.revision += 1
        post.status = "draft"
        post.approved_revision = None
        _audit(
            db,
            "mcp:clarioft-marketing",
            "mcp.post.updated",
            "post",
            post.id,
            {"revision": post.revision, "changed_fields": sorted(changes)},
        )
        db.commit()
        db.refresh(post)
        return _post_out(post).model_dump(mode="json")


class BearerAndRateLimitMiddleware:
    """Protect MCP POST requests with a high-entropy bearer token and basic abuse limits."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = {key.lower(): value for key, value in scope.get("headers", [])}
        auth = headers.get(b"authorization", b"").decode("latin-1")
        configured = os.getenv("MARKETING_MCP_TOKEN", "").strip()
        supplied = auth[7:].strip() if auth.startswith("Bearer ") else ""
        if not configured or len(configured) < 32 or not hmac.compare_digest(supplied, configured):
            response = JSONResponse({"error": "Unauthorized MCP connection."}, status_code=401)
            await response(scope, receive, send)
            return

        client = scope.get("client")
        client_key = client[0] if client else "unknown"
        now = monotonic()
        with _attempt_lock:
            attempts = _attempts[client_key]
            while attempts and now - attempts[0] >= _RATE_WINDOW:
                attempts.popleft()
            if len(attempts) >= _RATE_LIMIT:
                response = JSONResponse(
                    {"error": "MCP request rate limit exceeded."},
                    status_code=429,
                    headers={"Retry-After": str(_RATE_WINDOW)},
                )
                await response(scope, receive, send)
                return
            attempts.append(now)

        await self.app(scope, receive, send)


def _transport_security() -> TransportSecuritySettings:
    hosts = [
        item.strip()
        for item in os.getenv(
            "MARKETING_MCP_ALLOWED_HOSTS",
            "localhost,localhost:*,127.0.0.1,127.0.0.1:*",
        ).split(",")
        if item.strip()
    ]
    origins = [
        item.strip()
        for item in os.getenv(
            "MARKETING_MCP_ALLOWED_ORIGINS",
            "https://claude.ai,https://www.claude.ai",
        ).split(",")
        if item.strip()
    ]
    return TransportSecuritySettings(allowed_hosts=hosts, allowed_origins=origins)


mcp_app = mcp.streamable_http_app(
    streamable_http_path="/mcp",
    json_response=True,
    stateless_http=True,
    max_request_body_size=1_048_576,
    transport_security=_transport_security(),
)
mcp_app = BearerAndRateLimitMiddleware(mcp_app)
