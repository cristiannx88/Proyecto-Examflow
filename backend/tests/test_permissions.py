import pytest
from django.contrib.auth.models import AnonymousUser
from rest_framework.test import APIRequestFactory

from apps.accounts.permissions import IsAdminRole, IsStudent, IsTeacher, IsTeacherOrAdmin

pytestmark = pytest.mark.django_db

MATRIX = [
    (IsAdminRole, {"admin": True, "teacher": False, "student": False}),
    (IsTeacher, {"admin": False, "teacher": True, "student": False}),
    (IsStudent, {"admin": False, "teacher": False, "student": True}),
    (IsTeacherOrAdmin, {"admin": True, "teacher": True, "student": False}),
]


def _request(user):
    request = APIRequestFactory().get("/")
    request.user = user
    return request


@pytest.mark.parametrize(("permission_class", "expected"), MATRIX)
def test_role_matrix(permission_class, expected, admin_user, teacher, student):
    users = {"admin": admin_user, "teacher": teacher, "student": student}
    for name, user in users.items():
        allowed = permission_class().has_permission(_request(user), None)
        assert allowed is expected[name], f"{permission_class.__name__} / {name}"


@pytest.mark.parametrize(("permission_class", "_"), MATRIX)
def test_anonymous_is_always_denied(permission_class, _):
    assert permission_class().has_permission(_request(AnonymousUser()), None) is False
