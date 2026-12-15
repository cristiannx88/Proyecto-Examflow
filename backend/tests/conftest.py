import pytest
from rest_framework.test import APIClient

from tests.factories import AdminFactory, TeacherFactory, UserFactory


@pytest.fixture(autouse=True)
def fast_password_hasher(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def student(db):
    return UserFactory()


@pytest.fixture
def teacher(db):
    return TeacherFactory()


@pytest.fixture
def admin_user(db):
    return AdminFactory()


@pytest.fixture
def auth_client(api_client):
    """Devuelve una función que autentica el cliente como el usuario dado."""

    def _auth(user):
        api_client.force_authenticate(user=user)
        return api_client

    return _auth


@pytest.fixture
def client_for():
    """Cliente independiente por usuario, para tests donde participan varios usuarios."""

    def _make(user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    return _make
