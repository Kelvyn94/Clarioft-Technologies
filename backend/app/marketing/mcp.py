"""Minimal stateless Streamable HTTP MCP endpoint for Clarioft Marketing Studio."""
import hmac
import json
import os
from typing import Any

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.marketing.database import get_db
from app.marketing.models import MarketingCampaign, MarketingPost, MarketingApproval
from app.marketing.router import _audit, _post_out

router = APIRouter()
DB = Session


def _tools() -> list[dict[str, Any]]:
    return [
        {"name": "list_campaigns", "description": "List Clarioft Marketing Studio campaigns.", "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False}},
        {"name": "list_posts", "description": "List saved marketing drafts and their approval status.", "inputSchema": {"type": "object", "properties": {"limit": {"type": "integer", "minimum": 1, "maximum": 100, "default": 30}}, "additionalProperties": False}},
        {"name": "create_campaign", "description": "Create a campaign in Clarioft Marketing Studio. This does not publish anything.", "inputSchema": {"type": "object", "properties": {"name": {"type": "string", "minLength": 2, "maxLength": 120}, "description": {"type": "string", "maxLength": 500}}, "required": ["name"], "additionalProperties": False}},
        {"name": "create_post", "description": "Save one platform-specific social post as a draft. Never publishes or approves.", "inputSchema": {"type": "object", "properties": {"title": {"type": "string", "minLength": 2, "maxLength": 160}, "caption": {"type": "string", "maxLength": 10000}, "platforms": {"type": "array", "items": {"type": "string", "enum": ["Facebook", "Instagram", "LinkedIn", "TikTok"]}, "minItems": 1, "maxItems": 4}, "campaign_id": {"type": "string"}}, "required": ["title", "caption", "platforms"], "additionalProperties": False}},
        {"name": "create_campaign_bundle", "description": "Create one campaign and several platform-specific draft posts in a single database transaction. Never publishes or approves.", "inputSchema": {"type": "object", "properties": {"name": {"type": "string", "minLength": 2, "maxLength": 120}, "description": {"type": "string", "maxLength": 500}, "posts": {"type": "array", "minItems": 1, "maxItems": 20, "items": {"type": "object", "properties": {"title": {"type": "string", "minLength": 2, "maxLength": 160}, "caption": {"type": "string", "maxLength": 10000}, "platforms": {"type": "array", "items": {"type": "string", "enum": ["Facebook", "Instagram", "LinkedIn", "TikTok"]}, "minItems": 1, "maxItems": 4}}, "required": ["title", "caption", "platforms"], "additionalProperties": False}}}, "required": ["name", "posts"], "additionalProperties": False}},
        {"name": "update_post", "description": "Revise an existing draft. Any edit resets it to draft and invalidates its previous approval.", "inputSchema": {"type": "object", "properties": {"post_id": {"type": "string"}, "title": {"type": "string", "minLength": 2, "maxLength": 160}, "caption": {"type": "string", "maxLength": 10000}, "platforms": {"type": "array", "items": {"type": "string", "enum": ["Facebook", "Instagram", "LinkedIn", "TikTok"]}, "minItems": 1, "maxItems": 4}}, "required": ["post_id"], "additionalProperties": False}},
    ]


def _jsonrpc(request_id: Any, result: Any) -> JSONResponse:
    return JSONResponse({"jsonrpc": "2.0", "id": request_id, "result": result})


def _text_result(value: Any, is_error: bool = False) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": json.dumps(value, ensure_ascii=False, default=str)}], "isError": is_error}


@router.post("/mcp")
async def mcp_endpoint(request: Request, db: Session = Depends(get_db)):
    configured = os.getenv("MARKETING_MCP_TOKEN", "").strip()
    supplied = request.headers.get("authorization", "")
    if not configured or not supplied.startswith("Bearer ") or not hmac.compare_digest(supplied[7:].strip(), configured):
        return JSONResponse({"error": "Unauthorized MCP connection."}, status_code=401)

    try:
        message = await request.json()
    except Exception:
        return JSONResponse({"error": "Invalid JSON-RPC request."}, status_code=400)

    if not isinstance(message, dict) or message.get("jsonrpc") != "2.0":
        return JSONResponse({"error": "Invalid JSON-RPC envelope."}, status_code=400)

    method = message.get("method")
    request_id = message.get("id")
    if method == "notifications/initialized":
        return JSONResponse({}, status_code=202)
    if method == "initialize":
        return _jsonrpc(request_id, {
            "protocolVersion": "2025-03-26",
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": {"name": "clarioft-marketing-studio", "version": "1.0.0"},
            "instructions": "Create and manage Clarioft marketing drafts. All create/update tools save drafts only. No tool publishes content or approves a post.",
        })
    if method == "ping":
        return _jsonrpc(request_id, {})
    if method == "tools/list":
        return _jsonrpc(request_id, {"tools": _tools()})
    if method != "tools/call":
        return JSONResponse({"jsonrpc": "2.0", "id": request_id, "error": {"code": -32601, "message": "Method not found."}}, status_code=200)

    params = message.get("params") or {}
    name = params.get("name")
    args = params.get("arguments") or {}
    actor = "mcp:clarioft-marketing"
    try:
        if name == "list_campaigns":
            rows = db.scalars(select(MarketingCampaign).order_by(MarketingCampaign.updated_at.desc()).limit(100)).all()
            result = [{"id": row.id, "name": row.name, "description": row.description, "status": row.status, "updated_at": row.updated_at.isoformat()} for row in rows]
        elif name == "list_posts":
            limit = max(1, min(int(args.get("limit", 30)), 100))
            rows = db.scalars(select(MarketingPost).order_by(MarketingPost.updated_at.desc()).limit(limit)).all()
            result = [_post_out(row).model_dump(mode="json") for row in rows]
        elif name == "create_campaign":
            title = str(args.get("name", "")).strip()
            if not 2 <= len(title) <= 120:
                raise ValueError("Campaign name must be 2–120 characters.")
            campaign = MarketingCampaign(name=title, description=args.get("description"))
            db.add(campaign)
            db.flush()
            _audit(db, actor, "mcp.campaign.created", "campaign", campaign.id)
            db.commit()
            result = {"id": campaign.id, "name": campaign.name, "status": campaign.status}
        elif name == "create_post":
            title = str(args.get("title", "")).strip()
            caption = str(args.get("caption", ""))
            platforms = args.get("platforms", [])
            if not 2 <= len(title) <= 160 or len(caption) > 10000 or not platforms or len(platforms) != len(set(platforms)) or any(p not in ["Facebook", "Instagram", "LinkedIn", "TikTok"] for p in platforms):
                raise ValueError("Post title, caption or platform selection is invalid.")
            campaign_id = args.get("campaign_id")
            if campaign_id and not db.get(MarketingCampaign, campaign_id):
                raise ValueError("Campaign not found.")
            post = MarketingPost(title=title, caption=caption, platforms=platforms, campaign_id=campaign_id)
            db.add(post)
            db.flush()
            _audit(db, actor, "mcp.post.created", "post", post.id, {"revision": post.revision})
            db.commit()
            db.refresh(post)
            result = _post_out(post).model_dump(mode="json")
        elif name == "create_campaign_bundle":
            title = str(args.get("name", "")).strip()
            posts = args.get("posts", [])
            if not 2 <= len(title) <= 120 or not isinstance(posts, list) or not 1 <= len(posts) <= 20:
                raise ValueError("Campaign name or post count is invalid.")
            campaign = MarketingCampaign(name=title, description=args.get("description"))
            db.add(campaign)
            db.flush()
            created = []
            for item in posts:
                post_title = str(item.get("title", "")).strip()
                caption = str(item.get("caption", ""))
                platforms = item.get("platforms", [])
                if not 2 <= len(post_title) <= 160 or len(caption) > 10000 or not platforms or len(platforms) != len(set(platforms)) or any(p not in ["Facebook", "Instagram", "LinkedIn", "TikTok"] for p in platforms):
                    raise ValueError("A post in the campaign bundle has invalid content or platforms.")
                post = MarketingPost(title=post_title, caption=caption, platforms=platforms, campaign_id=campaign.id)
                db.add(post)
                db.flush()
                created.append({"id": post.id, "title": post.title, "platforms": post.platforms, "status": post.status})
            _audit(db, actor, "mcp.campaign_bundle.created", "campaign", campaign.id, {"post_count": len(created)})
            db.commit()
            result = {"campaign_id": campaign.id, "campaign_name": campaign.name, "posts": created, "saved_as": "draft"}
        elif name == "update_post":
            post_id = args.get("post_id")
            post = db.get(MarketingPost, post_id)
            if not post:
                raise ValueError("Post not found.")
            changes = {key: args[key] for key in ("title", "caption", "platforms") if key in args}
            if not changes:
                raise ValueError("Provide at least one field to update.")
            if "title" in changes:
                changes["title"] = str(changes["title"]).strip()
                if not 2 <= len(changes["title"]) <= 160:
                    raise ValueError("Post title must be 2–160 characters.")
            if "caption" in changes and len(str(changes["caption"])) > 10000:
                raise ValueError("Caption is too long.")
            if "platforms" in changes:
                platforms = changes["platforms"]
                if not platforms or len(platforms) != len(set(platforms)) or any(p not in ["Facebook", "Instagram", "LinkedIn", "TikTok"] for p in platforms):
                    raise ValueError("Platform selection is invalid.")
            for key, value in changes.items():
                setattr(post, key, value)
            post.revision += 1
            post.status = "draft"
            post.approved_revision = None
            _audit(db, actor, "mcp.post.updated", "post", post.id, {"revision": post.revision, "changed_fields": sorted(changes)})
            db.commit()
            db.refresh(post)
            result = _post_out(post).model_dump(mode="json")
        else:
            return _jsonrpc(request_id, _text_result({"error": f"Unknown tool: {name}"}, True))
        return _jsonrpc(request_id, _text_result(result))
    except (ValueError, TypeError) as exc:
        db.rollback()
        return _jsonrpc(request_id, _text_result({"error": str(exc)}, True))
    except Exception:
        db.rollback()
        return _jsonrpc(request_id, _text_result({"error": "The operation failed. No changes were committed."}, True))
