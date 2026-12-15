import csv
import io
from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from tests.factories import CourseFactory, EnrollmentFactory, TeacherFactory
from tests.factories_attempts import make_open_exam
from tests.helpers_reports import ALL, enroll, take

pytestmark = pytest.mark.django_db


def grades_url(course):
    return reverse("course-grades", kwargs={"pk": course.pk})


def csv_url(course):
    return reverse("course-grades-csv", kwargs={"pk": course.pk})


@pytest.fixture
def course():
    return CourseFactory()


@pytest.fixture
def teacher_client(client_for, course):
    return client_for(course.teacher)


def make_exam(course, title, days_ago, **kwargs):
    """Evaluación abierta cuya fecha de apertura define el orden de las columnas."""
    now = timezone.now()
    return make_open_exam(
        course=course,
        title=title,
        opens_at=now - timedelta(days=days_ago),
        closes_at=now + timedelta(days=1),
        **kwargs,
    )


def test_gradebook_columns_and_rows(teacher_client, course):
    first = make_exam(course, "Parcial 1", days_ago=10)
    second = make_exam(course, "Parcial 2", days_ago=5)
    make_exam(course, "Borrador", days_ago=1, is_published=False)  # no aparece

    araya = enroll(first, last_name="Araya", email="araya@example.com")
    bravo = enroll(first, last_name="Bravo", email="bravo@example.com")
    take(first, araya, correct=ALL)  # 100 %
    take(second, araya, correct=("multiple_choice", "true_false"))  # 66.7 %
    take(first, bravo, correct=("multiple_choice",))  # 33.3 %, no rinde el parcial 2

    data = teacher_client.get(grades_url(course)).data
    assert data["course"] == {"id": course.id, "name": course.name}
    assert [e["title"] for e in data["exams"]] == ["Parcial 1", "Parcial 2"]

    araya_row, bravo_row = data["students"]
    assert araya_row["student"]["email"] == "araya@example.com"
    assert [r["best_percentage"] for r in araya_row["results"]] == [100.0, 66.7]
    assert araya_row["exams_completed"] == 2
    assert araya_row["average_percentage"] == pytest.approx(83.3)

    assert [r["status"] for r in bravo_row["results"]] == ["completed", "not_started"]
    assert bravo_row["exams_completed"] == 1
    # Lo no rendido no cuenta como 0: el promedio solo usa evaluaciones rendidas.
    assert bravo_row["average_percentage"] == pytest.approx(33.3)

    averages = {a["exam"]: a["average_percentage"] for a in data["exam_averages"]}
    assert averages[first.id] == pytest.approx(66.7)
    assert averages[second.id] == pytest.approx(66.7)


def test_gradebook_uses_best_attempt_per_exam(client_for):
    course = CourseFactory()
    exam = make_exam(course, "Parcial", days_ago=3, max_attempts=2)
    student = enroll(exam)
    take(exam, student, correct=("multiple_choice",))
    take(exam, student, correct=ALL)
    row = client_for(course.teacher).get(grades_url(course)).data["students"][0]
    assert row["results"][0]["best_percentage"] == 100.0
    assert row["results"][0]["attempts_used"] == 2


def test_student_without_results_has_no_average(teacher_client, course):
    exam = make_exam(course, "Parcial", days_ago=3)
    enroll(exam)
    row = teacher_client.get(grades_url(course)).data["students"][0]
    assert row["exams_completed"] == 0
    assert row["average_percentage"] is None
    assert row["results"][0]["status"] == "not_started"


def test_course_without_published_exams(teacher_client, course):
    EnrollmentFactory(course=course)  # un estudiante inscrito, sin evaluaciones
    data = teacher_client.get(grades_url(course)).data
    assert data["exams"] == []
    assert data["students"][0]["results"] == []
    assert data["students"][0]["average_percentage"] is None


def test_gradebook_permissions(client_for, api_client, student, admin_user, course):
    assert client_for(TeacherFactory()).get(grades_url(course)).status_code == 404
    assert client_for(student).get(grades_url(course)).status_code == 403
    assert api_client.get(grades_url(course)).status_code == 401
    assert client_for(admin_user).get(grades_url(course)).status_code == 200
    assert client_for(TeacherFactory()).get(csv_url(course)).status_code == 404


def test_gradebook_has_no_n_plus_one(teacher_client, course, django_assert_max_num_queries):
    exams = [make_exam(course, f"Parcial {n}", days_ago=10 - n) for n in range(3)]
    for _ in range(5):
        student = enroll(exams[0])
        for exam in exams:
            take(exam, student, correct=("multiple_choice",))
    with django_assert_max_num_queries(12):
        response = teacher_client.get(grades_url(course))
    assert len(response.data["students"]) == 5
    assert len(response.data["exams"]) == 3


def test_gradebook_csv(teacher_client, course):
    first = make_exam(course, "Parcial 1", days_ago=10)
    second = make_exam(course, "=Parcial 2", days_ago=5)  # nombre malicioso
    araya = enroll(first, last_name="Araya", first_name="Ana", email="ana@example.com")
    take(first, araya, correct=ALL)
    take(second, araya, correct=("multiple_choice", "true_false"))

    response = teacher_client.get(csv_url(course))
    assert response.status_code == 200
    assert response["Content-Disposition"] == (
        f'attachment; filename="curso-{course.pk}-calificaciones.csv"'
    )
    rows = list(csv.reader(io.StringIO(response.content.decode("utf-8-sig"))))
    assert rows[0] == [
        "Apellido",
        "Nombre",
        "Email",
        "Parcial 1 (%)",
        "'=Parcial 2 (%)",
        "Promedio (%)",
    ]
    assert rows[1] == ["Araya", "Ana", "ana@example.com", "100.0", "66.7", "83.3"]
