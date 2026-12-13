import pytest

from apps.accounts.models import User

pytestmark = pytest.mark.django_db


def test_create_user_normalizes_email_and_hashes_password():
    user = User.objects.create_user(email="Ana@EXAMPLE.com", password="ClaveSegura#2026")
    assert user.email == "ana@example.com"
    assert user.password != "ClaveSegura#2026"
    assert user.check_password("ClaveSegura#2026")


def test_default_role_is_student():
    user = User.objects.create_user(email="a@example.com", password="x")
    assert user.role == User.Role.STUDENT
    assert user.is_student and not user.is_teacher and not user.is_admin_role


def test_email_is_required():
    with pytest.raises(ValueError):
        User.objects.create_user(email="", password="x")


def test_create_superuser_is_admin_with_staff_flags():
    user = User.objects.create_superuser(email="root@example.com", password="x")
    assert user.role == User.Role.ADMIN
    assert user.is_staff and user.is_superuser


def test_lookup_by_email_is_case_insensitive():
    created = User.objects.create_user(email="a@example.com", password="x")
    assert User.objects.get_by_natural_key("A@Example.COM") == created


def test_str_is_email():
    assert str(User(email="a@example.com")) == "a@example.com"
