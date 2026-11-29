from app.cli import ensure_admin
from app.core.security import verify_password
from app.models.user import User


def test_ensure_admin_promotes_existing_user(db):
    user = User(
        nombre="Atleta",
        email="atleta@victory.com",
        hashed_password="hash-anterior-invalido",
    )
    db.add(user)
    db.commit()

    ensure_admin(
        db,
        email="ATLETA@Victory.com",
        password="nueva-clave-segura",
        nombre="Admin",
    )

    db.commit()
    db.refresh(user)
    assert user.email == "atleta@victory.com"
    assert user.is_active is True
    assert user.is_admin is True
    assert verify_password("nueva-clave-segura", user.hashed_password) is True


def test_ensure_admin_creates_new_user(db):
    user = ensure_admin(
        db,
        email="nuevo@victory.com",
        password="clave-segura-123",
        nombre="Nuevo Admin",
    )
    db.commit()
    db.refresh(user)

    assert user.email == "nuevo@victory.com"
    assert user.nombre == "Nuevo Admin"
    assert user.is_active is True
    assert user.is_admin is True
    assert verify_password("clave-segura-123", user.hashed_password) is True
