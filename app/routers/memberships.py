from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.auth import get_current_admin, get_current_user
from app.core.database import get_db
from app.models.membership import MembershipPayment, PaymentStatus, Plan
from app.models.user import User
from app.schemas.membership import (
    AthleteResponse,
    PaymentCreate,
    PaymentResponse,
    PlanCreate,
    PlanResponse,
    PlanUpdate,
)

router = APIRouter(prefix="/memberships", tags=["Membresías y Pagos"])


def sync_payment_status(payment: MembershipPayment) -> bool:
    if payment.estado == PaymentStatus.ACTIVO and payment.fecha_fin < date.today():
        payment.estado = PaymentStatus.VENCIDO
        return True
    return False


@router.post("/plans", response_model=PlanResponse, status_code=status.HTTP_201_CREATED)
def create_plan(
    plan: PlanCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    db_plan = Plan(**plan.model_dump())
    db.add(db_plan)
    db.commit()
    db.refresh(db_plan)
    return db_plan


@router.get("/plans/admin", response_model=list[PlanResponse])
def get_all_plans(
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    return db.query(Plan).order_by(Plan.id.desc()).all()


@router.patch("/plans/{plan_id}", response_model=PlanResponse)
def update_plan(
    plan_id: int,
    plan_update: PlanUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    db_plan = db.query(Plan).filter(Plan.id == plan_id).first()
    if not db_plan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan no encontrado.")

    for field, value in plan_update.model_dump(exclude_unset=True).items():
        setattr(db_plan, field, value)
    db.commit()
    db.refresh(db_plan)
    return db_plan


@router.get("/plans", response_model=list[PlanResponse])
def get_active_plans(db: Session = Depends(get_db)):
    return db.query(Plan).filter(Plan.is_active.is_(True)).order_by(Plan.id.desc()).all()


@router.post("/pay", response_model=PaymentResponse, status_code=status.HTTP_201_CREATED)
def register_payment(
    payment: PaymentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    plan = db.query(Plan).filter(Plan.id == payment.plan_id, Plan.is_active.is_(True)).first()
    if not plan:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="El plan seleccionado no existe o no está disponible.",
        )

    latest_end = db.query(func.max(MembershipPayment.fecha_fin)).filter(
        MembershipPayment.user_id == current_user.id,
        MembershipPayment.estado.in_([PaymentStatus.PENDIENTE, PaymentStatus.ACTIVO]),
    ).scalar()

    inicio = date.today()
    if latest_end and latest_end >= inicio:
        inicio = latest_end + timedelta(days=1)
    fin = inicio + timedelta(days=plan.duracion_dias - 1)

    new_payment = MembershipPayment(
        user_id=current_user.id,
        plan_id=plan.id,
        monto_pagado=plan.precio,
        metodo_pago=payment.metodo_pago,
        referencia=payment.referencia,
        estado=PaymentStatus.PENDIENTE,
        fecha_inicio=inicio,
        fecha_fin=fin,
    )
    db.add(new_payment)
    db.commit()
    db.refresh(new_payment)
    return new_payment


@router.get("/my-history", response_model=list[PaymentResponse])
def get_my_memberships(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    payments = (
        db.query(MembershipPayment)
        .filter(MembershipPayment.user_id == current_user.id)
        .order_by(MembershipPayment.fecha_inicio.desc(), MembershipPayment.id.desc())
        .all()
    )
    changed = False
    for payment in payments:
        changed = sync_payment_status(payment) or changed
    if changed:
        db.commit()
    return payments


@router.get("/athletes", response_model=list[AthleteResponse])
def get_athletes_overview(
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    users = db.query(User).order_by(User.nombre.asc(), User.id.asc()).all()
    payments = (
        db.query(MembershipPayment)
        .options(joinedload(MembershipPayment.plan))
        .order_by(MembershipPayment.fecha_fin.desc(), MembershipPayment.id.desc())
        .all()
    )

    payments_by_user: dict[int, list[MembershipPayment]] = {}
    changed = False
    for payment in payments:
        changed = sync_payment_status(payment) or changed
        payments_by_user.setdefault(payment.user_id, []).append(payment)
    if changed:
        db.commit()

    today = date.today()
    result = []
    for user in users:
        history = payments_by_user.get(user.id, [])
        active = next(
            (
                payment
                for payment in history
                if payment.estado == PaymentStatus.ACTIVO and payment.fecha_fin >= today
            ),
            None,
        )
        pending = next(
            (payment for payment in history if payment.estado == PaymentStatus.PENDIENTE),
            None,
        )
        expired = next(
            (payment for payment in history if payment.estado == PaymentStatus.VENCIDO),
            None,
        )

        if active:
            estado = "activo"
            membership = active
            dias_restantes = (active.fecha_fin - today).days
            debe_mensualidad = False
        elif pending:
            estado = "pendiente"
            membership = pending
            dias_restantes = None
            debe_mensualidad = False
        elif expired:
            estado = "vencido"
            membership = expired
            dias_restantes = (expired.fecha_fin - today).days
            debe_mensualidad = True
        else:
            estado = "sin_membresia"
            membership = None
            dias_restantes = None
            debe_mensualidad = True

        result.append(
            AthleteResponse(
                id=user.id,
                nombre=user.nombre,
                email=user.email,
                is_active=user.is_active,
                is_admin=user.is_admin,
                estado_membresia=estado,
                plan=membership.plan.nombre if membership and membership.plan else None,
                fecha_inicio=membership.fecha_inicio if membership else None,
                fecha_fin=membership.fecha_fin if membership else None,
                dias_restantes=dias_restantes,
                debe_mensualidad=debe_mensualidad,
            )
        )
    return result


@router.get("/payments/pending", response_model=list[PaymentResponse])
def get_pending_payments(
    skip: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    return (
        db.query(MembershipPayment)
        .filter(MembershipPayment.estado == PaymentStatus.PENDIENTE)
        .order_by(MembershipPayment.created_at.asc(), MembershipPayment.id.asc())
        .offset(skip)
        .limit(limit)
        .all()
    )


@router.patch("/payments/{payment_id}/approve", response_model=PaymentResponse)
def approve_payment(
    payment_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    payment = db.query(MembershipPayment).filter(MembershipPayment.id == payment_id).first()
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pago no encontrado.")

    if payment.estado in (PaymentStatus.PENDIENTE, PaymentStatus.RECHAZADO):
        payment.estado = (
            PaymentStatus.VENCIDO
            if payment.fecha_fin < date.today()
            else PaymentStatus.ACTIVO
        )
    db.commit()
    db.refresh(payment)
    return payment


@router.patch("/payments/{payment_id}/reject", response_model=PaymentResponse)
def reject_payment(
    payment_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    payment = db.query(MembershipPayment).filter(MembershipPayment.id == payment_id).first()
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pago no encontrado.")

    payment.estado = PaymentStatus.RECHAZADO
    db.commit()
    db.refresh(payment)
    return payment
