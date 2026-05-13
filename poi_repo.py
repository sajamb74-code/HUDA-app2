from pydantic import BaseModel
from uuid import UUID
from typing import Literal


class EmergencyRequest(BaseModel):
    type: Literal["medical", "security", "lost_person", "lost_child", "fire", "crowd", "other"]
    lat: float | None = None
    lng: float | None = None
    floor: int = 0
    description: str | None = None
    notes: str | None = None
    media_url: str | None = None


class UpdateEmergencyStatus(BaseModel):
    status: Literal["pending", "assigned", "in_progress", "dispatched", "en_route", "on_scene", "resolved", "false_alarm"]
    response_notes: str | None = None


class EmergencyOut(BaseModel):
    id: UUID
    type: str
    lat: float
    lng: float
    floor: int
    description: str | None
    status: str
    assigned_staff: UUID | None
    created_at: str
