import csv
import hashlib
import hmac
import io
import os
import secrets

import httpx
from datetime import date, datetime, time, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import inspect as sa_inspect, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.marketing.database import get_db
from app.marketing.campaign_metadata import decode_campaign_description, encode_campaign_description
from app.marketing.campaign_templates import list_campaign_templates
from app.marketing.models import MarketingApproval, MarketingAuditEvent, MarketingCampaign, MarketingMediaAsset, MarketingPost, MarketingSession
from app.marketing.schemas import AuthStatus, CampaignBundleCreate, CampaignCreate, CampaignOut, CaptionGenerateRequest, CaptionGenerateResponse, LoginRequest, MediaAssetCreate, PostCreate, PostOut, PostUpdate
from app.marketing.media import media_out, validate_canva_preview_url, validate_canva_url

router = APIRouter(prefix="/api/marketing", tags=["Marketing Studio"])
DB = Annotated[Session, Depends(get_db)]
SESSION_COOKIE = "clarioft_marketing_session"
CSRF_COOKIE = "clarioft_marketing_csrf"
SESSION_HOURS = 12
PBKDF2_ITERATIONS = 600_000


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def hash_password(password: str, salt: str | None = None) -> str:
    salt_value = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_value.encode("utf-8"), PBKDF2_ITERATIONS).hex()
    return f"pbkdf2_sha256\u0024{PBKDF2_ITERATIONS}\u0024{salt_value}\u0024{digest}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, iterations, salt, expected = encoded.split("\u0024", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), int(iterations)).hex()
        return hmac.compare_digest(digest, expected)
    except (ValueError, TypeError):
        return False


def _audit(db: Session, actor: str, action: str, kind: str, resource_id: str | None, details: dict | None = None) -> None:
    db.add(MarketingAuditEvent(actor_email=actor, action=action, resource_type=kind, resource_id=resource_id, details=details or {}))


def _session(request: Request, db: Session) -> MarketingSession:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Authentication required.")
    record = db.scalar(select(MarketingSession).where(MarketingSession.token_hash == _hash(token)))
    expires_at = record.expires_at if record else None
    if expires_at is not None and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if not record or expires_at <= _now():
        if record:
            db.delete(record)
            db.commit()
        raise HTTPException(status_code=401, detail="Session expired. Sign in again.")
    return record


def _require_csrf(request: Request, record: MarketingSession) -> None:
    cookie_value = request.cookies.get(CSRF_COOKIE, "")
    header_value = request.headers.get("X-CSRF-Token", "")
    if not cookie_value or not header_value or not hmac.compare_digest(cookie_value, header_value) or not hmac.compare_digest(_hash(cookie_value), record.csrf_hash):
        raise HTTPException(status_code=403, detail="CSRF validation failed.")


def _post_out(post: MarketingPost) -> PostOut:
    return PostOut(id=post.id, campaign_id=post.campaign_id, campaign_name=post.campaign.name if post.campaign else None, title=post.title, caption=post.caption, platforms=post.platforms, status=post.status, revision=post.revision, approved_revision=post.approved_revision, created_at=post.created_at, updated_at=post.updated_at, media_assets=[media_out(asset) for asset in post.media_assets])


@router.post("/auth/login", response_model=AuthStatus)
def login(payload: LoginRequest, response: Response, db: DB):
    admin_email = os.getenv("MARKETING_ADMIN_EMAIL", "").strip().lower()
    password_hash = os.getenv("MARKETING_ADMIN_PASSWORD_HASH", "").strip()
    if not admin_email or not password_hash:
        raise HTTPException(status_code=503, detail="Marketing administrator is not configured.")
    if payload.email.strip().lower() != admin_email or not verify_password(payload.password, password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    raw_token = secrets.token_urlsafe(48)
    csrf_token = secrets.token_urlsafe(32)
    record = MarketingSession(token_hash=_hash(raw_token), csrf_hash=_hash(csrf_token), admin_email=admin_email, expires_at=_now() + timedelta(hours=SESSION_HOURS))
    db.add(record)
    db.flush()
    _audit(db, admin_email, "login", "session", record.id)
    db.commit()
    secure = os.getenv("MARKETING_COOKIE_SECURE", "false").lower() == "true"
    response.set_cookie(SESSION_COOKIE, raw_token, max_age=SESSION_HOURS * 3600, httponly=True, secure=secure, samesite="strict", path="/")
    response.set_cookie(CSRF_COOKIE, csrf_token, max_age=SESSION_HOURS * 3600, httponly=False, secure=secure, samesite="strict", path="/")
    return AuthStatus(authenticated=True, email=admin_email)


@router.get("/auth/me", response_model=AuthStatus)
def auth_me(request: Request, db: DB):
    record = _session(request, db)
    return AuthStatus(authenticated=True, email=record.admin_email)


@router.post("/auth/logout", response_model=AuthStatus)
def logout(request: Request, response: Response, db: DB):
    record = _session(request, db)
    _require_csrf(request, record)
    _audit(db, record.admin_email, "logout", "session", record.id)
    db.delete(record)
    db.commit()
    response.delete_cookie(SESSION_COOKIE, path="/", httponly=True, samesite="strict")
    response.delete_cookie(CSRF_COOKIE, path="/", httponly=False, samesite="strict")
    return AuthStatus(authenticated=False)


@router.get("/campaigns")
def list_campaigns(request: Request, db: DB, sector: str | None = None):
    _session(request, db)
    rows = db.scalars(select(MarketingCampaign).order_by(MarketingCampaign.updated_at.desc())).all()
    campaigns = []
    for row in rows:
        metadata = decode_campaign_description(row.description)
        if sector and metadata["sector"] != sector:
            continue
        campaigns.append({
            "id": row.id, "name": row.name, **metadata, "status": row.status,
            "created_at": row.created_at, "updated_at": row.updated_at,
        })
    return campaigns


@router.get("/campaign-templates")
def get_campaign_templates(request: Request, db: DB):
    _session(request, db)
    return list_campaign_templates()


@router.post("/campaigns", status_code=status.HTTP_201_CREATED)
def create_campaign(payload: CampaignCreate, request: Request, db: DB):
    actor = _session(request, db)
    _require_csrf(request, actor)
    try:
        stored_description = encode_campaign_description(payload.description, payload.sector, payload.target_audience)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    metadata = decode_campaign_description(stored_description)
    campaign = MarketingCampaign(name=payload.name.strip(), description=stored_description)
    db.add(campaign)
    db.flush()
    _audit(db, actor.admin_email, "campaign.created", "campaign", campaign.id)
    db.commit()
    db.refresh(campaign)
    return {"id": campaign.id, "name": campaign.name, **metadata, "status": campaign.status, "created_at": campaign.created_at, "updated_at": campaign.updated_at}


@router.post("/campaigns/import", status_code=status.HTTP_201_CREATED)
def import_campaign_bundle(payload: CampaignBundleCreate, request: Request, db: DB):
    actor = _session(request, db)
    _require_csrf(request, actor)
    try:
        try:
            stored_description = encode_campaign_description(payload.description, payload.sector, payload.target_audience)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        metadata = decode_campaign_description(stored_description)
        campaign = MarketingCampaign(name=payload.name.strip(), description=stored_description)
        db.add(campaign)
        db.flush()
        created = []
        for item in payload.posts:
            post = MarketingPost(title=item.title.strip(), caption=item.caption, platforms=item.platforms, campaign_id=campaign.id)
            db.add(post)
            db.flush()
            created.append(post)
        _audit(db, actor.admin_email, "campaign.bundle_imported", "campaign", campaign.id, {"post_count": len(created)})
        db.commit()
        for post in created:
            db.refresh(post)
        return {"campaign_id": campaign.id, "campaign_name": campaign.name, **metadata, "posts": [_post_out(post) for post in created], "saved_as": "draft"}
    except Exception:
        db.rollback()
        raise


@router.get("/posts", response_model=list[PostOut])
def list_posts(request: Request, db: DB):
    _session(request, db)
    posts = db.scalars(select(MarketingPost).order_by(MarketingPost.updated_at.desc())).all()
    return [_post_out(post) for post in posts]


@router.post("/posts", response_model=PostOut, status_code=status.HTTP_201_CREATED)
def create_post(payload: PostCreate, request: Request, db: DB):
    actor = _session(request, db)
    _require_csrf(request, actor)
    if payload.campaign_id and not db.get(MarketingCampaign, payload.campaign_id):
        raise HTTPException(status_code=404, detail="Campaign not found.")
    post = MarketingPost(title=payload.title.strip(), caption=payload.caption, platforms=payload.platforms, campaign_id=payload.campaign_id)
    db.add(post)
    db.flush()
    _audit(db, actor.admin_email, "post.created", "post", post.id, {"revision": post.revision})
    db.commit()
    db.refresh(post)
    return _post_out(post)


@router.get("/posts/{post_id}", response_model=PostOut)
def get_post(post_id: str, request: Request, db: DB):
    _session(request, db)
    post = db.get(MarketingPost, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found.")
    return _post_out(post)


@router.patch("/posts/{post_id}", response_model=PostOut)
def update_post(post_id: str, payload: PostUpdate, request: Request, db: DB):
    actor = _session(request, db)
    _require_csrf(request, actor)
    post = db.get(MarketingPost, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found.")
    changes = payload.model_dump(exclude_unset=True)
    if "campaign_id" in changes and changes["campaign_id"] and not db.get(MarketingCampaign, changes["campaign_id"]):
        raise HTTPException(status_code=404, detail="Campaign not found.")
    for key, value in changes.items():
        if key == "title" and value is not None:
            value = value.strip()
        setattr(post, key, value)
    if changes:
        post.revision += 1
        post.status = "draft"
        post.approved_revision = None
        _audit(db, actor.admin_email, "post.updated", "post", post.id, {"revision": post.revision, "changed_fields": sorted(changes)})
    db.commit()
    db.refresh(post)
    return _post_out(post)


@router.post("/posts/{post_id}/approve", response_model=PostOut)
def approve_post(post_id: str, request: Request, db: DB):
    actor = _session(request, db)
    _require_csrf(request, actor)
    post = db.get(MarketingPost, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found.")
    if not post.title.strip() or not post.caption.strip() or not post.platforms:
        raise HTTPException(status_code=422, detail="Add a title, caption and at least one platform before approval.")
    post.status = "approved"
    post.approved_revision = post.revision
    db.add(MarketingApproval(post_id=post.id, revision=post.revision, approved_by=actor.admin_email))
    _audit(db, actor.admin_email, "post.approved", "post", post.id, {"revision": post.revision})
    db.commit()
    db.refresh(post)
    return _post_out(post)


@router.post("/posts/{post_id}/media", status_code=status.HTTP_201_CREATED)
def attach_media(post_id: str, payload: MediaAssetCreate, request: Request, db: DB):
    actor = _session(request, db)
    _require_csrf(request, actor)
    post = db.get(MarketingPost, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found.")
    try:
        share_url = validate_canva_url(payload.share_url, required=False)
        preview_url = validate_canva_preview_url(payload.preview_url)
        if not share_url and not payload.external_asset_id:
            raise ValueError("Provide a Canva share URL or a Canva asset ID.")
        if payload.external_asset_id and not payload.external_asset_id.strip():
            raise ValueError("Canva asset ID cannot be blank.")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if payload.asset_type == "carousel" and payload.page_count != 3:
        raise HTTPException(status_code=422, detail="Carousel assets must declare exactly three pages for this workflow.")
    if len(str(payload.metadata).encode("utf-8")) > 10000:
        raise HTTPException(status_code=422, detail="Media metadata is too large.")
    if payload.asset_type == "video":
        width = payload.metadata.get("width")
        height = payload.metadata.get("height")
        if width is None or height is None:
            raise HTTPException(status_code=422, detail="Video metadata must include the actual width and height.")
        if not isinstance(width, int) or not isinstance(height, int) or width <= 0 or height <= 0:
            raise HTTPException(status_code=422, detail="Video width and height must be positive integers.")
        if width >= height:
            raise HTTPException(status_code=422, detail="Video media must be portrait; provide its actual dimensions.")
        payload.metadata["aspect_ratio"] = f"{width}:{height}"
    asset = MarketingMediaAsset(post_id=post.id, provider=payload.provider, asset_type=payload.asset_type, title=payload.title.strip(), external_asset_id=payload.external_asset_id, share_url=share_url, preview_url=preview_url, page_count=payload.page_count, duration_seconds=payload.duration_seconds, metadata_json=payload.metadata, created_by=actor.admin_email)
    post.revision += 1
    post.status = "draft"
    post.approved_revision = None
    db.add(asset)
    _audit(db, actor.admin_email, "media.attached", "media_asset", asset.id, {"post_id": post.id, "asset_type": asset.asset_type, "post_revision": post.revision})
    db.commit()
    db.refresh(asset)
    return media_out(asset)


@router.delete("/posts/{post_id}/media/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_media(post_id: str, asset_id: str, request: Request, db: DB):
    actor = _session(request, db)
    _require_csrf(request, actor)
    asset = db.get(MarketingMediaAsset, asset_id)
    if not asset or asset.post_id != post_id:
        raise HTTPException(status_code=404, detail="Media asset not found for this post.")
    post = db.get(MarketingPost, post_id)
    if post:
        post.revision += 1
        post.status = "draft"
        post.approved_revision = None
    _audit(db, actor.admin_email, "media.removed", "media_asset", asset.id, {"post_id": post_id, "post_revision": post.revision if post else None})
    db.delete(asset)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/ai/status")
def ai_status(request: Request, db: DB):
    _session(request, db)
    model = os.getenv("MARKETING_OLLAMA_MODEL", "").strip()
    return {
        "configured": bool(model),
        "provider": "Ollama (local)",
        "model": model or None,
        "message": "Local model configured." if model else "No local model is installed/configured yet.",
    }


@router.post("/ai/generate-caption", response_model=CaptionGenerateResponse)
def generate_caption(payload: CaptionGenerateRequest, request: Request, db: DB):
    actor = _session(request, db)
    _require_csrf(request, actor)
    model = os.getenv("MARKETING_OLLAMA_MODEL", "").strip()
    ollama_url = os.getenv("MARKETING_OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
    if not model:
        raise HTTPException(status_code=503, detail="Local AI is not configured. Install a model in Ollama and set MARKETING_OLLAMA_MODEL in the local backend environment.")

    platform_guidance = {
        "Facebook": "Write a conversational, useful Facebook post with a clear opening and readable paragraphs.",
        "Instagram": "Write a concise Instagram caption with a strong first line and relevant, restrained hashtags.",
        "LinkedIn": "Write a professional LinkedIn post with an insight-led opening and practical business value.",
        "TikTok": "Write a short TikTok caption with a clear hook and natural call to action.",
    }
    instructions = "\n".join(platform_guidance[item] for item in payload.platforms)
    prompt = (
        "You are the marketing copywriter for Clarioft Technologies, a Kenyan business technology company. "
        "Brand promise: Simplifying Business Through Technology. Be truthful, specific, useful and locally relevant. "
        "Do not invent clients, testimonials, statistics, guarantees, prices or product capabilities. "
        "Return only the proposed caption, no explanation.\n\n"
        f"Tone: {payload.tone}.\nPlatforms: {', '.join(payload.platforms)}.\n"
        f"Platform guidance: {instructions}\nBrief: {payload.brief}\n"
        f"Call to action: {payload.call_to_action or 'Use a gentle, relevant invitation.'}"
    )
    try:
        response = httpx.post(
            f"{ollama_url}/api/generate",
            json={"model": model, "prompt": prompt, "stream": False},
            timeout=90.0,
        )
        response.raise_for_status()
        caption = response.json().get("response", "").strip()
    except httpx.HTTPError:
        raise HTTPException(status_code=503, detail="The local AI service is unavailable. Start Ollama and check the configured model.")
    if not caption:
        raise HTTPException(status_code=502, detail="The local AI model returned an empty caption.")
    _audit(db, actor.admin_email, "ai.caption_generated", "content", None, {"model": model, "platforms": payload.platforms})
    db.commit()
    return CaptionGenerateResponse(caption=caption[:10000], model=model)


@router.post("/posts/{post_id}/reject", response_model=PostOut)
def reject_post(post_id: str, request: Request, db: DB):
    actor = _session(request, db)
    _require_csrf(request, actor)
    post = db.get(MarketingPost, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found.")
    post.status = "rejected"
    post.approved_revision = None
    _audit(db, actor.admin_email, "post.rejected", "post", post.id, {"revision": post.revision})
    db.commit()
    db.refresh(post)
    return _post_out(post)


@router.get("/analytics/status")
def analytics_status(request: Request, db: DB):
    _session(request, db)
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
    missing_storage_objects = []
    try:
        inspector = sa_inspect(db.get_bind())
        for table_name, expected_columns in required_columns.items():
            if not inspector.has_table(table_name):
                missing_storage_objects.append(table_name)
                continue
            actual_columns = {column["name"] for column in inspector.get_columns(table_name)}
            missing_columns = expected_columns - actual_columns
            missing_storage_objects.extend(
                f"{table_name}.{column}" for column in sorted(missing_columns)
            )
        storage_ready = not missing_storage_objects
    except SQLAlchemyError:
        storage_ready = False
        missing_storage_objects = ["schema_inspection_failed"]

    return {
        "enabled": False,
        "storage_ready": storage_ready,
        "missing_storage_objects": missing_storage_objects,
        "source_connections": [],
        "message": (
            "Analytics storage is ready. Import aggregated platform metrics using the CSV importer; social account connections and automatic collection remain disabled."
            if storage_ready
            else "Analytics storage is not ready. Apply the approved marketing analytics database migration before importing metrics."
        ),
        "supported_metrics": ["reach", "impressions", "views", "watch_time_seconds", "likes", "comments", "shares", "saves", "clicks", "profile_visits", "qualified_enquiries", "demo_bookings", "conversions"],
        "required_dimensions": ["platform", "post_id", "metric_name", "metric_value", "reporting_date"],
    }


@router.get("/connections")
def list_connections(request: Request, db: DB):
    _session(request, db)
    return {"enabled": False, "connections": [], "message": "Official platform OAuth integrations are not enabled yet."}


@router.post("/posts/{post_id}/publish")
def publish_post_disabled(post_id: str, request: Request, db: DB):
    _session(request, db)
    raise HTTPException(status_code=501, detail="Publishing is disabled until official platform OAuth, permissions and publishing adapters are implemented.")


ANALYTICS_METRICS = {
    "reach", "impressions", "views", "watch_time_seconds", "likes",
    "comments", "shares", "saves", "clicks", "profile_visits",
    "qualified_enquiries", "demo_bookings", "conversions",
}
ANALYTICS_PLATFORMS = {"Facebook", "Instagram", "LinkedIn", "TikTok"}
ANALYTICS_CSV_COLUMNS = {"post_id", "platform", "metric_name", "metric_value", "reporting_date"}


@router.post("/analytics/import")
async def import_analytics_csv(request: Request, db: DB):
    actor = _session(request, db)
    _require_csrf(request, actor)
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if content_type not in {"text/csv", "application/csv", "application/vnd.ms-excel"}:
        raise HTTPException(status_code=415, detail="Upload a CSV file using Content-Type: text/csv.")
    max_bytes = 5 * 1024 * 1024
    content_length = request.headers.get("content-length")
    if content_length and content_length.isdigit() and int(content_length) > max_bytes:
        raise HTTPException(status_code=413, detail="CSV must be no larger than 5 MB.")
    chunks = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > max_bytes:
            raise HTTPException(status_code=413, detail="CSV must be no larger than 5 MB.")
        chunks.append(chunk)
    raw = b"".join(chunks)
    if not raw:
        raise HTTPException(status_code=413, detail="CSV must be non-empty.")
    checksum = hashlib.sha256(raw).hexdigest()
    from app.marketing.models import MarketingMetricImport, MarketingPostMetric
    duplicate = db.scalar(select(MarketingMetricImport).where(MarketingMetricImport.file_checksum == checksum))
    if duplicate:
        raise HTTPException(status_code=409, detail="This exact CSV file has already been imported.")
    try:
        decoded = raw.decode("utf-8-sig")
        reader = csv.DictReader(io.StringIO(decoded))
        columns = set(reader.fieldnames or [])
        if columns != ANALYTICS_CSV_COLUMNS:
            raise HTTPException(status_code=422, detail={
                "message": "CSV columns must match the aggregate analytics format exactly. Customer-level or unknown fields are not accepted.",
                "required_columns": sorted(ANALYTICS_CSV_COLUMNS),
            })
        rows = list(reader)
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=422, detail="CSV must use UTF-8 encoding.") from exc
    if not rows:
        raise HTTPException(status_code=422, detail="CSV contains no metric rows.")
    if len(rows) > 5000:
        raise HTTPException(status_code=413, detail="A single import is limited to 5,000 rows.")

    batch = MarketingMetricImport(
        source="manual_csv", file_checksum=checksum, status="processing",
        total_rows=len(rows), accepted_rows=0, rejected_rows=0,
        imported_by=actor.admin_email,
    )
    db.add(batch)
    db.flush()
    errors = []
    accepted = 0
    for line_number, row in enumerate(rows, start=2):
        try:
            if None in row:
                raise ValueError("unexpected extra CSV values")
            post_id = (row.get("post_id") or "").strip()
            platform = (row.get("platform") or "").strip()
            metric_name = (row.get("metric_name") or "").strip()
            if not post_id or platform not in ANALYTICS_PLATFORMS or metric_name not in ANALYTICS_METRICS:
                raise ValueError("invalid post, platform or metric")
            post = db.get(MarketingPost, post_id)
            if not post or platform not in (post.platforms or []):
                raise ValueError("post/platform combination not found")
            value_text = (row.get("metric_value") or "").strip()
            if not value_text.isdigit():
                raise ValueError("metric value must be a non-negative integer")
            value = int(value_text)
            if value > 2_147_483_647:
                raise ValueError("metric value exceeds the supported range")
            report_day = date.fromisoformat((row.get("reporting_date") or "").strip())
            db.add(MarketingPostMetric(
                import_id=batch.id, post_id=post_id, platform=platform,
                metric_name=metric_name, metric_value=value,
                reporting_date=datetime.combine(report_day, time.min, tzinfo=timezone.utc),
                source="manual_csv",
            ))
            accepted += 1
        except (ValueError, TypeError):
            errors.append({"row": line_number, "reason": "Invalid metric row or unknown post/platform."})
    batch.accepted_rows = accepted
    batch.rejected_rows = len(errors)
    batch.status = "completed" if not errors else ("partial" if accepted else "rejected")
    _audit(db, actor.admin_email, "analytics.imported", "analytics_import", batch.id, {
        "source": "manual_csv", "total_rows": len(rows),
        "accepted_rows": accepted, "rejected_rows": len(errors),
    })
    db.commit()
    return {
        "import_id": batch.id, "status": batch.status,
        "total_rows": batch.total_rows, "accepted_rows": accepted,
        "rejected_rows": len(errors), "errors": errors,
        "stored_fields": sorted(ANALYTICS_CSV_COLUMNS),
        "privacy": "Only aggregate post metrics are stored; row contents and customer-level identifiers are not retained.",
    }


@router.get("/analytics/summary")
def analytics_summary(request: Request, db: DB):
    _session(request, db)
    from sqlalchemy import func
    from app.marketing.models import MarketingPostMetric
    rows = db.execute(
        select(
            MarketingPostMetric.platform,
            MarketingPostMetric.metric_name,
            MarketingPostMetric.reporting_date,
            func.sum(MarketingPostMetric.metric_value).label("total"),
        ).group_by(
            MarketingPostMetric.platform,
            MarketingPostMetric.metric_name,
            MarketingPostMetric.reporting_date,
        ).order_by(
            MarketingPostMetric.reporting_date.desc(),
            MarketingPostMetric.platform,
            MarketingPostMetric.metric_name,
        )
    ).all()
    return [
        {"platform": platform, "metric": metric_name,
         "reporting_date": reporting_date.date().isoformat(), "total": total}
        for platform, metric_name, reporting_date, total in rows
    ]
