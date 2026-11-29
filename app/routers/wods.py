from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.auth import get_current_admin
from app.core.database import get_db
from app.models.user import User
from app.models.wod import WOD
from app.schemas.wod import WODCreate, WODResponse, WODUpdate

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


@router.patch("/{wod_id}", response_model=WODResponse)
def update_wod(
    wod_id: int,
    wod_update: WODUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    db_wod = db.query(WOD).filter(WOD.id == wod_id).first()
    if not db_wod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="WOD no encontrado.")

    for field, value in wod_update.model_dump(exclude_unset=True).items():
        setattr(db_wod, field, value)
    db.commit()
    db.refresh(db_wod)
    return db_wod


@router.delete("/{wod_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_wod(
    wod_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    db_wod = db.query(WOD).filter(WOD.id == wod_id).first()
    if not db_wod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="WOD no encontrado.")

    db.delete(db_wod)
    db.commit()


@router.get("/", response_model=list[WODResponse])
def get_wods(
    skip: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 10,
    db: Session = Depends(get_db),
):
    return (
        db.query(WOD)
        .order_by(
            WOD.is_pinned.desc(),
            WOD.fecha_programada.desc(),
            WOD.created_at.desc(),
            WOD.id.desc(),
        )
        .offset(skip)
        .limit(limit)
        .all()
    )


@router.get("/fecha/{fecha_prog}", response_model=list[WODResponse])
def get_wod_by_date(fecha_prog: date, db: Session = Depends(get_db)):
    return (
        db.query(WOD)
        .filter(WOD.fecha_programada == fecha_prog)
        .order_by(WOD.is_pinned.desc(), WOD.created_at.desc(), WOD.id.desc())
        .all()
    )
