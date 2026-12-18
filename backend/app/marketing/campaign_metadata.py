"""Versioned sector metadata stored compatibly in the existing campaign description.

This is a transitional format that avoids a database migration and keeps the REST
CampaignOut contract unchanged. A future approved migration can promote these
values to dedicated columns and backfill them with this parser.
"""
from __future__ import annotations

import base64
import json
from typing import Any

_PREFIX = "[[CLARIOFT_CAMPAIGN_META_V1:"
_ALLOWED_SECTORS = {
    "retail_wholesale",
    "healthcare",
    "education",
    "hardware",
    "agriculture",
    "professional_services",
    "general_sme",
    "other",
}


def encode_campaign_description(
    description: str | None,
    sector: str | None = None,
    target_audience: str | None = None,
) -> str | None:
    clean_description = (description or "").strip()
    clean_sector = (sector or "").strip().lower() or None
    clean_audience = (target_audience or "").strip() or None

    if clean_sector and clean_sector not in _ALLOWED_SECTORS:
        raise ValueError(f"Unsupported campaign sector: {clean_sector}.")
    if clean_audience and len(clean_audience) > 120:
        raise ValueError("Target audience must be 120 characters or fewer.")
    if len(clean_description) > 500:
        raise ValueError("Campaign description must be 500 characters or fewer.")
    if not clean_sector and not clean_audience:
        return clean_description or None

    metadata = {
        "sector": clean_sector,
        "target_audience": clean_audience,
    }
    raw = json.dumps(metadata, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    token = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    encoded = f"{_PREFIX}{token}]]"
    result = f"{encoded}\n{clean_description}" if clean_description else encoded
    if len(result) > 500:
        raise ValueError("Campaign metadata and description exceed the 500-character storage limit.")
    return result


def decode_campaign_description(value: str | None) -> dict[str, Any]:
    raw = value or ""
    if not raw.startswith(_PREFIX):
        return {"sector": None, "target_audience": None, "description": raw or None}

    marker_end = raw.find("]]")
    if marker_end < 0:
        return {"sector": None, "target_audience": None, "description": raw or None}

    token = raw[len(_PREFIX):marker_end]
    try:
        padded = token + "=" * (-len(token) % 4)
        metadata = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")))
        sector = metadata.get("sector")
        audience = metadata.get("target_audience")
        if sector is not None and sector not in _ALLOWED_SECTORS:
            raise ValueError("Invalid sector metadata.")
        if audience is not None and (not isinstance(audience, str) or len(audience) > 120):
            raise ValueError("Invalid audience metadata.")
    except (ValueError, TypeError, UnicodeError, json.JSONDecodeError):
        return {"sector": None, "target_audience": None, "description": raw or None}

    description = raw[marker_end + 2:].lstrip("\n") or None
    return {"sector": sector, "target_audience": audience, "description": description}
