from datetime import datetime
from typing import Optional
from uuid import UUID
from pydantic import BaseModel, ConfigDict, EmailStr, Field


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: EmailStr
    name: str
    picture: Optional[str] = None
    avatar_file_id: Optional[UUID] = None
    provider: Optional[str] = "email"
    signup_method: Optional[str] = "email_password"
    last_login_method: Optional[str] = None
    is_active: bool = True
    is_verified: bool = False
    is_superuser: bool = False
    language: Optional[str] = "en"
    theme: Optional[str] = "light"
    created_at: Optional[datetime] = None


class UserUpdate(BaseModel):
    name: Optional[str] = None
    picture: Optional[str] = None


class AvatarRequest(BaseModel):
    file_id: UUID


class UserPreferencesRequest(BaseModel):
    language: Optional[str] = Field(None, max_length=10)
    theme: Optional[str] = Field(None, max_length=20)
