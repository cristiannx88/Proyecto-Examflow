import pytest
from django.urls import reverse

from apps.courses.models import Enrollment
from tests.factories import CourseFactory, EnrollmentFactory

pytestmark = pytest.mark.django_db


def join(client, code):
    return client.post(reverse("enrollment-join"), {"code": code}, format="json")


def test_student_joins_with_valid_code(client_for, student):
    course = CourseFactory()
    response = join(client_for(student), course.invite_code)
    assert response.status_code == 201
    assert response.data["id"] == course.id
    assert "invite_code" not in response.data
    assert Enrollment.objects.filter(course=course, student=student).exists()


def test_code_is_case_and_whitespace_insensitive(client_for, student):
    course = CourseFactory()
    response = join(client_for(student), f"  {course.invite_code.lower()} ")
    assert response.status_code == 201


def test_invalid_code(client_for, student):
    response = join(client_for(student), "NOEXISTE")
    assert response.status_code == 400
    assert "code" in response.data
    assert Enrollment.objects.count() == 0


def test_missing_code(client_for, student):
    response = client_for(student).post(reverse("enrollment-join"), {}, format="json")
    assert response.status_code == 400
    assert "code" in response.data


def test_cannot_join_twice(client_for, student):
    course = CourseFactory()
    EnrollmentFactory(course=course, student=student)
    response = join(client_for(student), course.invite_code)
    assert response.status_code == 400
    assert Enrollment.objects.filter(course=course, student=student).count() == 1


def test_cannot_join_archived_course(client_for, student):
    course = CourseFactory(is_archived=True)
    response = join(client_for(student), course.invite_code)
    assert response.status_code == 400
    assert Enrollment.objects.count() == 0


def test_old_code_stops_working_after_regeneration(client_for, student):
    course = CourseFactory()
    old_code = course.invite_code
    course.regenerate_invite_code()
    assert join(client_for(student), old_code).status_code == 400
    assert join(client_for(student), course.invite_code).status_code == 201


def test_teacher_cannot_join(client_for, teacher):
    course = CourseFactory()
    assert join(client_for(teacher), course.invite_code).status_code == 403


def test_anonymous_cannot_join(api_client):
    course = CourseFactory()
    assert join(api_client, course.invite_code).status_code == 401
