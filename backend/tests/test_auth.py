import pytest
from django.conf import settings
from django.urls import reverse
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.models import User
from tests.factories import DEFAULT_PASSWORD, UserFactory

pytestmark = pytest.mark.django_db

COOKIE = settings.REFRESH_COOKIE_NAME


def register_payload(**overrides):
    payload = {
        "email": "nuevo@example.com",
        "password": DEFAULT_PASSWORD,
        "first_name": "Nuevo",
        "last_name": "Usuario",
    }
    payload.update(overrides)
    return payload


def login(client, user, password=DEFAULT_PASSWORD):
    return client.post(
        reverse("auth-login"), {"email": user.email, "password": password}, format="json"
    )


# ---------- registro ----------
def test_register_creates_student(api_client):
    response = api_client.post(reverse("auth-register"), register_payload(), format="json")
    assert response.status_code == 201
    assert response.data["email"] == "nuevo@example.com"
    assert response.data["role"] == "student"
    assert "password" not in response.data
    assert User.objects.get(email="nuevo@example.com").check_password(DEFAULT_PASSWORD)


def test_register_ignores_role_sent_by_client(api_client):
    payload = register_payload(role="admin", is_staff=True, is_superuser=True)
    response = api_client.post(reverse("auth-register"), payload, format="json")
    assert response.status_code == 201
    user = User.objects.get(email="nuevo@example.com")
    assert user.role == User.Role.STUDENT
    assert not user.is_staff and not user.is_superuser


def test_register_duplicate_email_is_case_insensitive(api_client):
    UserFactory(email="ana@example.com")
    response = api_client.post(
        reverse("auth-register"), register_payload(email="ANA@example.com"), format="json"
    )
    assert response.status_code == 400
    assert "email" in response.data


@pytest.mark.parametrize("password", ["corta", "12345678", "password"])
def test_register_rejects_weak_passwords(api_client, password):
    response = api_client.post(
        reverse("auth-register"), register_payload(password=password), format="json"
    )
    assert response.status_code == 400
    assert "password" in response.data or "non_field_errors" in response.data


def test_register_requires_names(api_client):
    payload = register_payload()
    del payload["first_name"]
    response = api_client.post(reverse("auth-register"), payload, format="json")
    assert response.status_code == 400
    assert "first_name" in response.data


# ---------- login ----------
def test_login_returns_access_and_sets_httponly_refresh_cookie(api_client, student):
    response = login(api_client, student)
    assert response.status_code == 200
    assert "access" in response.data
    assert "refresh" not in response.data
    assert response.data["user"]["email"] == student.email
    cookie = response.cookies[COOKIE]
    assert cookie["httponly"]
    assert cookie["path"] == settings.REFRESH_COOKIE_PATH


def test_access_token_carries_role_claim(api_client, teacher):
    response = login(api_client, teacher)
    assert AccessToken(response.data["access"])["role"] == "teacher"


def test_login_is_case_insensitive_on_email(api_client):
    UserFactory(email="ana@example.com")
    response = api_client.post(
        reverse("auth-login"),
        {"email": "ANA@Example.com", "password": DEFAULT_PASSWORD},
        format="json",
    )
    assert response.status_code == 200


def test_login_wrong_password(api_client, student):
    response = login(api_client, student, password="incorrecta")
    assert response.status_code == 401
    assert COOKIE not in response.cookies


def test_login_inactive_user(api_client):
    user = UserFactory(is_active=False)
    assert login(api_client, user).status_code == 401


# ---------- me ----------
def test_me_requires_authentication(api_client):
    assert api_client.get(reverse("auth-me")).status_code == 401


def test_me_with_bearer_token(api_client, student):
    access = login(api_client, student).data["access"]
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
    response = api_client.get(reverse("auth-me"))
    assert response.status_code == 200
    assert response.data["email"] == student.email


def test_me_patch_updates_names_but_not_role_or_email(auth_client, student):
    client = auth_client(student)
    response = client.patch(
        reverse("auth-me"),
        {"first_name": "Nuevo", "role": "admin", "email": "otro@example.com"},
        format="json",
    )
    assert response.status_code == 200
    student.refresh_from_db()
    assert student.first_name == "Nuevo"
    assert student.role == User.Role.STUDENT
    assert student.email != "otro@example.com"


# ---------- refresh ----------
def test_refresh_issues_new_access_and_rotates_cookie(api_client, student):
    login(api_client, student)
    old_refresh = api_client.cookies[COOKIE].value
    response = api_client.post(reverse("auth-refresh"))
    assert response.status_code == 200
    assert "access" in response.data
    assert api_client.cookies[COOKIE].value != old_refresh


def test_refresh_without_cookie_is_401(api_client):
    assert api_client.post(reverse("auth-refresh")).status_code == 401


def test_refresh_with_garbage_cookie_is_401(api_client):
    api_client.cookies[COOKIE] = "no-es-un-token"
    assert api_client.post(reverse("auth-refresh")).status_code == 401


def test_rotated_refresh_token_cannot_be_reused(api_client, student):
    login(api_client, student)
    old_refresh = api_client.cookies[COOKIE].value
    assert api_client.post(reverse("auth-refresh")).status_code == 200
    api_client.cookies[COOKIE] = old_refresh
    assert api_client.post(reverse("auth-refresh")).status_code == 401


# ---------- logout ----------
def test_logout_blacklists_refresh_and_clears_cookie(api_client, student):
    login(api_client, student)
    old_refresh = api_client.cookies[COOKIE].value
    response = api_client.post(reverse("auth-logout"))
    assert response.status_code == 204
    assert response.cookies[COOKIE].value == ""

    api_client.cookies[COOKIE] = old_refresh
    assert api_client.post(reverse("auth-refresh")).status_code == 401


def test_logout_without_session_is_ok(api_client):
    assert api_client.post(reverse("auth-logout")).status_code == 204


# ---------- health ----------
def test_health(api_client):
    response = api_client.get(reverse("health"))
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
