import csv
import io
from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.attempts.models import Attempt
from apps.courses.models import Enrollment
from tests.factories import TeacherFactory
from tests.factories_attempts import make_open_exam
from tests.helpers_reports import ALL, enroll, take

pytestmark = pytest.mark.django_db


def report_url(exam):
    return reverse("exam-report", kwargs={"pk": exam.pk})


def csv_url(exam):
    return reverse("exam-report-csv", kwargs={"pk": exam.pk})


def rows_by_email(data):
    return {row["student"]["email"]: row for row in data["students"]}


def parse_csv(response):
    return list(csv.reader(io.StringIO(response.content.decode("utf-8-sig"))))


@pytest.fixture
def exam():
    return make_open_exam()


@pytest.fixture
def teacher_client(client_for, exam):
    return client_for(exam.course.teacher)


# ---------- reporte ----------
def test_report_lists_every_enrolled_student_with_summary(teacher_client, exam):
    araya = enroll(exam, last_name="Araya", email="araya@example.com")
    bravo = enroll(exam, last_name="Bravo", email="bravo@example.com")
    enroll(exam, last_name="Castro", email="castro@example.com")  # no rinde
    take(exam, araya, correct=ALL)  # 6 de 6
    take(exam, bravo, correct=("multiple_choice", "true_false"))  # 4 de 6

    response = teacher_client.get(report_url(exam))
    assert response.status_code == 200
    data = response.data

    assert data["exam"]["id"] == exam.id
    assert data["exam"]["max_score"] == "6.00"
    assert [r["student"]["last_name"] for r in data["students"]] == ["Araya", "Bravo", "Castro"]

    rows = rows_by_email(data)
    assert rows["araya@example.com"]["status"] == "completed"
    assert rows["araya@example.com"]["best_score"] == "6.00"
    assert rows["araya@example.com"]["best_percentage"] == 100.0
    assert rows["bravo@example.com"]["best_score"] == "4.00"
    assert rows["bravo@example.com"]["best_percentage"] == 66.7
    assert rows["castro@example.com"]["status"] == "not_started"
    assert rows["castro@example.com"]["best_score"] is None
    assert rows["castro@example.com"]["attempts_used"] == 0

    summary = data["summary"]
    assert summary["students"] == 3
    assert summary["enrolled"] == 3
    assert summary["completed"] == 2
    assert summary["not_started"] == 1
    assert summary["average_score"] == "5.00"
    assert summary["average_percentage"] == pytest.approx(83.3)
    assert summary["median_percentage"] == pytest.approx(83.3)
    assert summary["highest_percentage"] == 100.0
    assert summary["lowest_percentage"] == 66.7


def test_best_attempt_is_the_one_that_counts(client_for):
    exam = make_open_exam(max_attempts=3)
    student = enroll(exam)
    take(exam, student, correct=("multiple_choice",))  # 2
    best = take(exam, student, correct=ALL)  # 6
    take(exam, student, correct=("true_false",))  # 2
    row = client_for(exam.course.teacher).get(report_url(exam)).data["students"][0]
    assert row["attempts_used"] == 3
    assert row["best_score"] == "6.00"
    assert row["best_attempt"] == best.pk


def test_tie_between_attempts_keeps_the_first(client_for):
    exam = make_open_exam(max_attempts=2)
    student = enroll(exam)
    first = take(exam, student, correct=("multiple_choice", "true_false"))
    take(exam, student, correct=("true_false", "short_answer"))
    row = client_for(exam.course.teacher).get(report_url(exam)).data["students"][0]
    assert row["best_score"] == "4.00"
    assert row["best_attempt"] == first.pk


def test_student_with_attempt_in_progress(teacher_client, exam):
    student = enroll(exam)
    take(exam, student, submit=False)
    data = teacher_client.get(report_url(exam)).data
    row = data["students"][0]
    assert row["status"] == "in_progress"
    assert row["best_score"] is None
    assert data["summary"]["in_progress"] == 1
    assert data["summary"]["average_score"] is None


def test_overdue_attempts_are_closed_and_graded_by_the_report(teacher_client, exam):
    student = enroll(exam)
    attempt = take(exam, student, correct=("multiple_choice",), submit=False)
    Attempt.objects.filter(pk=attempt.pk).update(deadline=timezone.now() - timedelta(hours=1))

    row = teacher_client.get(report_url(exam)).data["students"][0]
    assert row["status"] == "completed"
    assert row["best_score"] == "2.00"
    assert Attempt.objects.get(pk=attempt.pk).status == Attempt.Status.EXPIRED


def test_student_who_left_the_course_keeps_their_result(teacher_client, exam):
    student = enroll(exam, email="salio@example.com")
    take(exam, student, correct=ALL)
    Enrollment.objects.filter(course=exam.course, student=student).delete()

    data = teacher_client.get(report_url(exam)).data
    row = rows_by_email(data)["salio@example.com"]
    assert row["student"]["enrolled"] is False
    assert row["best_score"] == "6.00"
    assert data["summary"]["enrolled"] == 0
    assert data["summary"]["completed"] == 1


def test_report_of_exam_without_students(teacher_client, exam):
    data = teacher_client.get(report_url(exam)).data
    assert data["students"] == []
    assert data["summary"]["average_percentage"] is None
    assert data["summary"]["median_percentage"] is None


# ---------- estadísticas por pregunta ----------
def test_question_stats(teacher_client, exam):
    first = enroll(exam)
    second = enroll(exam)
    take(exam, first, correct=ALL)
    take(exam, second, correct=("multiple_choice",))
    questions = {q["type"]: q for q in teacher_client.get(report_url(exam)).data["questions"]}

    assert questions["multiple_choice"]["attempts"] == 2
    assert questions["multiple_choice"]["correct"] == 2
    assert questions["multiple_choice"]["correct_rate"] == 100.0
    assert questions["true_false"]["correct_rate"] == 50.0
    assert questions["short_answer"]["correct_rate"] == 50.0
    assert [q["position"] for q in teacher_client.get(report_url(exam)).data["questions"]] == [
        1,
        2,
        3,
    ]


def test_question_stats_ignore_attempts_in_progress(teacher_client, exam):
    take(exam, enroll(exam), correct=ALL, submit=False)
    questions = teacher_client.get(report_url(exam)).data["questions"]
    assert all(q["attempts"] == 0 for q in questions)
    assert all(q["correct_rate"] is None for q in questions)


def test_question_stats_count_every_finished_attempt(client_for):
    exam = make_open_exam(max_attempts=2)
    student = enroll(exam)
    take(exam, student, correct=("multiple_choice",))
    take(exam, student, correct=ALL)
    questions = client_for(exam.course.teacher).get(report_url(exam)).data["questions"]
    by_type = {q["type"]: q for q in questions}
    assert by_type["true_false"]["attempts"] == 2
    assert by_type["true_false"]["correct_rate"] == 50.0


# ---------- permisos y rendimiento ----------
def test_other_teacher_gets_404(client_for, exam):
    assert client_for(TeacherFactory()).get(report_url(exam)).status_code == 404
    assert client_for(TeacherFactory()).get(csv_url(exam)).status_code == 404


def test_student_and_anonymous_are_rejected(client_for, api_client, student, exam):
    assert client_for(student).get(report_url(exam)).status_code == 403
    assert client_for(student).get(csv_url(exam)).status_code == 403
    assert api_client.get(report_url(exam)).status_code == 401


def test_admin_can_read_reports(client_for, admin_user, exam):
    assert client_for(admin_user).get(report_url(exam)).status_code == 200


def test_report_has_no_n_plus_one(teacher_client, exam, django_assert_max_num_queries):
    for _ in range(6):
        take(exam, enroll(exam), correct=("multiple_choice",))
    with django_assert_max_num_queries(14):
        response = teacher_client.get(report_url(exam))
    assert len(response.data["students"]) == 6


# ---------- CSV ----------
def test_csv_export(teacher_client, exam):
    student = enroll(exam, last_name="Araya", first_name="Ana", email="ana@example.com")
    enroll(exam, last_name="Bravo", first_name="Beto", email="beto@example.com")
    take(exam, student, correct=("multiple_choice", "true_false"))

    response = teacher_client.get(csv_url(exam))
    assert response.status_code == 200
    assert response["Content-Type"].startswith("text/csv")
    assert response["Content-Disposition"] == f'attachment; filename="evaluacion-{exam.pk}.csv"'
    assert response.content.startswith(b"\xef\xbb\xbf")  # BOM para Excel

    rows = parse_csv(response)
    assert rows[0] == [
        "Apellido",
        "Nombre",
        "Email",
        "Estado",
        "Intentos",
        "Mejor puntaje",
        "Puntaje máximo",
        "Porcentaje",
    ]
    assert rows[1] == ["Araya", "Ana", "ana@example.com", "Completado", "1", "4.00", "6.00", "66.7"]
    assert rows[2] == ["Bravo", "Beto", "beto@example.com", "Sin iniciar", "0", "", "6.00", ""]


def test_csv_semicolon_delimiter(teacher_client, exam):
    enroll(exam)
    response = teacher_client.get(csv_url(exam), {"delimiter": "semicolon"})
    header = response.content.decode("utf-8-sig").splitlines()[0]
    assert header.startswith("Apellido;Nombre;Email;")


def test_csv_rejects_unknown_delimiter(teacher_client, exam):
    assert teacher_client.get(csv_url(exam), {"delimiter": "tab"}).status_code == 400


def test_csv_neutralizes_formula_injection(teacher_client, exam):
    enroll(exam, first_name='=HYPERLINK("http://malo.example")', last_name="@suma")
    rows = parse_csv(teacher_client.get(csv_url(exam)))
    assert rows[1][0] == "'@suma"
    assert rows[1][1].startswith("'=")
