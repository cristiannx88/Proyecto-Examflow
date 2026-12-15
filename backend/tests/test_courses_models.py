import pytest
from django.db import IntegrityError, transaction

from apps.courses.models import INVITE_CODE_ALPHABET, INVITE_CODE_LENGTH, Enrollment
from tests.factories import CourseFactory, EnrollmentFactory, UserFactory

pytestmark = pytest.mark.django_db


def test_invite_code_is_generated_on_create():
    course = CourseFactory()
    assert len(course.invite_code) == INVITE_CODE_LENGTH
    assert set(course.invite_code) <= set(INVITE_CODE_ALPHABET)


def test_invite_codes_are_unique():
    codes = {CourseFactory().invite_code for _ in range(25)}
    assert len(codes) == 25


def test_invite_code_is_not_overwritten_on_save():
    course = CourseFactory()
    original = course.invite_code
    course.name = "Otro nombre"
    course.save()
    course.refresh_from_db()
    assert course.invite_code == original


def test_regenerate_invite_code_changes_it():
    course = CourseFactory()
    original = course.invite_code
    course.regenerate_invite_code()
    course.refresh_from_db()
    assert course.invite_code != original


def test_student_cannot_be_enrolled_twice_in_same_course():
    course = CourseFactory()
    student = UserFactory()
    EnrollmentFactory(course=course, student=student)
    with pytest.raises(IntegrityError), transaction.atomic():
        Enrollment.objects.create(course=course, student=student)


def test_same_student_can_join_different_courses():
    student = UserFactory()
    EnrollmentFactory(student=student)
    EnrollmentFactory(student=student)
    assert student.enrollments.count() == 2
