from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.auth import get_current_admin
from app.core.database import get_db
from app.models.user import User
from app.models.wod import WOD
from app.schemas.wod import WODCreate, WODResponse

router = APIRouter(prefix="/wods", tags=["WODs (Entrenamientos)"])


@router.post("/", response_model=WODResponse, status_code=status.HTTP_201_CREATED)
def create_wod(
    wod: WODCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    db_wod = WOD(**wod.model_dump())
    db.add(db_wod)
    db.commit()
    db.refresh(db_wod)
    return db_wod


@router.get("/", response_model=list[WODResponse])
def get_wods(
    skip: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 10,
    db: Session = Depends(get_db),
):
    return (
        db.query(WOD)
        .order_by(WOD.fecha_programada.desc(), WOD.created_at.desc(), WOD.id.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )


@router.get("/fecha/{fecha_prog}", response_model=list[WODResponse])
def get_wod_by_date(fecha_prog: date, db: Session = Depends(get_db)):
    return (
        db.query(WOD)
        .filter(WOD.fecha_programada == fecha_prog)
        .order_by(WOD.created_at.desc(), WOD.id.desc())
        .all()
    )
