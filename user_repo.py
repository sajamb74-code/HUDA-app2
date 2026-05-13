from pydantic import BaseModel, field_validator
from uuid import UUID
from typing import Literal


class CreateGroupRequest(BaseModel):
    name: str

    @field_validator("name")
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("name cannot be empty")
        return v.strip()


class JoinGroupRequest(BaseModel):
    code: str


class SendMessageRequest(BaseModel):
    content: str
    type: Literal["text", "location", "alert"] = "text"


class SendAlertRequest(BaseModel):
    """Request to send haptic or message alert to all members"""
    type: Literal["haptic", "message"] = "haptic"
    message: str | None = None


class UpdateLocationRequest(BaseModel):
    """Request to update user's location in group"""
    lat: float
    lng: float
    floor: int = 0
    accuracy: float | None = None
    heading: float | None = None


class LocationSharingRequest(BaseModel):
    """Request to update location sharing preferences"""
    share_with_all: bool = False
    share_with: list[str] = []  # List of user IDs to share with


class GroupOut(BaseModel):
    id: UUID
    name: str
    code: str
    created_by: UUID  # Owner/Creator of the group
    max_members: int
    member_count: int


class MemberOut(BaseModel):
    user_id: UUID
    name: str | None
    phone: str
    role: str
    lat: float | None = None
    lng: float | None = None
    floor: int | None = None
    last_updated: str | None = None
    location_shared: bool = False
    share_location_with: list[str] = []
