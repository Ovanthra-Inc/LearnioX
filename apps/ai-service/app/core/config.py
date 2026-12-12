from pathlib import Path
from typing import List, Optional
from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

central_env = ".env"
for parent_dir in Path(__file__).resolve().parents:
    candidate = parent_dir / ".env"
    if candidate.exists():
        central_env = str(candidate)
        break



class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    # Server & Port
    AI_SERVICE_HOST: str = "127.0.0.1"
    AI_SERVICE_PORT: int = 8001

    # Logging & Observability
    LOG_LEVEL: str = "INFO"
    LEARNIOX_LOG_DIR: str = "/var/log/learniox"
    LOG_FILE_MAX_BYTES: int = 26214400
    LOG_FILE_BACKUP_COUNT: int = 10
    APPLICATIONINSIGHTS_CONNECTION_STRING: Optional[str] = None

    # Rate Limiting
    AI_RATE_LIMIT_PER_MINUTE: int = 30

    # AI Engine Provider Toggle ("azure" | "gemini" | "mock")
    AI_PROVIDER: str = "azure"

    # Azure AI Foundry / Azure OpenAI Settings
    AZURE_AI_ENDPOINT: Optional[str] = None
    AZURE_OPENAI_ENDPOINT: Optional[str] = None
    AZURE_OPENAI_RESOURCE_ENDPOINT: Optional[str] = None
    AZURE_AI_PROJECT_ENDPOINT: Optional[str] = None
    AZURE_AI_API_KEY: Optional[str] = None
    AZURE_OPENAI_API_KEY: Optional[str] = None
    AZURE_AI_DEPLOYMENT_NAME: str = "gpt-5-mini"
    AZURE_OPENAI_DEPLOYMENT_NAME: Optional[str] = None
    AZURE_OPENAI_MODEL_NAME: Optional[str] = None
    AZURE_AI_API_VERSION: str = "2024-08-01-preview"

    # Tavily AI Search (Real-time web search for AI agents & RAG)
    TAVILY_API_KEY: Optional[str] = None

    @property
    def effective_azure_api_key(self) -> Optional[str]:
        return self.AZURE_OPENAI_API_KEY or self.AZURE_AI_API_KEY

    @property
    def effective_azure_endpoint(self) -> Optional[str]:
        return (
            self.AZURE_OPENAI_RESOURCE_ENDPOINT
            or self.AZURE_OPENAI_ENDPOINT
            or self.AZURE_AI_ENDPOINT
        )

    @property
    def effective_azure_deployment(self) -> str:
        return (
            self.AZURE_OPENAI_DEPLOYMENT_NAME
            or self.AZURE_OPENAI_MODEL_NAME
            or self.AZURE_AI_DEPLOYMENT_NAME
            or "gpt-5-mini"
        )

    # Google Gemini AI Settings (Alternative)
    GEMINI_API_KEY: Optional[str] = None
    AI_MODEL_NAME: str = "gemini-1.5-flash"
    AI_TEMPERATURE: float = 0.2
    AI_MAX_OUTPUT_TOKENS: int = 4096
    AI_STREAMING_TIMEOUT_SECONDS: float = 10.0

    # Speech-to-Text & Lecture Transcription Testing Settings
    OPENAI_API_KEY: Optional[str] = None
    WHISPER_MODEL: str = "whisper-1"
    MAX_TRANSCRIPTION_FILE_SIZE_MB: int = 100
    TRANSCRIPTION_STORAGE_DIR: str = "/app/storage/lecture_transcription_test"

    # Redis Cache & Background Tasks
    REDIS_URL: str = "redis://redis:6379/1"

    # Microservice mesh URLs
    SERVER_SERVICE_URL: str = "http://server-service:8000"
    LIVE_SERVICE_URL: str = "http://live-service:8003"
    INTERNAL_API_KEY: Optional[str] = None
    INTERNAL_API_KEY_PREVIOUS: Optional[str] = None

    @field_validator("INTERNAL_API_KEY")
    @classmethod
    def validate_internal_api_key(cls, value: Optional[str]) -> Optional[str]:
        if value and (len(value) < 32 or "diagnostic_key_2026" in value):
            raise ValueError("INTERNAL_API_KEY must be a unique random value of at least 32 characters")
        return value or None

    # Cross-Origin Resource Sharing (CORS)
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://localhost:8000",
        "http://localhost:8080",
        "http://localhost",
    ]

    model_config = SettingsConfigDict(
        env_file=central_env,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @model_validator(mode="after")
    def validate_production_settings(self) -> "Settings":
        if self.ENVIRONMENT.lower() == "production":
            if "*" in self.CORS_ORIGINS:
                raise ValueError("Wildcard CORS origin '*' is not allowed in production environment.")
            if self.DEBUG:
                raise ValueError("DEBUG must be False in production environment.")
            if not self.INTERNAL_API_KEY:
                raise ValueError("INTERNAL_API_KEY must be set in production environment.")
        return self


settings = Settings()
