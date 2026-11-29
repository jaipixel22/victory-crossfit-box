from datetime import datetime, timezone
from enum import Enum

from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Integer, Numeric, String
from sqlalchemy import Enum as SAEnum
from sqlalchemy.orm import relationship

from app.core.database import Base


class PaymentStatus(str, Enum):
    PENDIENTE = "pendiente"
    ACTIVO = "activo"
    VENCIDO = "vencido"
    RECHAZADO = "rechazado"


class Plan(Base):
    __tablename__ = "plans"

    id = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(100), nullable=False)
    precio = Column(Numeric(10, 2), nullable=False)
    duracion_dias = Column(Integer, nullable=False)
    descripcion = Column(String(255), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)


class MembershipPayment(Base):
    __tablename__ = "membership_payments"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    plan_id = Column(
        Integer, ForeignKey("plans.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    monto_pagado = Column(Numeric(10, 2), nullable=False)
    metodo_pago = Column(String(50), nullable=False)
    referencia = Column(String(100), nullable=True)
    estado = Column(
        SAEnum(PaymentStatus, values_callable=lambda enum: [member.value for member in enum]),
        default=PaymentStatus.PENDIENTE,
        nullable=False,
        index=True,
    )
    fecha_inicio = Column(Date, nullable=False)
    fecha_fin = Column(Date, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    usuario = relationship("User")
    plan = relationship("Plan")
