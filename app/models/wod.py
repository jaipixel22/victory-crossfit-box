from datetime import date, datetime, timezone

from sqlalchemy import Boolean, Column, Date, DateTime, Integer, String, Text

from app.core.database import Base


class WOD(Base):
    __tablename__ = "wods"

    id = Column(Integer, primary_key=True, index=True)
    titulo = Column(String(100), nullable=False)
    tipo = Column(String(50), nullable=False)
    descripcion = Column(Text, nullable=False)
    fecha_programada = Column(Date, default=date.today, nullable=False, index=True)
    is_pinned = Column(Boolean, default=False, nullable=False, index=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)
