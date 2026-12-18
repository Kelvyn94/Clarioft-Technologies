from __future__ import annotations

from urllib.parse import urlparse

from app.marketing.models import MarketingMediaAsset


def validate_canva_url(value: str | None, *, required: bool = False) -> str | None:
    if value is None:
        if required:
            raise ValueError("A Canva share URL is required.")
        return None
    parsed = urlparse(value.strip())
    host = (parsed.hostname or "").lower().rstrip(".")
    if parsed.scheme != "https" or not host or not (host == "canva.com" or host.endswith(".canva.com")):
        raise ValueError("Only HTTPS Canva URLs are accepted for shared assets.")
    if parsed.username or parsed.password or parsed.port:
        raise ValueError("Canva URLs must not contain credentials or custom ports.")
    return value.strip()


def media_out(asset: MarketingMediaAsset) -> dict:
    return {
        "id": asset.id,
        "post_id": asset.post_id,
        "provider": asset.provider,
        "asset_type": asset.asset_type,
        "title": asset.title,
        "external_asset_id": asset.external_asset_id,
        "share_url": asset.share_url,
        "preview_url": asset.preview_url,
        "page_count": asset.page_count,
        "duration_seconds": asset.duration_seconds,
        "metadata": asset.metadata_json or {},
        "created_at": asset.created_at,
    }
