import pytest
from django.urls import reverse

from apps.courses.models import Course, Enrollment
from tests.factories import CourseFactory, EnrollmentFactory, TeacherFactory, UserFactory

pytestmark = pytest.mark.django_db


def list_url():
    return reverse("course-list")


def detail_url(course):
    return reverse("course-detail", kwargs={"pk": course.pk})


# ---------- crear ----------
def test_teacher_creates_course(client_for, teacher):
    response = client_for(teacher).post(
        list_url(), {"name": "Algoritmos", "description": "Intro"}, format="json"
    )
    assert response.status_code == 201
    course = Course.objects.get()
    assert course.teacher == teacher
    assert response.data["invite_code"] == course.invite_code
    assert response.data["teacher"]["id"] == teacher.id


def test_create_ignores_teacher_and_invite_code_sent_by_client(client_for, teacher):
    other = TeacherFactory()
    payload = {"name": "Redes", "teacher": other.id, "invite_code": "HACKED12"}
    response = client_for(teacher).post(list_url(), payload, format="json")
    assert response.status_code == 201
    course = Course.objects.get()
    assert course.teacher == teacher
    assert course.invite_code != "HACKED12"


def test_create_requires_name(client_for, teacher):
    response = client_for(teacher).post(list_url(), {"name": "   "}, format="json")
    assert response.status_code == 400
    assert "name" in response.data


def test_student_cannot_create_course(client_for, student):
    response = client_for(student).post(list_url(), {"name": "X"}, format="json")
    assert response.status_code == 403


def test_admin_cannot_create_course_via_api(client_for, admin_user):
    response = client_for(admin_user).post(list_url(), {"name": "X"}, format="json")
    assert response.status_code == 403


def test_anonymous_gets_401(api_client):
    assert api_client.get(list_url()).status_code == 401
    assert api_client.post(list_url(), {"name": "X"}, format="json").status_code == 401


# ---------- listar ----------
def test_teacher_lists_only_own_courses(client_for, teacher):
    mine = CourseFactory(teacher=teacher)
    CourseFactory()  # de otro profesor
    response = client_for(teacher).get(list_url())
    assert response.status_code == 200
    assert [c["id"] for c in response.data["results"]] == [mine.id]


def test_student_lists_only_enrolled_courses_without_invite_code(client_for, student):
    mine = CourseFactory()
    CourseFactory()
    EnrollmentFactory(course=mine, student=student)
    response = client_for(student).get(list_url())
    results = response.data["results"]
    assert [c["id"] for c in results] == [mine.id]
    assert "invite_code" not in results[0]
    assert "students_count" not in results[0]


def test_admin_lists_all_courses(client_for, admin_user):
    CourseFactory()
    CourseFactory()
    response = client_for(admin_user).get(list_url())
    assert response.data["count"] == 2


def test_list_reports_students_count(client_for, teacher):
    course = CourseFactory(teacher=teacher)
    for _ in range(3):
        EnrollmentFactory(course=course)
    response = client_for(teacher).get(list_url())
    assert response.data["results"][0]["students_count"] == 3


def test_list_has_no_n_plus_one(client_for, teacher, django_assert_max_num_queries):
    for _ in range(5):
        CourseFactory(teacher=teacher)
    with django_assert_max_num_queries(6):
        response = client_for(teacher).get(list_url())
    assert response.status_code == 200


# ---------- detalle ----------
def test_owner_sees_invite_code(client_for, teacher):
    course = CourseFactory(teacher=teacher)
    response = client_for(teacher).get(detail_url(course))
    assert response.status_code == 200
    assert response.data["invite_code"] == course.invite_code


def test_other_teacher_gets_404(client_for):
    course = CourseFactory()
    assert client_for(TeacherFactory()).get(detail_url(course)).status_code == 404


def test_not_enrolled_student_gets_404(client_for, student):
    course = CourseFactory()
    assert client_for(student).get(detail_url(course)).status_code == 404


def test_enrolled_student_sees_course_without_code(client_for, student):
    course = CourseFactory()
    EnrollmentFactory(course=course, student=student)
    response = client_for(student).get(detail_url(course))
    assert response.status_code == 200
    assert "invite_code" not in response.data


# ---------- editar / archivar ----------
def test_owner_updates_course(client_for, teacher):
    course = CourseFactory(teacher=teacher)
    response = client_for(teacher).patch(detail_url(course), {"name": "Nuevo"}, format="json")
    assert response.status_code == 200
    course.refresh_from_db()
    assert course.name == "Nuevo"


def test_owner_archives_course(client_for, teacher):
    course = CourseFactory(teacher=teacher)
    response = client_for(teacher).patch(detail_url(course), {"is_archived": True}, format="json")
    assert response.status_code == 200
    course.refresh_from_db()
    assert course.is_archived


def test_other_teacher_cannot_update(client_for):
    course = CourseFactory(name="Original")
    response = client_for(TeacherFactory()).patch(
        detail_url(course), {"name": "Hackeado"}, format="json"
    )
    assert response.status_code == 404
    course.refresh_from_db()
    assert course.name == "Original"


def test_enrolled_student_cannot_update(client_for, student):
    course = CourseFactory()
    EnrollmentFactory(course=course, student=student)
    response = client_for(student).patch(detail_url(course), {"name": "X"}, format="json")
    assert response.status_code == 403


def test_courses_cannot_be_deleted(client_for, teacher):
    course = CourseFactory(teacher=teacher)
    assert client_for(teacher).delete(detail_url(course)).status_code == 405
    assert Course.objects.filter(pk=course.pk).exists()


# ---------- regenerar código ----------
def test_owner_regenerates_code(client_for, teacher):
    course = CourseFactory(teacher=teacher)
    original = course.invite_code
    url = reverse("course-regenerate-code", kwargs={"pk": course.pk})
    response = client_for(teacher).post(url)
    assert response.status_code == 200
    course.refresh_from_db()
    assert course.invite_code != original
    assert response.data["invite_code"] == course.invite_code


def test_other_teacher_cannot_regenerate_code(client_for):
    course = CourseFactory()
    original = course.invite_code
    url = reverse("course-regenerate-code", kwargs={"pk": course.pk})
    assert client_for(TeacherFactory()).post(url).status_code == 404
    course.refresh_from_db()
    assert course.invite_code == original


def test_student_cannot_regenerate_code(client_for, student):
    course = CourseFactory()
    EnrollmentFactory(course=course, student=student)
    url = reverse("course-regenerate-code", kwargs={"pk": course.pk})
    assert client_for(student).post(url).status_code == 403


# ---------- listado de estudiantes ----------
def test_owner_sees_roster(client_for, teacher):
    course = CourseFactory(teacher=teacher)
    s1 = UserFactory(last_name="Zamora")
    s2 = UserFactory(last_name="Araya")
    EnrollmentFactory(course=course, student=s1)
    EnrollmentFactory(course=course, student=s2)
    url = reverse("course-students", kwargs={"pk": course.pk})
    response = client_for(teacher).get(url)
    assert response.status_code == 200
    assert [e["student"]["id"] for e in response.data] == [s2.id, s1.id]  # por apellido
    assert "password" not in response.data[0]["student"]


def test_other_teacher_cannot_see_roster(client_for):
    course = CourseFactory()
    url = reverse("course-students", kwargs={"pk": course.pk})
    assert client_for(TeacherFactory()).get(url).status_code == 404


def test_student_cannot_see_roster(client_for, student):
    course = CourseFactory()
    EnrollmentFactory(course=course, student=student)
    url = reverse("course-students", kwargs={"pk": course.pk})
    assert client_for(student).get(url).status_code == 403


def test_admin_can_see_roster(client_for, admin_user):
    course = CourseFactory()
    EnrollmentFactory(course=course)
    url = reverse("course-students", kwargs={"pk": course.pk})
    response = client_for(admin_user).get(url)
    assert response.status_code == 200
    assert len(response.data) == 1


# ---------- quitar estudiante ----------
def test_owner_removes_student(client_for, teacher):
    course = CourseFactory(teacher=teacher)
    enrollment = EnrollmentFactory(course=course)
    url = reverse(
        "course-remove-student", kwargs={"pk": course.pk, "student_id": enrollment.student_id}
    )
    assert client_for(teacher).delete(url).status_code == 204
    assert not Enrollment.objects.filter(pk=enrollment.pk).exists()


def test_remove_student_not_in_course_is_404(client_for, teacher):
    course = CourseFactory(teacher=teacher)
    stranger = UserFactory()
    url = reverse("course-remove-student", kwargs={"pk": course.pk, "student_id": stranger.pk})
    assert client_for(teacher).delete(url).status_code == 404


def test_other_teacher_cannot_remove_student(client_for):
    enrollment = EnrollmentFactory()
    url = reverse(
        "course-remove-student",
        kwargs={"pk": enrollment.course_id, "student_id": enrollment.student_id},
    )
    assert client_for(TeacherFactory()).delete(url).status_code == 404
    assert Enrollment.objects.filter(pk=enrollment.pk).exists()
