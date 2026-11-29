import argparse

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.core.security import get_password_hash
from app.models.user import User


def ensure_admin(db: Session, email: str, password: str, nombre: str) -> User:
    email = email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if user:
        user.is_admin = True
        user.is_active = True
        user.hashed_password = get_password_hash(password)
        return user

    user = User(
        nombre=nombre.strip(),
        email=email,
        hashed_password=get_password_hash(password),
        is_active=True,
        is_admin=True,
    )
    db.add(user)
    return user


def create_admin(email: str, password: str, nombre: str) -> None:
    db = SessionLocal()
    try:
        ensure_admin(db, email, password, nombre)
        db.commit()
        print(f"Administrador listo: {email.strip().lower()}")
    except IntegrityError:
        db.rollback()
        print("No se pudo crear el administrador; revisa los datos e inténtalo de nuevo.")
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    subparsers = parser.add_subparsers(dest="command", required=True)
    admin_parser = subparsers.add_parser("create-admin", help="Crea o promueve un administrador")
    admin_parser.add_argument("--email", required=True)
    admin_parser.add_argument("--password", required=True)
    admin_parser.add_argument("--nombre", default="Administrador")
    args = parser.parse_args()

    if args.command == "create-admin":
        create_admin(args.email, args.password, args.nombre)


if __name__ == "__main__":
    main()
