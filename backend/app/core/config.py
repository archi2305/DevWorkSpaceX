import logging
import os
from typing import List, Optional
from dotenv import load_dotenv
from pydantic import BaseModel

# Explicitly load .env file from parent directory
BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
load_dotenv(os.path.join(BASE_DIR, ".env"))

class Settings(BaseModel):
    PROJECT_NAME: str = os.getenv("PROJECT_NAME", "DevWorkspace X Backend")
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
    DEBUG: bool = os.getenv(
        "DEBUG",
        "false" if os.getenv("ENVIRONMENT", "development").lower() == "production" else "true",
    ).lower() == "true"
    
    # Database
    DATABASE_URL: str = (
        os.getenv("DATABASE_URL", "postgresql://archisnehi@localhost:5432/devworkspacex_db")
        .replace("postgres://", "postgresql://", 1)
    )
    
    # Redis
    REDIS_URL: str = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    
    # Security
    SECRET_KEY: str = os.getenv("SECRET_KEY", "devworkspacex_super_secret_jwt_key_2026_change_me")
    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "devworkspacex_super_secret_jwt_key_2026_change_me")
    JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))
    
    # CORS
    @property
    def cors_origins_list(self) -> List[str]:
        defaults = [
            "https://devworkspacex-frontend.onrender.com",
            "https://devworkspacex.onrender.com",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:3001"
        ]
        raw = os.getenv("CORS_ORIGINS") or os.getenv("ALLOWED_ORIGINS") or os.getenv("FRONTEND_URL")
        if raw:
            for item in raw.split(","):
                cleaned = item.strip()
                if cleaned and cleaned not in defaults:
                    defaults.append(cleaned)
        return defaults

    @property
    def CORS_ORIGINS(self) -> List[str]:
        return self.cors_origins_list

    @property
    def ALLOWED_ORIGINS(self) -> List[str]:
        return self.cors_origins_list

    # OAuth redirect base (frontend URL)
    OAUTH_REDIRECT_BASE_URL: str = os.getenv("OAUTH_REDIRECT_BASE_URL", os.getenv("FRONTEND_URL", "http://localhost:3000"))

    # Integration OAuth credentials (empty = mock mode)
    GITHUB_CLIENT_ID: str = os.getenv("GITHUB_CLIENT_ID", "")
    GITHUB_CLIENT_SECRET: str = os.getenv("GITHUB_CLIENT_SECRET", "")
    SLACK_CLIENT_ID: str = os.getenv("SLACK_CLIENT_ID", "")
    SLACK_CLIENT_SECRET: str = os.getenv("SLACK_CLIENT_SECRET", "")
    DISCORD_CLIENT_ID: str = os.getenv("DISCORD_CLIENT_ID", "")
    DISCORD_CLIENT_SECRET: str = os.getenv("DISCORD_CLIENT_SECRET", "")
    GOOGLE_CLIENT_ID: str = os.getenv("GOOGLE_CLIENT_ID", "")
    GOOGLE_CLIENT_SECRET: str = os.getenv("GOOGLE_CLIENT_SECRET", "")

    # Logging
    LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO")
    LOG_FORMAT: str = os.getenv("LOG_FORMAT", "json")
    LOG_DIR: str = os.getenv("LOG_DIR", "logs")

    # Rate Limiting
    RATE_LIMIT_PER_MINUTE: int = int(os.getenv("RATE_LIMIT_PER_MINUTE", "60"))

    # AWS Configuration
    AWS_ACCESS_KEY_ID: Optional[str] = os.getenv("AWS_ACCESS_KEY_ID")
    AWS_SECRET_ACCESS_KEY: Optional[str] = os.getenv("AWS_SECRET_ACCESS_KEY")
    AWS_REGION: str = os.getenv("AWS_REGION", "us-east-1")
    AWS_S3_BUCKET: Optional[str] = os.getenv("AWS_S3_BUCKET")

    # Email Configuration
    SMTP_HOST: Optional[str] = os.getenv("SMTP_HOST")
    SMTP_PORT: Optional[int] = int(os.getenv("SMTP_PORT", "587")) if os.getenv("SMTP_PORT") else None
    SMTP_USER: Optional[str] = os.getenv("SMTP_USER")
    SMTP_PASSWORD: Optional[str] = os.getenv("SMTP_PASSWORD")
    SMTP_FROM: Optional[str] = os.getenv("SMTP_FROM")

    # Groq Configuration
    GROQ_API_KEY: Optional[str] = os.getenv("GROQ_API_KEY")
    GROQ_MODEL: str = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")

    class Config:
        case_sensitive = True

settings = Settings()

if settings.ENVIRONMENT.lower() == "production" and (
    "change_me" in settings.JWT_SECRET_KEY or len(settings.JWT_SECRET_KEY) < 24
):
    logging.getLogger(__name__).warning(
        "SECURITY WARNING: JWT_SECRET_KEY appears weak or set to default in production."
    )
