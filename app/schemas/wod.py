from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field


class WODBase(BaseModel):
    titulo: str = Field(min_length=1, max_length=100)
    tipo: str = Field(min_length=1, max_length=50)
    descripcion: str = Field(min_length=1)
    fecha_programada: date
    is_pinned: bool = False


class WODCreate(WODBase):
    pass


class WODUpdate(BaseModel):
    titulo: str | None = Field(default=None, min_length=1, max_length=100)
    tipo: str | None = Field(default=None, min_length=1, max_length=50)
    descripcion: str | None = Field(default=None, min_length=1)
    fecha_programada: date | None = None
    is_pinned: bool | None = None


class WODResponse(WODBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime
