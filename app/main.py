from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.core.config import settings
from app.core.database import init_db
from app.routers import memberships, users, wods

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "Frontend"
if not FRONTEND_DIR.is_dir():
    raise RuntimeError(f"No se encontró la carpeta Frontend en {FRONTEND_DIR}")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if settings.AUTO_CREATE_TABLES:
        init_db()
    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Backend para la gestión de atletas, WODs y membresías.",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(users.router)
app.include_router(wods.router)
app.include_router(memberships.router)


@app.get("/")
def read_root():
    return {"mensaje": "API activa. Entra a /app para ver la interfaz móvil."}


@app.get("/healthz")
def healthz():
    return {"status": "ok"}


app.mount("/app", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
