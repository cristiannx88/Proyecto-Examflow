from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.exams.models import Exam
from tests.factories import (
    CourseFactory,
    EnrollmentFactory,
    ExamFactory,
    ExamQuestionFactory,
    QuestionFactory,
    TeacherFactory,
)

pytestmark = pytest.mark.django_db


def list_url():
    return reverse("exam-list")


def detail_url(exam):
    return reverse("exam-detail", kwargs={"pk": exam.pk})


def publish_url(exam):
    return reverse("exam-publish", kwargs={"pk": exam.pk})


def unpublish_url(exam):
    return reverse("exam-unpublish", kwargs={"pk": exam.pk})


def exam_payload(course, **overrides):
    now = timezone.now()
    payload = {
        "course": course.id,
        "title": "Parcial 1",
        "opens_at": (now + timedelta(hours=1)).isoformat(),
        "closes_at": (now + timedelta(days=1)).isoformat(),
        "duration_minutes": 45,
        "max_attempts": 2,
    }
    payload.update(overrides)
    return payload


@pytest.fixture
def my_course(teacher):
    return CourseFactory(teacher=teacher)


@pytest.fixture
def ready_exam(my_course):
    """Borrador con una pregunta: listo para publicar."""
    exam = ExamFactory(course=my_course)
    ExamQuestionFactory(exam=exam)
    return exam


# ---------- crear ----------
def test_create_exam_with_questions(client_for, teacher, my_course):
    q1, q2 = QuestionFactory(course=my_course), QuestionFactory(course=my_course)
    payload = exam_payload(
        my_course,
        questions=[{"question": q2.id, "points": "3"}, {"question": q1.id}],
    )
    response = client_for(teacher).post(list_url(), payload, format="json")
    assert response.status_code == 201
    assert response.data["is_published"] is False
    assert response.data["status"] == "draft"
    assert response.data["questions_count"] == 2
    assert response.data["total_points"] == "4.00"  # 3 + 1 (por defecto)
    items = response.data["questions"]
    assert [i["question"]["id"] for i in items] == [q2.id, q1.id]
    assert [i["position"] for i in items] == [1, 2]
    assert "choices" not in items[0]["question"]  # nunca se exponen las respuestas


def test_create_exam_without_questions_is_allowed(client_for, teacher, my_course):
    response = client_for(teacher).post(list_url(), exam_payload(my_course), format="json")
    assert response.status_code == 201
    assert response.data["questions"] == []


def test_closing_must_be_after_opening(client_for, teacher, my_course):
    now = timezone.now()
    payload = exam_payload(
        my_course,
        opens_at=(now + timedelta(days=2)).isoformat(),
        closes_at=(now + timedelta(days=1)).isoformat(),
    )
    response = client_for(teacher).post(list_url(), payload, format="json")
    assert response.status_code == 400
    assert "closes_at" in response.data


@pytest.mark.parametrize(
    "overrides", [{"duration_minutes": 0}, {"duration_minutes": 601}, {"max_attempts": 0}]
)
def test_numeric_limits(client_for, teacher, my_course, overrides):
    response = client_for(teacher).post(
        list_url(), exam_payload(my_course, **overrides), format="json"
    )
    assert response.status_code == 400


def test_cannot_create_in_another_teachers_course(client_for, teacher):
    response = client_for(teacher).post(list_url(), exam_payload(CourseFactory()), format="json")
    assert response.status_code == 400
    assert "course" in response.data


def test_cannot_create_in_archived_course(client_for, teacher):
    course = CourseFactory(teacher=teacher, is_archived=True)
    response = client_for(teacher).post(list_url(), exam_payload(course), format="json")
    assert response.status_code == 400


def test_questions_must_belong_to_exam_course(client_for, teacher, my_course):
    other_course = CourseFactory(teacher=teacher)
    foreign = QuestionFactory(course=other_course)
    payload = exam_payload(my_course, questions=[{"question": foreign.id}])
    response = client_for(teacher).post(list_url(), payload, format="json")
    assert response.status_code == 400
    assert "questions" in response.data


def test_cannot_use_another_teachers_question(client_for, teacher, my_course):
    stranger = QuestionFactory()
    payload = exam_payload(my_course, questions=[{"question": stranger.id}])
    assert client_for(teacher).post(list_url(), payload, format="json").status_code == 400


def test_questions_cannot_repeat(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course)
    payload = exam_payload(my_course, questions=[{"question": question.id}] * 2)
    response = client_for(teacher).post(list_url(), payload, format="json")
    assert response.status_code == 400
    assert "questions" in response.data


def test_archived_question_cannot_be_added(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course, is_archived=True)
    payload = exam_payload(my_course, questions=[{"question": question.id}])
    assert client_for(teacher).post(list_url(), payload, format="json").status_code == 400


def test_points_must_be_positive(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course)
    payload = exam_payload(my_course, questions=[{"question": question.id, "points": 0}])
    assert client_for(teacher).post(list_url(), payload, format="json").status_code == 400


def test_student_and_admin_cannot_create(client_for, student, admin_user, my_course):
    payload = exam_payload(my_course)
    assert client_for(student).post(list_url(), payload, format="json").status_code == 403
    assert client_for(admin_user).post(list_url(), payload, format="json").status_code == 403


# ---------- listar / ver ----------
def test_teacher_lists_only_own_exams(client_for, teacher, my_course):
    mine = ExamFactory(course=my_course)
    ExamFactory()
    response = client_for(teacher).get(list_url())
    assert [e["id"] for e in response.data["results"]] == [mine.id]


def test_teacher_filters_by_course(client_for, teacher, my_course):
    second = CourseFactory(teacher=teacher)
    ExamFactory(course=my_course)
    in_second = ExamFactory(course=second)
    response = client_for(teacher).get(list_url(), {"course": second.id})
    assert [e["id"] for e in response.data["results"]] == [in_second.id]


def test_student_sees_only_published_exams_of_enrolled_courses(client_for, student, my_course):
    EnrollmentFactory(course=my_course, student=student)
    visible = ExamFactory(course=my_course, is_published=True)
    ExamFactory(course=my_course)  # borrador
    ExamFactory(is_published=True)  # curso donde no está inscrito
    response = client_for(student).get(list_url())
    assert [e["id"] for e in response.data["results"]] == [visible.id]


def test_student_detail_hides_questions_and_publication_flag(client_for, student, my_course):
    EnrollmentFactory(course=my_course, student=student)
    exam = ExamFactory(course=my_course, is_published=True)
    ExamQuestionFactory(exam=exam, points=2)
    response = client_for(student).get(detail_url(exam))
    assert response.status_code == 200
    assert "questions" not in response.data
    assert "is_published" not in response.data
    assert response.data["questions_count"] == 1
    assert response.data["total_points"] == "2.00"


def test_student_cannot_see_draft_or_foreign_exam(client_for, student, my_course):
    EnrollmentFactory(course=my_course, student=student)
    draft = ExamFactory(course=my_course)
    foreign = ExamFactory(is_published=True)
    assert client_for(student).get(detail_url(draft)).status_code == 404
    assert client_for(student).get(detail_url(foreign)).status_code == 404


def test_other_teacher_gets_404(client_for, ready_exam):
    assert client_for(TeacherFactory()).get(detail_url(ready_exam)).status_code == 404


def test_admin_can_read_all_exams(client_for, admin_user):
    ExamFactory()
    ExamFactory()
    assert client_for(admin_user).get(list_url()).data["count"] == 2


def test_status_is_reported_for_students(client_for, student, my_course):
    EnrollmentFactory(course=my_course, student=student)
    now = timezone.now()
    ExamFactory(
        course=my_course,
        is_published=True,
        opens_at=now - timedelta(hours=1),
        closes_at=now + timedelta(hours=1),
    )
    response = client_for(student).get(list_url())
    assert response.data["results"][0]["status"] == "open"


def test_list_has_no_n_plus_one(client_for, teacher, my_course, django_assert_max_num_queries):
    for _ in range(5):
        ExamQuestionFactory(exam=ExamFactory(course=my_course))
    with django_assert_max_num_queries(7):
        response = client_for(teacher).get(list_url())
    assert response.status_code == 200
    assert response.data["count"] == 5


# ---------- editar (borrador) ----------
def test_update_draft_replaces_questions_and_response_is_fresh(client_for, teacher, my_course):
    exam = ExamFactory(course=my_course)
    old = QuestionFactory(course=my_course)
    new = QuestionFactory(course=my_course)
    ExamQuestionFactory(exam=exam, question=old)
    response = client_for(teacher).patch(
        detail_url(exam),
        {"duration_minutes": 90, "questions": [{"question": new.id, "points": "5"}]},
        format="json",
    )
    assert response.status_code == 200
    assert response.data["duration_minutes"] == 90
    assert [i["question"]["id"] for i in response.data["questions"]] == [new.id]
    assert response.data["total_points"] == "5.00"


def test_update_without_questions_keeps_them(client_for, teacher, ready_exam):
    response = client_for(teacher).patch(detail_url(ready_exam), {"title": "Nuevo"}, format="json")
    assert response.status_code == 200
    assert response.data["questions_count"] == 1


def test_course_of_exam_is_immutable(client_for, teacher, ready_exam):
    second = CourseFactory(teacher=teacher)
    response = client_for(teacher).patch(
        detail_url(ready_exam), {"course": second.id}, format="json"
    )
    assert response.status_code == 400
    assert "course" in response.data


def test_other_teacher_cannot_update(client_for, ready_exam):
    response = client_for(TeacherFactory()).patch(
        detail_url(ready_exam), {"title": "X"}, format="json"
    )
    assert response.status_code == 404


def test_student_cannot_update(client_for, student, my_course):
    EnrollmentFactory(course=my_course, student=student)
    exam = ExamFactory(course=my_course, is_published=True)
    response = client_for(student).patch(detail_url(exam), {"title": "X"}, format="json")
    assert response.status_code == 403


# ---------- publicar ----------
def test_publish_exam(client_for, teacher, ready_exam):
    response = client_for(teacher).post(publish_url(ready_exam))
    assert response.status_code == 200
    assert response.data["is_published"] is True
    ready_exam.refresh_from_db()
    assert ready_exam.is_published


def test_cannot_publish_without_questions(client_for, teacher, my_course):
    exam = ExamFactory(course=my_course)
    response = client_for(teacher).post(publish_url(exam))
    assert response.status_code == 400
    exam.refresh_from_db()
    assert not exam.is_published


def test_cannot_publish_if_closing_date_passed(client_for, teacher, my_course):
    now = timezone.now()
    exam = ExamFactory(
        course=my_course, opens_at=now - timedelta(days=2), closes_at=now - timedelta(days=1)
    )
    ExamQuestionFactory(exam=exam)
    assert client_for(teacher).post(publish_url(exam)).status_code == 400


def test_cannot_publish_twice(client_for, teacher, ready_exam):
    client = client_for(teacher)
    assert client.post(publish_url(ready_exam)).status_code == 200
    assert client.post(publish_url(ready_exam)).status_code == 400


def test_other_teacher_and_student_cannot_publish(client_for, student, ready_exam):
    assert client_for(TeacherFactory()).post(publish_url(ready_exam)).status_code == 404
    assert client_for(student).post(publish_url(ready_exam)).status_code == 403


def test_unpublish(client_for, teacher, ready_exam):
    client = client_for(teacher)
    client.post(publish_url(ready_exam))
    response = client.post(unpublish_url(ready_exam))
    assert response.status_code == 200
    assert response.data["is_published"] is False


def test_cannot_unpublish_a_draft(client_for, teacher, ready_exam):
    assert client_for(teacher).post(unpublish_url(ready_exam)).status_code == 400


# ---------- editar (publicada) ----------
def test_published_exam_allows_schedule_and_title_changes(client_for, teacher, ready_exam):
    client = client_for(teacher)
    client.post(publish_url(ready_exam))
    new_close = (timezone.now() + timedelta(days=10)).isoformat()
    response = client.patch(
        detail_url(ready_exam), {"title": "Otro título", "closes_at": new_close}, format="json"
    )
    assert response.status_code == 200
    assert response.data["title"] == "Otro título"


@pytest.mark.parametrize(
    ("field", "value"), [("duration_minutes", 5), ("max_attempts", 9), ("questions", [])]
)
def test_published_exam_locks_structural_fields(client_for, teacher, ready_exam, field, value):
    client = client_for(teacher)
    client.post(publish_url(ready_exam))
    response = client.patch(detail_url(ready_exam), {field: value}, format="json")
    assert response.status_code == 400
    assert field in response.data
    ready_exam.refresh_from_db()
    assert ready_exam.exam_questions.count() == 1


def test_published_exam_still_validates_dates(client_for, teacher, ready_exam):
    client = client_for(teacher)
    client.post(publish_url(ready_exam))
    before_opening = (ready_exam.opens_at - timedelta(hours=1)).isoformat()
    response = client.patch(detail_url(ready_exam), {"closes_at": before_opening}, format="json")
    assert response.status_code == 400


# ---------- eliminar ----------
def test_delete_draft_exam(client_for, teacher, ready_exam):
    assert client_for(teacher).delete(detail_url(ready_exam)).status_code == 204
    assert not Exam.objects.filter(pk=ready_exam.pk).exists()


def test_cannot_delete_published_exam(client_for, teacher, ready_exam):
    client = client_for(teacher)
    client.post(publish_url(ready_exam))
    assert client.delete(detail_url(ready_exam)).status_code == 400
    assert Exam.objects.filter(pk=ready_exam.pk).exists()


def test_deleting_exam_keeps_its_questions(client_for, teacher, ready_exam):
    question = ready_exam.exam_questions.get().question
    client_for(teacher).delete(detail_url(ready_exam))
    question.refresh_from_db()  # sigue existiendo en el banco
