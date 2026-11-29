from datetime import date, timedelta

from app.models.membership import MembershipPayment
from app.models.user import User
from tests.test_auth import auth_headers, login, register


def make_admin(client, db, email="admin@victory.com"):
    register(client, email=email, password="secreto123")
    token = login(client, email=email, password="secreto123").json()["access_token"]
    user = db.query(User).filter(User.email == email).first()
    user.is_admin = True
    db.commit()
    return auth_headers(token)


def create_plan(client, admin_headers):
    response = client.post(
        "/memberships/plans",
        json={"nombre": "Mensual", "precio": 45.5, "duracion_dias": 30},
        headers=admin_headers,
    )
    assert response.status_code == 201
    return response.json()["id"]


def test_payment_is_pending_and_dates_are_server_side(client, db):
    admin_headers = make_admin(client, db)
    plan_id = create_plan(client, admin_headers)

    register(client)
    token = login(client).json()["access_token"]
    payload = {
        "plan_id": plan_id,
        "metodo_pago": "Zelle",
        "referencia": "REF-1",
        "fecha_inicio": "2020-01-01",
    }
    response = client.post("/memberships/pay", json=payload, headers=auth_headers(token))

    assert response.status_code == 201
    body = response.json()
    assert body["estado"] == "pendiente"
    assert body["fecha_inicio"] == date.today().isoformat()
    assert body["fecha_fin"] == (date.today() + timedelta(days=29)).isoformat()
    assert body["is_current"] is False


def test_admin_approval_activates_membership(client, db):
    admin_headers = make_admin(client, db)
    plan_id = create_plan(client, admin_headers)

    register(client)
    token = login(client).json()["access_token"]
    payment_id = client.post(
        "/memberships/pay",
        json={"plan_id": plan_id, "metodo_pago": "Efectivo"},
        headers=auth_headers(token),
    ).json()["id"]

    pending = client.get("/memberships/payments/pending", headers=admin_headers)
    assert pending.status_code == 200
    assert [item["id"] for item in pending.json()] == [payment_id]

    approved = client.patch(
        f"/memberships/payments/{payment_id}/approve",
        headers=admin_headers,
    )
    assert approved.status_code == 200
    assert approved.json()["estado"] == "activo"
    assert approved.json()["is_current"] is True

    history = client.get("/memberships/my-history", headers=auth_headers(token)).json()
    assert history[0]["is_current"] is True


def test_expired_membership_is_marked_vencido(client, db):
    admin_headers = make_admin(client, db)
    plan_id = create_plan(client, admin_headers)

    register(client)
    token = login(client).json()["access_token"]
    payment_id = client.post(
        "/memberships/pay",
        json={"plan_id": plan_id, "metodo_pago": "Transferencia"},
        headers=auth_headers(token),
    ).json()["id"]
    client.patch(f"/memberships/payments/{payment_id}/approve", headers=admin_headers)

    payment = db.query(MembershipPayment).filter(MembershipPayment.id == payment_id).first()
    payment.fecha_inicio = date.today() - timedelta(days=60)
    payment.fecha_fin = date.today() - timedelta(days=31)
    db.commit()

    history = client.get("/memberships/my-history", headers=auth_headers(token)).json()
    assert history[0]["estado"] == "vencido"
    assert history[0]["is_current"] is False


def test_renewal_starts_after_current_period(client, db):
    admin_headers = make_admin(client, db)
    plan_id = create_plan(client, admin_headers)

    register(client)
    token = login(client).json()["access_token"]
    first = client.post(
        "/memberships/pay",
        json={"plan_id": plan_id, "metodo_pago": "Zelle"},
        headers=auth_headers(token),
    ).json()
    client.patch(f"/memberships/payments/{first['id']}/approve", headers=admin_headers)

    second = client.post(
        "/memberships/pay",
        json={"plan_id": plan_id, "metodo_pago": "Zelle"},
        headers=auth_headers(token),
    ).json()

    expected = date.fromisoformat(first["fecha_fin"]) + timedelta(days=1)
    assert second["fecha_inicio"] == expected.isoformat()
