from datetime import timedelta
from decimal import Decimal

import pytest
from django.conf import settings
from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.attempts import services
from apps.attempts.exceptions import AttemptNotAllowed
from apps.attempts.models import Answer, Attempt
from tests.factories import CourseFactory, UserFactory
from tests.factories_attempts import AttemptFactory, make_open_exam

pytestmark = pytest.mark.django_db

GRACE = timedelta(seconds=settings.ATTEMPT_GRACE_SECONDS)


def start(exam, student, now=None):
    return services.start_attempt(exam=exam, student=student, now=now)


def question_of(attempt, question_type):
    return attempt.questions.get(type=question_type)


# ---------- iniciar ----------
def test_start_creates_attempt_with_server_side_deadline(student):
    exam = make_open_exam(student, duration_minutes=30)
    now = timezone.now()
    attempt, created = start(exam, student, now)
    assert created is True
    assert attempt.number == 1
    assert attempt.status == Attempt.Status.IN_PROGRESS
    assert attempt.started_at == now
    assert attempt.deadline == now + timedelta(minutes=30)
    assert attempt.finished_at is None


def test_deadline_never_exceeds_exam_closing(student):
    closes_at = timezone.now() + timedelta(minutes=10)
    exam = make_open_exam(student, duration_minutes=60, closes_at=closes_at)
    attempt, _ = start(exam, student)
    assert attempt.deadline == closes_at


def test_start_snapshots_questions(student):
    exam = make_open_exam(student)
    attempt, _ = start(exam, student)
    questions = list(attempt.questions.all())
    assert [q.position for q in questions] == [1, 2, 3]
    assert [q.type for q in questions] == ["multiple_choice", "true_false", "short_answer"]
    assert all(q.points == Decimal("2.00") for q in questions)

    multiple_choice = questions[0]
    original = multiple_choice.question.choices.all()
    assert [c["id"] for c in multiple_choice.choices] == [c.pk for c in original]
    assert [c["is_correct"] for c in multiple_choice.choices] == [True, False, False]
    assert questions[2].accepted_answers == ["fotosíntesis"]


def test_snapshot_is_immune_to_later_bank_edits(student):
    exam = make_open_exam(student)
    attempt, _ = start(exam, student)
    snapshot = question_of(attempt, "multiple_choice")
    bank_question = snapshot.question
    original_text, original_choices = snapshot.text, snapshot.choices

    bank_question.text = "Texto modificado"
    bank_question.save()
    bank_question.choices.all().delete()

    snapshot.refresh_from_db()
    assert snapshot.text == original_text
    assert snapshot.choices == original_choices


def test_start_twice_resumes_the_same_attempt(student):
    exam = make_open_exam(student)
    first, created_first = start(exam, student)
    second, created_second = start(exam, student)
    assert (created_first, created_second) == (True, False)
    assert first.pk == second.pk
    assert Attempt.objects.count() == 1


def test_second_attempt_after_submit_when_allowed(student):
    exam = make_open_exam(student, max_attempts=2)
    first, _ = start(exam, student)
    services.submit_attempt(attempt=first)
    second, created = start(exam, student)
    assert created is True
    assert second.number == 2


def test_attempts_are_limited(student):
    exam = make_open_exam(student, max_attempts=1)
    first, _ = start(exam, student)
    services.submit_attempt(attempt=first)
    with pytest.raises(AttemptNotAllowed) as error:
        start(exam, student)
    assert error.value.code == "attempts_exhausted"


def test_expired_attempt_counts_towards_the_limit(student):
    exam = make_open_exam(student, max_attempts=1)
    now = timezone.now()
    start(exam, student, now)
    with pytest.raises(AttemptNotAllowed) as error:
        start(exam, student, now + timedelta(hours=2))
    assert error.value.code == "attempts_exhausted"


def test_stale_active_attempt_is_expired_and_a_new_one_starts(student):
    exam = make_open_exam(student, max_attempts=2)
    now = timezone.now()
    old, _ = start(exam, student, now)
    new, created = start(exam, student, now + timedelta(hours=2))
    old.refresh_from_db()
    assert old.status == Attempt.Status.EXPIRED
    assert old.finished_at == old.deadline
    assert created is True
    assert new.number == 2


def test_cannot_start_before_opening(student):
    now = timezone.now()
    exam = make_open_exam(
        student, opens_at=now + timedelta(hours=1), closes_at=now + timedelta(days=2)
    )
    with pytest.raises(AttemptNotAllowed) as error:
        start(exam, student, now)
    assert error.value.code == "exam_not_open"


def test_cannot_start_after_closing(student):
    exam = make_open_exam(student)
    with pytest.raises(AttemptNotAllowed) as error:
        start(exam, student, exam.closes_at + timedelta(seconds=1))
    assert error.value.code == "exam_closed"


def test_cannot_start_in_archived_course(student):
    exam = make_open_exam(student, course=CourseFactory(is_archived=True))
    with pytest.raises(AttemptNotAllowed) as error:
        start(exam, student)
    assert error.value.code == "course_archived"


# ---------- responder ----------
def test_save_multiple_choice_answer(student):
    attempt, _ = start(make_open_exam(student), student)
    question = question_of(attempt, "multiple_choice")
    choice_id = question.choices[1]["id"]
    answer, applied = services.save_answer(
        attempt=attempt, question=question, data={"selected_choice": choice_id}
    )
    assert applied is True
    answer.refresh_from_db()
    assert answer.selected_choice_id == choice_id


def test_save_short_answer_and_replace_it(student):
    attempt, _ = start(make_open_exam(student), student)
    question = question_of(attempt, "short_answer")
    services.save_answer(attempt=attempt, question=question, data={"text": "fotosintesis"})
    services.save_answer(attempt=attempt, question=question, data={"text": "clorofila"})
    answers = Answer.objects.filter(attempt_question=question)
    assert answers.count() == 1  # se reemplaza, no se duplica
    assert answers.get().text_answer == "clorofila"


def test_saving_is_idempotent(student):
    attempt, _ = start(make_open_exam(student), student)
    question = question_of(attempt, "short_answer")
    for _ in range(3):
        services.save_answer(attempt=attempt, question=question, data={"text": "igual"})
    assert Answer.objects.filter(attempt_question=question).count() == 1


def test_stale_revision_does_not_overwrite_newer_answer(student):
    attempt, _ = start(make_open_exam(student), student)
    question = question_of(attempt, "short_answer")
    _, applied = services.save_answer(
        attempt=attempt, question=question, data={"text": "nueva", "revision": 2}
    )
    assert applied is True
    answer, applied = services.save_answer(
        attempt=attempt, question=question, data={"text": "vieja", "revision": 1}
    )
    assert applied is False
    assert answer.text_answer == "nueva"
    _, applied = services.save_answer(
        attempt=attempt, question=question, data={"text": "más nueva", "revision": 3}
    )
    assert applied is True


def test_answer_accepted_within_grace_period(student):
    attempt, _ = start(make_open_exam(student), student)
    question = question_of(attempt, "short_answer")
    late = attempt.deadline + GRACE - timedelta(seconds=1)
    _, applied = services.save_answer(
        attempt=attempt, question=question, data={"text": "a tiempo"}, now=late
    )
    assert applied is True


def test_answer_after_deadline_is_rejected_and_attempt_expires(student):
    attempt, _ = start(make_open_exam(student), student)
    question = question_of(attempt, "short_answer")
    too_late = attempt.deadline + GRACE + timedelta(seconds=1)
    with pytest.raises(AttemptNotAllowed) as error:
        services.save_answer(
            attempt=attempt, question=question, data={"text": "tarde"}, now=too_late
        )
    assert error.value.code == "time_expired"
    attempt.refresh_from_db()
    assert attempt.status == Attempt.Status.EXPIRED
    assert not Answer.objects.filter(attempt_question=question).exists()


def test_answer_on_finished_attempt_is_rejected(student):
    attempt, _ = start(make_open_exam(student), student)
    services.submit_attempt(attempt=attempt)
    question = question_of(attempt, "short_answer")
    with pytest.raises(AttemptNotAllowed) as error:
        services.save_answer(attempt=attempt, question=question, data={"text": "x"})
    assert error.value.code == "attempt_finished"


# ---------- enviar ----------
def test_submit_finishes_attempt(student):
    attempt, _ = start(make_open_exam(student), student)
    now = attempt.started_at + timedelta(minutes=5)
    result = services.submit_attempt(attempt=attempt, now=now)
    assert result.status == Attempt.Status.SUBMITTED
    assert result.finished_at == now


def test_submit_is_idempotent(student):
    attempt, _ = start(make_open_exam(student), student)
    first = services.submit_attempt(attempt=attempt)
    second = services.submit_attempt(attempt=attempt)
    assert second.status == Attempt.Status.SUBMITTED
    assert second.finished_at == first.finished_at


def test_late_submit_marks_attempt_expired_at_deadline(student):
    attempt, _ = start(make_open_exam(student), student)
    too_late = attempt.deadline + GRACE + timedelta(minutes=1)
    result = services.submit_attempt(attempt=attempt, now=too_late)
    assert result.status == Attempt.Status.EXPIRED
    assert result.finished_at == attempt.deadline


# ---------- cierre masivo ----------
def test_close_expired_attempts_only_closes_overdue_ones(student):
    exam = make_open_exam()
    other = UserFactory()
    now = timezone.now()
    overdue = AttemptFactory(
        exam=exam,
        student=student,
        started_at=now - timedelta(hours=3),
        deadline=now - timedelta(hours=2),
    )
    overdue_too = AttemptFactory(
        exam=exam,
        student=other,
        started_at=now - timedelta(hours=3),
        deadline=now - timedelta(hours=2),
    )
    active = AttemptFactory(exam=exam, student=UserFactory())

    assert services.close_expired_attempts(now) == 2
    for attempt in (overdue, overdue_too):
        attempt.refresh_from_db()
        assert attempt.status == Attempt.Status.EXPIRED
    active.refresh_from_db()
    assert active.status == Attempt.Status.IN_PROGRESS


def test_management_command_closes_expired_attempts(student, capsys):
    exam = make_open_exam()
    now = timezone.now()
    attempt = AttemptFactory(
        exam=exam,
        student=student,
        started_at=now - timedelta(hours=3),
        deadline=now - timedelta(hours=2),
    )
    call_command("close_expired_attempts")
    attempt.refresh_from_db()
    assert attempt.status == Attempt.Status.EXPIRED
    assert "1" in capsys.readouterr().out


# ---------- restricciones de base de datos ----------
def test_db_allows_only_one_active_attempt_per_student_and_exam(student):
    exam = make_open_exam()
    AttemptFactory(exam=exam, student=student)
    with pytest.raises(IntegrityError), transaction.atomic():
        AttemptFactory(exam=exam, student=student)


def test_db_requires_finished_at_for_closed_attempts(student):
    with pytest.raises(IntegrityError), transaction.atomic():
        AttemptFactory(student=student, status=Attempt.Status.SUBMITTED, finished_at=None)


def test_db_rejects_finished_at_on_active_attempt(student):
    with pytest.raises(IntegrityError), transaction.atomic():
        AttemptFactory(student=student, finished_at=timezone.now())
