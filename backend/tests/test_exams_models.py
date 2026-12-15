from datetime import timedelta

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.exams.models import Choice, Exam
from tests.factories import (
    CourseFactory,
    ExamFactory,
    ExamQuestionFactory,
    QuestionFactory,
)

pytestmark = pytest.mark.django_db

NOW = timezone.now


# ---------- preguntas ----------
def test_question_cannot_have_two_correct_choices():
    question = QuestionFactory()  # ya trae una alternativa correcta
    with pytest.raises(IntegrityError), transaction.atomic():
        Choice.objects.create(question=question, text="Otra correcta", is_correct=True)


def test_question_can_have_many_incorrect_choices():
    question = QuestionFactory()
    Choice.objects.create(question=question, text="D", is_correct=False)
    Choice.objects.create(question=question, text="E", is_correct=False)
    assert question.choices.count() == 5


def test_is_in_published_exam():
    question = QuestionFactory()
    exam = ExamFactory(course=question.course)
    ExamQuestionFactory(exam=exam, question=question)
    assert question.is_in_published_exam() is False
    exam.is_published = True
    exam.save()
    assert question.is_in_published_exam() is True


# ---------- evaluaciones ----------
def test_exam_closing_must_be_after_opening():
    with pytest.raises(IntegrityError), transaction.atomic():
        Exam.objects.create(
            course=CourseFactory(),
            title="Inválida",
            opens_at=NOW(),
            closes_at=NOW() - timedelta(hours=1),
            duration_minutes=30,
        )


def test_status_draft_when_not_published():
    assert ExamFactory().status() == Exam.Status.DRAFT


def test_status_scheduled_open_and_closed():
    now = NOW()
    scheduled = ExamFactory(
        is_published=True, opens_at=now + timedelta(hours=1), closes_at=now + timedelta(hours=2)
    )
    opened = ExamFactory(
        is_published=True, opens_at=now - timedelta(hours=1), closes_at=now + timedelta(hours=1)
    )
    closed = ExamFactory(
        is_published=True, opens_at=now - timedelta(hours=2), closes_at=now - timedelta(hours=1)
    )
    assert scheduled.status() == Exam.Status.SCHEDULED
    assert opened.status() == Exam.Status.OPEN
    assert closed.status() == Exam.Status.CLOSED


def test_publish_errors_empty_when_exam_is_ready():
    exam = ExamFactory()
    ExamQuestionFactory(exam=exam)
    assert exam.publish_errors() == []


def test_publish_errors_without_questions():
    assert any("al menos una pregunta" in e for e in ExamFactory().publish_errors())


def test_publish_errors_with_archived_question():
    exam = ExamFactory()
    item = ExamQuestionFactory(exam=exam)
    item.question.is_archived = True
    item.question.save()
    assert any("archivadas" in e for e in exam.publish_errors())


def test_publish_errors_when_closing_date_passed():
    now = NOW()
    exam = ExamFactory(opens_at=now - timedelta(days=2), closes_at=now - timedelta(days=1))
    ExamQuestionFactory(exam=exam)
    assert any("cierre" in e for e in exam.publish_errors())


def test_publish_errors_with_archived_course():
    exam = ExamFactory(course=CourseFactory(is_archived=True))
    ExamQuestionFactory(exam=exam)
    assert any("archivado" in e for e in exam.publish_errors())
