import os
from pathlib import Path
from typing import List, Optional
from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Locate central .env file
parents = Path(__file__).resolve().parents
central_env = str(parents[4] / ".env") if len(parents) > 4 and (parents[4] / ".env").exists() else ".env"


class LiveSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=central_env,
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )

    PROJECT_NAME: str = "LearnioX Live Classroom Service"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    PORT: int = 8003
    API_V1_STR: str = "/api/v1/live"

    # Logging & Observability
    LOG_LEVEL: str = "INFO"
    LEARNIOX_LOG_DIR: str = "/var/log/learniox"
    LOG_FILE_MAX_BYTES: int = 26214400
    LOG_FILE_BACKUP_COUNT: int = 10
    APPLICATIONINSIGHTS_CONNECTION_STRING: Optional[str] = None

    # Security & JWT
    SECRET_KEY: str
    SECRET_KEY_PREVIOUS: Optional[str] = None
    ALGORITHM: str = "HS256"
    INTERNAL_API_KEY: Optional[str] = None
    INTERNAL_API_KEY_PREVIOUS: Optional[str] = None

    @field_validator("SECRET_KEY")
    @classmethod
    def validate_secret_key(cls, value: str) -> str:
        if not value or len(value) < 32 or "change_in_production" in value:
            raise ValueError("SECRET_KEY must be a unique random value of at least 32 characters")
        return value

    @field_validator("INTERNAL_API_KEY")
    @classmethod
    def validate_internal_api_key(cls, value: Optional[str]) -> Optional[str]:
        if value and (len(value) < 32 or "diagnostic_key_2026" in value):
            raise ValueError("INTERNAL_API_KEY must be a unique random value of at least 32 characters")
        return value or None
    JOIN_TICKET_EXPIRE_SECONDS: int = 120

    # PostgreSQL Database
    POSTGRES_SERVER: str = "postgres"
    POSTGRES_PORT: int = 5432
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str = "postgres"
    POSTGRES_DB: str = "learniox"
    DATABASE_URL: str
    DB_POOL_SIZE: int = 25
    DB_MAX_OVERFLOW: int = 15
    DB_POOL_RECYCLE: int = 1800
    DB_STATEMENT_CACHE_SIZE: int = 0

    # Redis Cache & Realtime Pub/Sub
    REDIS_HOST: str = "redis"
    REDIS_PORT: int = 6379
    REDIS_URL: str = "redis://redis:6379"
    REDIS_DB: int = 0

    # Internal Microservice Links
    SERVER_SERVICE_URL: str = "http://server-service:8000"
    AI_SERVICE_URL: str = "http://ai-service:8001"

    # Media Provider Configuration
    MEDIA_PROVIDER: str = "dev"  # "dev" | "livekit"
    LIVEKIT_API_KEY: str = ""
    LIVEKIT_API_SECRET: str = ""
    LIVEKIT_URL: str = "wss://livekit.learniox.local"

    # Classroom Policies Defaults
    MAX_PARTICIPANTS_PER_CLASS: int = 1000
    REACTION_BATCH_INTERVAL_MS: int = 200
    CHAT_RATE_LIMIT_PER_SEC: float = 0.5  # max 1 message per 2 seconds
    ATTENDANCE_MIN_PERCENTAGE_PRESENT: float = 75.0
    ATTENDANCE_MIN_PERCENTAGE_LATE: float = 50.0

    # CORS
    CORS_ORIGINS: List[str] = [
        "https://localhost",
        "http://localhost",
        "http://localhost:3000",
        "http://localhost:8000",
        "http://localhost:8080",
    ]

    @model_validator(mode="after")
    def validate_production_settings(self) -> "LiveSettings":
        if self.ENVIRONMENT.lower() == "production":
            if "*" in self.CORS_ORIGINS:
                raise ValueError("Wildcard CORS origin '*' is not allowed in production environment.")
            if self.DEBUG:
                raise ValueError("DEBUG must be False in production environment.")
            if not self.INTERNAL_API_KEY:
                raise ValueError("INTERNAL_API_KEY must be set in production environment.")
            if not self.POSTGRES_PASSWORD or self.POSTGRES_PASSWORD == "postgres":
                raise ValueError("POSTGRES_PASSWORD must be a non-default secret in production environment.")
        return self


settings = LiveSettings()
