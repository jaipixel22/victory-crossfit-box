from app.core.security import create_access_token, get_password_hash
from app.models.user import User


def make_user(db, email: str, is_admin: bool = False) -> User:
    user = User(
        nombre="Usuario Prueba",
        email=email,
        hashed_password=get_password_hash("clave-segura"),
        is_active=True,
        is_admin=is_admin,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def auth_headers(email: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token({'sub': email})}"}


def test_non_admin_cannot_manage_box(client, db):
    user = make_user(db, "atleta@victory.com")
    headers = auth_headers(user.email)

    assert client.patch("/wods/1", json={"titulo": "Nuevo"}, headers=headers).status_code == 403
    assert client.delete("/wods/1", headers=headers).status_code == 403
    assert client.patch(
        "/memberships/plans/1", json={"is_active": False}, headers=headers
    ).status_code == 403
    assert client.get("/users/", headers=headers).status_code == 403
    assert client.patch(
        "/users/1/admin", json={"is_admin": True}, headers=headers
    ).status_code == 403


def test_admin_can_update_and_delete_wods(client, db):
    admin = make_user(db, "admin@victory.com", is_admin=True)
    headers = auth_headers(admin.email)

    created = client.post(
        "/wods/",
        json={
            "titulo": "WOD original",
            "tipo": "Fuerza",
            "descripcion": "Series de sentadillas",
            "fecha_programada": "2026-12-01",
        },
        headers=headers,
    )
    assert created.status_code == 201
    wod_id = created.json()["id"]

    updated = client.patch(
        f"/wods/{wod_id}",
        json={"titulo": "WOD editado", "descripcion": "Series de peso muerto"},
        headers=headers,
    )
    assert updated.status_code == 200
    assert updated.json()["titulo"] == "WOD editado"
    assert updated.json()["descripcion"] == "Series de peso muerto"
    assert updated.json()["fecha_programada"] == "2026-12-01"

    assert client.delete(f"/wods/{wod_id}", headers=headers).status_code == 204
    remaining = client.get("/wods/").json()
    assert all(item["id"] != wod_id for item in remaining)


def test_admin_can_update_plans(client, db):
    admin = make_user(db, "admin@victory.com", is_admin=True)
    headers = auth_headers(admin.email)

    created = client.post(
        "/memberships/plans",
        json={
            "nombre": "Mensual",
            "precio": 50,
            "duracion_dias": 30,
            "descripcion": "Plan mensual",
        },
        headers=headers,
    )
    assert created.status_code == 201
    plan_id = created.json()["id"]

    updated = client.patch(
        f"/memberships/plans/{plan_id}",
        json={"precio": 55.5, "is_active": False},
        headers=headers,
    )
    assert updated.status_code == 200
    assert updated.json()["precio"] == 55.5
    assert updated.json()["is_active"] is False

    all_plans = client.get("/memberships/plans/admin", headers=headers)
    assert all_plans.status_code == 200
    assert len(all_plans.json()) == 1
    assert client.get("/memberships/plans").json() == []


def test_admin_can_grant_and_revoke_admin(client, db):
    admin = make_user(db, "admin@victory.com", is_admin=True)
    target = make_user(db, "entrenador@victory.com")
    headers = auth_headers(admin.email)

    listed = client.get("/users/", headers=headers)
    assert listed.status_code == 200
    assert {item["email"] for item in listed.json()} == {admin.email, target.email}

    granted = client.patch(
        f"/users/{target.id}/admin", json={"is_admin": True}, headers=headers
    )
    assert granted.status_code == 200
    assert granted.json()["is_admin"] is True

    revoked = client.patch(
        f"/users/{target.id}/admin", json={"is_admin": False}, headers=headers
    )
    assert revoked.status_code == 200
    assert revoked.json()["is_admin"] is False

    self_revoke = client.patch(
        f"/users/{admin.id}/admin", json={"is_admin": False}, headers=headers
    )
    assert self_revoke.status_code == 400
