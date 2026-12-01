from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, computed_field

from app.models.membership import PaymentStatus


class PlanBase(BaseModel):
    nombre: str = Field(min_length=1, max_length=100)
    precio: float = Field(gt=0)
    duracion_dias: int = Field(gt=0)
    descripcion: str | None = Field(default=None, max_length=255)
    is_active: bool = True


class PlanCreate(PlanBase):
    pass


class PlanUpdate(BaseModel):
    nombre: str | None = Field(default=None, min_length=1, max_length=100)
    precio: float | None = Field(default=None, gt=0)
    duracion_dias: int | None = Field(default=None, gt=0)
    descripcion: str | None = Field(default=None, max_length=255)
    is_active: bool | None = None


class PlanResponse(PlanBase):
    model_config = ConfigDict(from_attributes=True)

    id: int


class PaymentCreate(BaseModel):
    plan_id: int = Field(gt=0)
    metodo_pago: Literal["Pago Móvil", "Zelle", "Efectivo", "Transferencia"]
    referencia: str | None = Field(default=None, max_length=100)


class PaymentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, use_enum_values=True)

    id: int
    user_id: int
    plan_id: int
    monto_pagado: float
    metodo_pago: str
    referencia: str | None
    estado: PaymentStatus
    fecha_inicio: date
    fecha_fin: date
    created_at: datetime

    @computed_field
    @property
    def is_current(self) -> bool:
        return self.estado == PaymentStatus.ACTIVO and self.fecha_fin >= date.today()


class AthleteResponse(BaseModel):
    id: int
    nombre: str
    email: str
    is_active: bool
    is_admin: bool
    estado_membresia: Literal["activo", "pendiente", "vencido", "sin_membresia"]
    plan: str | None = None
    fecha_inicio: date | None = None
    fecha_fin: date | None = None
    dias_restantes: int | None = None
    debe_mensualidad: bool
