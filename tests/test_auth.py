from app.models.user import User


def register(client, email="atleta@victory.com", password="secreto123"):
    return client.post(
        "/users/register",
        json={"nombre": "Atleta Prueba", "email": email, "password": password},
    )


def login(client, email="atleta@victory.com", password="secreto123"):
    return client.post(
        "/users/login",
        data={"username": email, "password": password},
    )


def auth_headers(token):
    return {"Authorization": f"Bearer {token}"}


def test_register_login_and_me(client):
    created = register(client, email="Atleta@Victory.com")
    assert created.status_code == 201
    assert created.json()["email"] == "atleta@victory.com"

    duplicate = register(client, email="atleta@victory.com")
    assert duplicate.status_code == 409

    wrong = login(client, password="incorrecta")
    assert wrong.status_code == 401

    logged_in = login(client, email="ATLETA@victory.com")
    assert logged_in.status_code == 200
    token = logged_in.json()["access_token"]

    me = client.get("/users/me", headers=auth_headers(token))
    assert me.status_code == 200
    assert me.json()["nombre"] == "Atleta Prueba"
    assert me.json()["is_admin"] is False


def test_inactive_user_cannot_use_token(client, db):
    register(client)
    token = login(client).json()["access_token"]

    user = db.query(User).filter(User.email == "atleta@victory.com").first()
    user.is_active = False
    db.commit()

    response = client.get("/users/me", headers=auth_headers(token))
    assert response.status_code == 401


def test_password_minimum_is_enforced(client):
    response = register(client, password="12345")
    assert response.status_code == 422


def test_healthz(client):
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
