from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.attempts.models import Attempt
from tests.factories import ExamFactory, TeacherFactory, UserFactory
from tests.factories_attempts import make_open_exam

pytestmark = pytest.mark.django_db


def list_url():
    return reverse("attempt-list")


def detail_url(attempt_id):
    return reverse("attempt-detail", kwargs={"pk": attempt_id})


def submit_url(attempt_id):
    return reverse("attempt-submit", kwargs={"pk": attempt_id})


def answer_url(attempt_id, question_id):
    return reverse("attempt-answer", kwargs={"pk": attempt_id, "question_id": question_id})


def start(client, exam):
    return client.post(list_url(), {"exam": exam.id}, format="json")


def by_type(data):
    return {question["type"]: question for question in data["questions"]}


def make_overdue(attempt_id):
    past = timezone.now() - timedelta(minutes=10)
    Attempt.objects.filter(pk=attempt_id).update(deadline=past)


@pytest.fixture
def exam(student):
    return make_open_exam(student)


# ---------- iniciar ----------
def test_start_returns_questions_without_answers(client_for, student, exam):
    response = start(client_for(student), exam)
    assert response.status_code == 201
    data = response.data
    assert data["status"] == "in_progress"
    assert data["number"] == 1
    assert len(data["questions"]) == 3
    assert 3500 < data["remaining_seconds"] <= 3600
    assert data["server_time"] is not None

    text = str(data)
    assert "is_correct" not in text
    assert "accepted_answers" not in text
    assert "fotosíntesis" not in text  # respuesta aceptada de la pregunta corta
    assert "explanation" not in text


def test_start_again_resumes_same_attempt(client_for, student, exam):
    client = client_for(student)
    first = start(client, exam)
    second = start(client, exam)
    assert first.status_code == 201
    assert second.status_code == 200
    assert second.data["id"] == first.data["id"]


def test_cannot_start_exam_of_course_not_enrolled(client_for, student):
    other_exam = make_open_exam()  # el estudiante no está inscrito
    assert start(client_for(student), other_exam).status_code == 400


def test_cannot_start_draft_exam(client_for, student):
    draft = make_open_exam(student, is_published=False)
    assert start(client_for(student), draft).status_code == 400


def test_start_unknown_exam(client_for, student):
    response = client_for(student).post(list_url(), {"exam": 999999}, format="json")
    assert response.status_code == 400
    assert "exam" in response.data


def test_start_before_opening_is_409(client_for, student):
    now = timezone.now()
    future = make_open_exam(
        student, opens_at=now + timedelta(hours=2), closes_at=now + timedelta(days=1)
    )
    response = start(client_for(student), future)
    assert response.status_code == 409
    assert response.data["code"] == "exam_not_open"


def test_start_after_closing_is_409(client_for, student):
    now = timezone.now()
    closed = make_open_exam(
        student, opens_at=now - timedelta(days=2), closes_at=now - timedelta(days=1)
    )
    response = start(client_for(student), closed)
    assert response.status_code == 409
    assert response.data["code"] == "exam_closed"


def test_attempt_limit_flow(client_for, student):
    exam = make_open_exam(student, max_attempts=2)
    client = client_for(student)
    first = start(client, exam)
    client.post(submit_url(first.data["id"]))
    second = start(client, exam)
    assert second.status_code == 201
    assert second.data["number"] == 2
    client.post(submit_url(second.data["id"]))
    third = start(client, exam)
    assert third.status_code == 409
    assert third.data["code"] == "attempts_exhausted"


def test_only_students_can_use_attempts(client_for, api_client, teacher, admin_user, exam):
    assert client_for(teacher).get(list_url()).status_code == 403
    assert client_for(admin_user).get(list_url()).status_code == 403
    assert start(client_for(teacher), exam).status_code == 403
    assert api_client.get(list_url()).status_code == 401


# ---------- ver / listar ----------
def test_retrieve_own_attempt(client_for, student, exam):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    response = client.get(detail_url(attempt_id))
    assert response.status_code == 200
    assert len(response.data["questions"]) == 3


def test_other_student_cannot_see_attempt(client_for, student, exam):
    attempt_id = start(client_for(student), exam).data["id"]
    stranger = UserFactory()
    assert client_for(stranger).get(detail_url(attempt_id)).status_code == 404
    assert client_for(stranger).post(submit_url(attempt_id)).status_code == 404


def test_list_only_own_attempts_and_filter_by_exam(client_for, student, exam):
    other_exam = make_open_exam(student)
    client = client_for(student)
    mine = start(client, exam).data["id"]
    start(client, other_exam)
    start(client_for(UserFactory()), make_open_exam(UserFactory()))  # de otro estudiante

    assert client.get(list_url()).data["count"] == 2
    filtered = client.get(list_url(), {"exam": exam.id})
    assert [a["id"] for a in filtered.data["results"]] == [mine]
    assert "questions" not in filtered.data["results"][0]


def test_retrieve_has_no_n_plus_one(client_for, student, exam, django_assert_max_num_queries):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    with django_assert_max_num_queries(8):
        response = client.get(detail_url(attempt_id))
    assert response.status_code == 200


# ---------- autoguardado ----------
def test_save_answers_of_each_type_and_read_them_back(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    attempt_id, questions = data["id"], by_type(data)

    mc, tf, sa = questions["multiple_choice"], questions["true_false"], questions["short_answer"]
    responses = [
        client.put(
            answer_url(attempt_id, mc["id"]),
            {"selected_choice": mc["choices"][1]["id"]},
            format="json",
        ),
        client.put(
            answer_url(attempt_id, tf["id"]),
            {"selected_choice": tf["choices"][0]["id"]},
            format="json",
        ),
        client.put(answer_url(attempt_id, sa["id"]), {"text": "Fotosíntesis"}, format="json"),
    ]
    assert [r.status_code for r in responses] == [200, 200, 200]
    assert all(r.data["applied"] for r in responses)

    saved = by_type(client.get(detail_url(attempt_id)).data)
    assert saved["multiple_choice"]["answer"]["selected_choice"] == mc["choices"][1]["id"]
    assert saved["true_false"]["answer"]["selected_choice"] == tf["choices"][0]["id"]
    assert saved["short_answer"]["answer"]["text"] == "Fotosíntesis"


def test_saving_same_answer_twice_is_idempotent(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    sa = by_type(data)["short_answer"]
    url = answer_url(data["id"], sa["id"])
    first = client.put(url, {"text": "respuesta"}, format="json")
    second = client.put(url, {"text": "respuesta"}, format="json")
    assert first.status_code == second.status_code == 200
    assert second.data["text"] == "respuesta"


def test_clear_an_answer(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    mc = by_type(data)["multiple_choice"]
    url = answer_url(data["id"], mc["id"])
    client.put(url, {"selected_choice": mc["choices"][0]["id"]}, format="json")
    response = client.put(url, {"selected_choice": None}, format="json")
    assert response.status_code == 200
    assert response.data["selected_choice"] is None


def test_stale_revision_is_not_applied(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    sa = by_type(data)["short_answer"]
    url = answer_url(data["id"], sa["id"])
    client.put(url, {"text": "nueva", "revision": 5}, format="json")
    response = client.put(url, {"text": "vieja", "revision": 4}, format="json")
    assert response.status_code == 200
    assert response.data["applied"] is False
    assert response.data["text"] == "nueva"


def test_choice_must_belong_to_the_question(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    questions = by_type(data)
    foreign_choice = questions["true_false"]["choices"][0]["id"]
    mc = questions["multiple_choice"]
    response = client.put(
        answer_url(data["id"], mc["id"]), {"selected_choice": foreign_choice}, format="json"
    )
    assert response.status_code == 400
    assert "selected_choice" in response.data


@pytest.mark.parametrize(
    ("question_type", "payload"),
    [
        ("multiple_choice", {"text": "no aplica"}),
        ("multiple_choice", {}),
        ("short_answer", {"selected_choice": 1}),
        ("short_answer", {}),
        ("short_answer", {"text": "x" * 501}),
        ("short_answer", {"text": "ok", "revision": 0}),
    ],
)
def test_invalid_answer_payloads(client_for, student, exam, question_type, payload):
    client = client_for(student)
    data = start(client, exam).data
    question = by_type(data)[question_type]
    response = client.put(answer_url(data["id"], question["id"]), payload, format="json")
    assert response.status_code == 400


def test_unknown_question_id_is_404(client_for, student, exam):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    response = client.put(answer_url(attempt_id, 999999), {"text": "x"}, format="json")
    assert response.status_code == 404


def test_other_student_cannot_answer(client_for, student, exam):
    data = start(client_for(student), exam).data
    sa = by_type(data)["short_answer"]
    response = client_for(UserFactory()).put(
        answer_url(data["id"], sa["id"]), {"text": "intruso"}, format="json"
    )
    assert response.status_code == 404


# ---------- temporizador en el servidor ----------
def test_answer_after_deadline_is_409_and_expiry_is_persisted(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    sa = by_type(data)["short_answer"]
    make_overdue(data["id"])

    response = client.put(answer_url(data["id"], sa["id"]), {"text": "tarde"}, format="json")
    assert response.status_code == 409
    assert response.data["code"] == "time_expired"
    # El cierre no se revierte aunque la petición terminó en error.
    assert Attempt.objects.get(pk=data["id"]).status == Attempt.Status.EXPIRED


def test_retrieving_overdue_attempt_closes_it(client_for, student, exam):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    make_overdue(attempt_id)
    response = client.get(detail_url(attempt_id))
    assert response.status_code == 200
    assert response.data["status"] == "expired"
    assert response.data["remaining_seconds"] == 0
    assert "questions" not in response.data
    assert Attempt.objects.get(pk=attempt_id).status == Attempt.Status.EXPIRED


# ---------- enviar ----------
def test_submit_finishes_attempt(client_for, student, exam):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    response = client.post(submit_url(attempt_id))
    assert response.status_code == 200
    assert response.data["status"] == "submitted"
    assert response.data["finished_at"] is not None
    assert "questions" not in response.data


def test_submit_twice_is_ok(client_for, student, exam):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    client.post(submit_url(attempt_id))
    response = client.post(submit_url(attempt_id))
    assert response.status_code == 200
    assert response.data["status"] == "submitted"


def test_submit_after_deadline_reports_expired(client_for, student, exam):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    make_overdue(attempt_id)
    response = client.post(submit_url(attempt_id))
    assert response.status_code == 200
    assert response.data["status"] == "expired"


def test_cannot_answer_after_submit(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    sa = by_type(data)["short_answer"]
    client.post(submit_url(data["id"]))
    response = client.put(answer_url(data["id"], sa["id"]), {"text": "x"}, format="json")
    assert response.status_code == 409
    assert response.data["code"] == "attempt_finished"


def test_finished_attempt_hides_questions_on_retrieve(client_for, student, exam):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    client.post(submit_url(attempt_id))
    assert "questions" not in client.get(detail_url(attempt_id)).data


# ---------- interacción con evaluaciones ----------
def test_cannot_unpublish_exam_with_attempts(client_for, student, exam):
    start(client_for(student), exam)
    url = reverse("exam-unpublish", kwargs={"pk": exam.pk})
    response = client_for(exam.course.teacher).post(url)
    assert response.status_code == 400
    exam.refresh_from_db()
    assert exam.is_published


def test_can_unpublish_exam_without_attempts(client_for):
    exam = make_open_exam()
    url = reverse("exam-unpublish", kwargs={"pk": exam.pk})
    assert client_for(exam.course.teacher).post(url).status_code == 200


def test_other_teacher_unaffected_helper_sanity():
    # Garantiza que las fábricas generan profesores distintos por evaluación.
    assert ExamFactory().course.teacher != TeacherFactory()
