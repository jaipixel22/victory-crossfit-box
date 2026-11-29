# Victory CrossFit Box

API FastAPI + app móvil para gestionar atletas, WODs, planes de membresía y reportes de pago.

## Requisitos

- Python 3.10 o superior
- SQLite para desarrollo local; PostgreSQL para producción

## Instalación

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env
```

Edita `.env` y reemplaza `SECRET_KEY` por una cadena aleatoria de al menos 32 caracteres.

## Base de datos

Para desarrollo rápido, deja `AUTO_CREATE_TABLES=true` en `.env`.

Para producción, usa migraciones:

```bash
alembic upgrade head
```

## Ejecutar

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

- App: http://localhost:8000/app
- Docs: http://localhost:8000/docs
- Salud: http://localhost:8000/healthz

## Crear administrador

```bash
python -m app.cli create-admin --email admin@victorybox.com --password "contraseña-segura" --nombre Admin
```

El administrador puede publicar WODs, crear planes y aprobar pagos.

## Flujo de membresía

1. El atleta reporta un pago con `POST /memberships/pay`.
2. El pago queda `pendiente`; el servidor calcula `fecha_inicio` y `fecha_fin`.
3. Un administrador revisa `GET /memberships/payments/pending`.
4. El administrador aprueba con `PATCH /memberships/payments/{id}/approve` o rechaza con `PATCH /memberships/payments/{id}/reject`.
5. La app muestra `AL DÍA` solo si el estado es `activo` y `fecha_fin` no ha vencido.

## Configuración del frontend

Por defecto usa `window.location.origin`. Para servir la API en otro dominio, define antes de cargar `app.js`:

```html
<script>window.VCF_API_URL = "https://api.ejemplo.com";</script>
```

## Variables de entorno

| Variable | Descripción |
| --- | --- |
| `DATABASE_URL` | URL de SQLAlchemy (`sqlite:///./victory.db` o `postgresql+psycopg://...`). |
| `SECRET_KEY` | Secreto para firmar JWT; mínimo 32 caracteres. |
| `ALGORITHM` | Algoritmo JWT, por defecto `HS256`. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Vigencia del token, por defecto 60. |
| `CORS_ORIGINS` | Lista JSON de orígenes permitidos. |
| `AUTO_CREATE_TABLES` | Crea tablas al iniciar; usar solo en desarrollo. |
| `LOGIN_RATE_LIMIT` | Intentos de login permitidos por ventana. |
| `LOGIN_RATE_WINDOW_SECONDS` | Ventana en segundos para el límite de login. |

El límite de intentos es en memoria; en despliegues con varios workers, reemplázalo por un almacén compartido como Redis.

## Calidad

```bash
pytest
ruff check .
pip-audit
```

## Licencia

MIT.
