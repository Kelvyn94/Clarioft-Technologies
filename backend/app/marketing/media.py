from __future__ import annotations

from urllib.parse import urlparse

from app.marketing.models import MarketingMediaAsset


def _validate_https_url(value: str | None, *, required: bool, allowed_hosts: tuple[str, ...], label: str) -> str | None:
    if value is None or not value.strip():
        if required:
            raise ValueError(f"A {label} URL is required.")
        return None
    clean = value.strip()
    parsed = urlparse(clean)
    host = (parsed.hostname or "").lower().rstrip(".")
    if parsed.scheme != "https" or not host or not any(host == item or host.endswith("." + item) for item in allowed_hosts):
        allowed = ", ".join(allowed_hosts)
        raise ValueError(f"{label.capitalize()} URL must use HTTPS and a supported host ({allowed}).")
    if parsed.username or parsed.password or parsed.port:
        raise ValueError(f"{label.capitalize()} URL must not contain credentials or a custom port.")
    return clean


def validate_canva_url(value: str | None, *, required: bool = False) -> str | None:
    """Validate an editable Canva design/share URL, not an image preview URL."""
    return _validate_https_url(
        value,
        required=required,
        allowed_hosts=("canva.com",),
        label="Canva share",
    )


def validate_canva_preview_url(value: str | None) -> str | None:
    """Accept Canva-hosted image previews only; never treat an edit link as an image."""
    return _validate_https_url(
        value,
        required=False,
        allowed_hosts=("media.canva.com",),
        label="Canva preview",
    )


def media_out(asset: MarketingMediaAsset) -> dict:
    return {
        "id": asset.id,
        "post_id": asset.post_id,
        "provider": asset.provider,
        "asset_type": asset.asset_type,
        "title": asset.title,
        "external_asset_id": asset.external_asset_id,
        "share_url": asset.share_url,
        "width": (asset.metadata_json or {}).get("width"),
        "height": (asset.metadata_json or {}).get("height"),
        "preview_url": asset.preview_url,
        "page_count": asset.page_count,
        "duration_seconds": asset.duration_seconds,
        "metadata": asset.metadata_json or {},
        "created_at": asset.created_at,
    }
