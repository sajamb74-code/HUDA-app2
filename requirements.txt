from pydantic import BaseModel, field_validator
from typing import Literal
from uuid import UUID


class SendOtpRequest(BaseModel):
    phone: str

    @field_validator("phone")
    @classmethod
    def phone_format(cls, v: str) -> str:
        v = v.strip().replace(" ", "")
        if not v.startswith("+"):
            raise ValueError("phone must start with country code e.g. +966")
        return v


class VerifyOtpRequest(BaseModel):
    phone: str
    otp: str
    name: str | None = None
    language: Literal["ar", "en"] = "ar"
    user_type: Literal["hajj", "umrah", "visitor"] = "visitor"
    gender: Literal["male", "female"] | None = None

    @field_validator("phone")
    @classmethod
    def phone_format(cls, v: str) -> str:
        v = v.strip().replace(" ", "")
        if not v.startswith("+"):
            raise ValueError("phone must start with country code e.g. +966")
        return v


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshRequest(BaseModel):
    refresh_token: str


class UpdateProfileRequest(BaseModel):
    name: str | None = None
    nationality: str | None = None
    language: Literal["ar", "en"] | None = None
    user_type: Literal["hajj", "umrah", "visitor"] | None = None
    permit_number: str | None = None
    gender: Literal["male", "female"] | None = None
    hotel_lat: float | None = None
    hotel_lng: float | None = None
    hotel_name: str | None = None
    push_token: str | None = None


class UserOut(BaseModel):
    id: UUID
    phone: str
    name: str | None
    nationality: str | None
    language: str
    user_type: str
    gender: str | None
    hotel_lat: float | None
    hotel_lng: float | None
    hotel_name: str | None


class LocationUpdate(BaseModel):
    lat: float
    lng: float
    altitude: float | None = None
    floor: int = 0
    heading: float | None = None
    accuracy: float | None = None
