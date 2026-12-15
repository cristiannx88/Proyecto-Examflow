from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from apps.attempts.models import Attempt
from apps.exams.models import Exam
from tests.factories import UserFactory
from tests.factories_attempts import make_open_exam

pytestmark = pytest.mark.django_db


def list_url():
    return reverse("attempt-list")


def detail_url(attempt_id):
    return reverse("attempt-detail", kwargs={"pk": attempt_id})


def submit_url(attempt_id):
    return reverse("attempt-submit", kwargs={"pk": attempt_id})


def review_url(attempt_id):
    return reverse("attempt-review", kwargs={"pk": attempt_id})


def answer_url(attempt_id, question_id):
    return reverse("attempt-answer", kwargs={"pk": attempt_id, "question_id": question_id})


def start(client, exam):
    return client.post(list_url(), {"exam": exam.id}, format="json")


def fill(client, data, correct):
    """Responde las 3 preguntas: bien las de los tipos en `correct`, mal el resto.

    Las fábricas dejan la alternativa correcta primera (y "Verdadero" en V/F).
    """
    for question in data["questions"]:
        ok = question["type"] in correct
        if question["type"] == "short_answer":
            payload = {"text": "fotosíntesis" if ok else "otra cosa"}
        else:
            payload = {"selected_choice": question["choices"][0 if ok else 1]["id"]}
        response = client.put(answer_url(data["id"], question["id"]), payload, format="json")
        assert response.status_code == 200


def close_exam(exam):
    now = timezone.now()
    Exam.objects.filter(pk=exam.pk).update(
        opens_at=now - timedelta(days=3), closes_at=now - timedelta(hours=1)
    )


@pytest.fixture
def exam(student):
    return make_open_exam(student)


ALL = ("multiple_choice", "true_false", "short_answer")


# ---------- nota ----------
def test_score_is_null_while_in_progress(client_for, student, exam):
    data = start(client_for(student), exam).data
    assert data["score"] is None
    assert data["max_score"] is None
    assert data["percentage"] is None
    assert data["review_available_at"] is None


def test_submit_returns_score_and_percentage(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    fill(client, data, correct=ALL)
    result = client.post(submit_url(data["id"])).data
    assert result["score"] == "6.00"
    assert result["max_score"] == "6.00"
    assert result["percentage"] == 100.0


def test_percentage_is_rounded_to_one_decimal(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    fill(client, data, correct=("multiple_choice", "short_answer"))  # 4 de 6 puntos
    result = client.post(submit_url(data["id"])).data
    assert result["score"] == "4.00"
    assert result["percentage"] == 66.7


def test_unanswered_attempt_scores_zero(client_for, student, exam):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    result = client.post(submit_url(attempt_id)).data
    assert result["score"] == "0.00"
    assert result["percentage"] == 0.0


def test_expired_attempt_is_graded_when_retrieved(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    fill(client, data, correct=("multiple_choice",))
    Attempt.objects.filter(pk=data["id"]).update(deadline=timezone.now() - timedelta(minutes=10))
    result = client.get(detail_url(data["id"])).data
    assert result["status"] == "expired"
    assert result["score"] == "2.00"


def test_score_appears_in_the_attempt_list(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    fill(client, data, correct=ALL)
    client.post(submit_url(data["id"]))
    listed = client.get(list_url()).data["results"][0]
    assert listed["score"] == "6.00"
    assert listed["status"] == "submitted"


def test_finished_attempt_does_not_leak_correct_answers(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    fill(client, data, correct=ALL)
    client.post(submit_url(data["id"]))
    text = str(client.get(detail_url(data["id"])).data)
    assert "is_correct" not in text
    assert "accepted_answers" not in text
    assert "fotosíntesis" not in text


# ---------- revisión ----------
def test_review_is_blocked_until_the_exam_closes(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    client.post(submit_url(data["id"]))
    response = client.get(review_url(data["id"]))
    assert response.status_code == 409
    assert response.data["code"] == "review_not_available"


def test_review_is_blocked_while_attempt_in_progress(client_for, student, exam):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    close_exam(exam)
    response = client.get(review_url(attempt_id))
    assert response.status_code == 409
    assert response.data["code"] == "attempt_in_progress"


def test_review_shows_correct_answers_after_closing(client_for, student, exam):
    client = client_for(student)
    data = start(client, exam).data
    fill(client, data, correct=("multiple_choice", "short_answer"))
    client.post(submit_url(data["id"]))
    close_exam(exam)

    response = client.get(review_url(data["id"]))
    assert response.status_code == 200
    questions = {q["type"]: q for q in response.data["questions"]}

    multiple_choice = questions["multiple_choice"]
    assert multiple_choice["is_correct"] is True
    assert multiple_choice["points_awarded"] == "2.00"
    assert [c["is_correct"] for c in multiple_choice["choices"]] == [True, False, False]
    assert [c["selected"] for c in multiple_choice["choices"]] == [True, False, False]

    true_false = questions["true_false"]
    assert true_false["is_correct"] is False
    assert true_false["points_awarded"] == "0.00"
    assert [c["selected"] for c in true_false["choices"]] == [False, True]

    short_answer = questions["short_answer"]
    assert short_answer["accepted_answers"] == ["fotosíntesis"]
    assert short_answer["answer"]["text"] == "fotosíntesis"
    assert "explanation" in short_answer


def test_review_available_at_matches_exam_closing(client_for, student, exam):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    result = client.post(submit_url(attempt_id)).data
    assert result["review_available_at"] is not None


def test_review_belongs_to_the_student(client_for, student, exam):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    client.post(submit_url(attempt_id))
    close_exam(exam)
    assert client_for(UserFactory()).get(review_url(attempt_id)).status_code == 404


def test_teacher_and_anonymous_cannot_use_review(client_for, api_client, student, exam):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    assert client_for(exam.course.teacher).get(review_url(attempt_id)).status_code == 403
    assert api_client.get(review_url(attempt_id)).status_code == 401


def test_review_has_no_n_plus_one(client_for, student, exam, django_assert_max_num_queries):
    client = client_for(student)
    attempt_id = start(client, exam).data["id"]
    client.post(submit_url(attempt_id))
    close_exam(exam)
    with django_assert_max_num_queries(8):
        response = client.get(review_url(attempt_id))
    assert response.status_code == 200
