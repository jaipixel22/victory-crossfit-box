from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    PROJECT_NAME: str = "Victory CrossFit Box API"
    DATABASE_URL: str = "sqlite:///./victory.db"
    SECRET_KEY: str = Field(min_length=32)
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=60, gt=0)
    CORS_ORIGINS: list[str] = [
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ]
    AUTO_CREATE_TABLES: bool = False
    LOGIN_RATE_LIMIT: int = Field(default=5, gt=0)
    LOGIN_RATE_WINDOW_SECONDS: int = Field(default=60, gt=0)


settings = Settings()
