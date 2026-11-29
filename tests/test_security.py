from tests.test_auth import auth_headers, login, register


def promote_to_admin(db, email):
    from app.models.user import User

    user = db.query(User).filter(User.email == email).first()
    user.is_admin = True
    db.commit()


def test_wod_creation_requires_admin(client, db):
    register(client)
    token = login(client).json()["access_token"]
    payload = {
        "titulo": "Fran",
        "tipo": "For Time",
        "descripcion": "21-15-9 thrusters y pull-ups",
        "fecha_programada": "2026-11-28",
    }

    anonymous = client.post("/wods/", json=payload)
    assert anonymous.status_code == 401

    athlete = client.post("/wods/", json=payload, headers=auth_headers(token))
    assert athlete.status_code == 403

    promote_to_admin(db, "atleta@victory.com")
    admin = client.post("/wods/", json=payload, headers=auth_headers(token))
    assert admin.status_code == 201
    assert admin.json()["titulo"] == "Fran"


def test_plan_creation_requires_admin(client, db):
    register(client)
    token = login(client).json()["access_token"]
    payload = {"nombre": "Mensual", "precio": 45.5, "duracion_dias": 30}

    assert client.post("/memberships/plans", json=payload).status_code == 401
    assert client.post("/memberships/plans", json=payload, headers=auth_headers(token)).status_code == 403

    promote_to_admin(db, "atleta@victory.com")
    response = client.post("/memberships/plans", json=payload, headers=auth_headers(token))
    assert response.status_code == 201
    assert response.json()["precio"] == 45.5


def test_wod_listing_is_public_and_ordered(client, db):
    register(client)
    token = login(client).json()["access_token"]
    promote_to_admin(db, "atleta@victory.com")

    for index, day in enumerate(["2026-11-20", "2026-11-25"]):
        response = client.post(
            "/wods/",
            json={
                "titulo": f"WOD {index}",
                "tipo": "AMRAP",
                "descripcion": "Ejercicios",
                "fecha_programada": day,
            },
            headers=auth_headers(token),
        )
        assert response.status_code == 201

    listing = client.get("/wods/").json()
    assert [item["fecha_programada"] for item in listing] == ["2026-11-25", "2026-11-20"]
