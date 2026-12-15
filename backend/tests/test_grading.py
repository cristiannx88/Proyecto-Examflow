from datetime import timedelta
from decimal import Decimal

import pytest
from django.conf import settings
from django.core.management import call_command

from apps.attempts import services
from apps.attempts.grading import grade_attempt, is_answer_correct
from apps.attempts.models import Attempt
from apps.exams.models import Choice
from tests.factories_attempts import make_open_exam

pytestmark = pytest.mark.django_db

CHOICES = [
    {"id": 1, "text": "A", "is_correct": True},
    {"id": 2, "text": "B", "is_correct": False},
]
ACCEPTED = ["fotosíntesis", "la fotosíntesis"]


# ---------- reglas puras ----------
@pytest.mark.parametrize(
    ("selected", "expected"), [(1, True), (2, False), (None, False), (99, False)]
)
def test_choice_questions(selected, expected):
    result = is_answer_correct(
        question_type="multiple_choice",
        choices=CHOICES,
        accepted_answers=[],
        selected_choice_id=selected,
    )
    assert result is expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("fotosíntesis", True),
        ("FOTOSINTESIS", True),
        ("  La   Fotosíntesis ", True),
        ("clorofila", False),
        ("fotosintesis clorofilica", False),
        ("", False),
        ("   ", False),
        (None, False),
    ],
)
def test_short_answer_is_normalized(text, expected):
    result = is_answer_correct(
        question_type="short_answer", choices=[], accepted_answers=ACCEPTED, text=text
    )
    assert result is expected


# ---------- calificación de intentos ----------
def start(student, **exam_kwargs):
    exam = make_open_exam(student, **exam_kwargs)
    attempt, _ = services.start_attempt(exam=exam, student=student)
    return attempt


def answer(attempt, question_type, *, correct):
    question = attempt.questions.get(type=question_type)
    if question_type == "short_answer":
        data = {"text": "Fotosíntesis" if correct else "otra cosa"}
    else:
        data = {"selected_choice": question.choices[0 if correct else 1]["id"]}
    services.save_answer(attempt=attempt, question=question, data=data)


def test_all_correct(student):
    attempt = start(student)
    for question_type in ("multiple_choice", "true_false", "short_answer"):
        answer(attempt, question_type, correct=True)
    result = services.submit_attempt(attempt=attempt)
    assert result.status == Attempt.Status.SUBMITTED
    assert (result.score, result.max_score) == (Decimal("6.00"), Decimal("6.00"))
    assert all(q.is_correct for q in result.questions.all())
    assert {q.points_awarded for q in result.questions.all()} == {Decimal("2.00")}


def test_partial_score_has_no_partial_credit_per_question(student):
    attempt = start(student)
    answer(attempt, "multiple_choice", correct=True)
    answer(attempt, "true_false", correct=False)
    answer(attempt, "short_answer", correct=True)
    result = services.submit_attempt(attempt=attempt)
    assert result.score == Decimal("4.00")
    by_type = {q.type: q for q in result.questions.all()}
    assert by_type["true_false"].is_correct is False
    assert by_type["true_false"].points_awarded == Decimal("0.00")


def test_unanswered_questions_score_zero(student):
    attempt = start(student)
    result = services.submit_attempt(attempt=attempt)
    assert (result.score, result.max_score) == (Decimal("0.00"), Decimal("6.00"))
    assert [q.is_correct for q in result.questions.all()] == [False, False, False]


def test_cleared_answer_scores_zero(student):
    attempt = start(student)
    question = attempt.questions.get(type="multiple_choice")
    correct_id = question.choices[0]["id"]
    services.save_answer(attempt=attempt, question=question, data={"selected_choice": correct_id})
    services.save_answer(attempt=attempt, question=question, data={"selected_choice": None})
    assert services.submit_attempt(attempt=attempt).score == Decimal("0.00")


def test_not_graded_while_in_progress(student):
    attempt = start(student)
    assert attempt.score is None
    assert attempt.max_score is None
    assert all(q.is_correct is None for q in attempt.questions.all())


def test_grading_uses_the_snapshot_not_the_bank(student):
    attempt = start(student)
    snapshot = attempt.questions.get(type="multiple_choice")
    answer(attempt, "multiple_choice", correct=True)  # correcta según el snapshot

    bank_question = snapshot.question  # el profesor cambia la pregunta del banco después
    bank_question.choices.all().delete()
    Choice.objects.create(question=bank_question, text="Otra", is_correct=True, position=1)

    result = services.submit_attempt(attempt=attempt)
    assert result.score == Decimal("2.00")


def test_expired_attempt_is_graded_with_the_answers_saved_in_time(student):
    attempt = start(student)
    answer(attempt, "multiple_choice", correct=True)
    too_late = attempt.deadline + timedelta(seconds=settings.ATTEMPT_GRACE_SECONDS + 1)
    assert services.expire_if_due(attempt, too_late) is True
    attempt.refresh_from_db()
    assert attempt.status == Attempt.Status.EXPIRED
    assert attempt.score == Decimal("2.00")
    assert attempt.max_score == Decimal("6.00")


def test_regrading_is_idempotent(student):
    attempt = start(student)
    answer(attempt, "short_answer", correct=True)
    services.submit_attempt(attempt=attempt)
    first = grade_attempt(attempt).score
    second = grade_attempt(attempt).score
    assert first == second == Decimal("2.00")


# ---------- comando de recalificación ----------
def test_regrade_command_grades_only_missing_scores_by_default(student):
    attempt = start(student)
    answer(attempt, "multiple_choice", correct=True)
    services.submit_attempt(attempt=attempt)

    Attempt.objects.filter(pk=attempt.pk).update(score=None, max_score=None)
    call_command("regrade_attempts")
    attempt.refresh_from_db()
    assert attempt.score == Decimal("2.00")

    Attempt.objects.filter(pk=attempt.pk).update(score=Decimal("99"))
    call_command("regrade_attempts")
    attempt.refresh_from_db()
    assert attempt.score == Decimal("99.00")  # ya tenía nota: no se toca


def test_regrade_command_all_recalculates_everything(student):
    attempt = start(student)
    answer(attempt, "multiple_choice", correct=True)
    services.submit_attempt(attempt=attempt)
    Attempt.objects.filter(pk=attempt.pk).update(score=Decimal("99"))
    call_command("regrade_attempts", "--all")
    attempt.refresh_from_db()
    assert attempt.score == Decimal("2.00")


def test_regrade_command_skips_attempts_in_progress(student):
    attempt = start(student)
    call_command("regrade_attempts", "--all")
    attempt.refresh_from_db()
    assert attempt.score is None
