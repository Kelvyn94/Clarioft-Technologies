from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Platform = Literal["Facebook", "Instagram", "LinkedIn", "TikTok"]


class CampaignCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    sector: str | None = Field(default=None, max_length=40)
    target_audience: str | None = Field(default=None, max_length=120)


class CampaignOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    description: str | None
    status: str
    created_at: datetime
    updated_at: datetime


class PostCreate(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    caption: str = Field(default="", max_length=10000)
    platforms: list[Platform] = Field(default_factory=list, max_length=4)
    campaign_id: str | None = None

    @field_validator("platforms")
    @classmethod
    def unique_platforms(cls, value):
        if len(value) != len(set(value)):
            raise ValueError("Each platform may only be selected once.")
        return value


class PostUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=160)
    caption: str | None = Field(default=None, max_length=10000)
    platforms: list[Platform] | None = Field(default=None, max_length=4)
    campaign_id: str | None = None

    @field_validator("platforms")
    @classmethod
    def unique_platforms(cls, value):
        if value is not None and len(value) != len(set(value)):
            raise ValueError("Each platform may only be selected once.")
        return value


class MediaAssetCreate(BaseModel):
    provider: Literal["canva"] = "canva"
    asset_type: Literal["image", "canva_design", "carousel", "video"]
    title: str = Field(min_length=2, max_length=180)
    external_asset_id: str | None = Field(default=None, max_length=180)
    share_url: str | None = Field(default=None, min_length=12, max_length=2000)
    preview_url: str | None = Field(default=None, max_length=2000)
    page_count: int | None = Field(default=None, ge=1, le=100)
    duration_seconds: int | None = Field(default=None, ge=1, le=3600)
    metadata: dict = Field(default_factory=dict)


class MediaAssetOut(BaseModel):
    id: str
    post_id: str
    provider: str
    asset_type: str
    title: str
    external_asset_id: str | None
    share_url: str | None
    preview_url: str | None
    width: int | None = None
    height: int | None = None
    page_count: int | None
    duration_seconds: int | None
    metadata: dict
    created_at: datetime


class PostOut(BaseModel):
    id: str
    campaign_id: str | None
    campaign_name: str | None
    title: str
    caption: str
    platforms: list[str]
    status: str
    revision: int
    approved_revision: int | None
    created_at: datetime
    updated_at: datetime
    media_assets: list[MediaAssetOut] = Field(default_factory=list)


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=14, max_length=256)


class AuthStatus(BaseModel):
    authenticated: bool
    email: str | None = None


class CampaignBundlePost(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    caption: str = Field(min_length=1, max_length=10000)
    platforms: list[Platform] = Field(min_length=1, max_length=4)

    @field_validator("platforms")
    @classmethod
    def unique_platforms(cls, value):
        if len(value) != len(set(value)):
            raise ValueError("Each platform may only be selected once.")
        return value


class CampaignBundleCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    sector: str | None = Field(default=None, max_length=40)
    target_audience: str | None = Field(default=None, max_length=120)
    posts: list[CampaignBundlePost] = Field(min_length=1, max_length=20)


class CaptionGenerateRequest(BaseModel):
    brief: str = Field(min_length=10, max_length=1200)
    platforms: list[Platform] = Field(min_length=1, max_length=4)
    tone: Literal["Professional", "Friendly", "Educational", "Persuasive"] = "Professional"
    call_to_action: str | None = Field(default=None, max_length=180)

    @field_validator("platforms")
    @classmethod
    def unique_platforms(cls, value):
        if len(value) != len(set(value)):
            raise ValueError("Each platform may only be selected once.")
        return value


class CaptionGenerateResponse(BaseModel):
    caption: str
    model: str
