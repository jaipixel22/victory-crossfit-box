import os

os.environ.setdefault("DATABASE_URL", "sqlite:///./test-victory.db")
os.environ.setdefault("SECRET_KEY", "test-secret-key-with-at-least-32-characters")
os.environ.setdefault("AUTO_CREATE_TABLES", "false")
os.environ.setdefault("CORS_ORIGINS", '["http://testserver"]')

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core import rate_limit
from app.core.database import Base, get_db
from app.main import app

test_engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
Base.metadata.create_all(bind=test_engine)


@pytest.fixture
def db():
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture(autouse=True)
def override_db(db):
    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    rate_limit._attempts.clear()
    yield
    app.dependency_overrides.clear()
    db.rollback()
    for table in reversed(Base.metadata.sorted_tables):
        db.execute(table.delete())
    db.commit()


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client
