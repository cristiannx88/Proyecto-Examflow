from datetime import timedelta

import factory
from django.utils import timezone
from factory.django import DjangoModelFactory

from apps.attempts.models import Attempt
from tests.factories import (
    EnrollmentFactory,
    ExamFactory,
    ExamQuestionFactory,
    QuestionFactory,
    ShortAnswerQuestionFactory,
    TrueFalseQuestionFactory,
    UserFactory,
)


class AttemptFactory(DjangoModelFactory):
    class Meta:
        model = Attempt

    exam = factory.SubFactory(ExamFactory, is_published=True)
    student = factory.SubFactory(UserFactory)
    number = factory.Sequence(lambda n: n + 1)
    started_at = factory.LazyFunction(timezone.now)
    deadline = factory.LazyAttribute(
        lambda o: o.started_at + timedelta(minutes=o.exam.duration_minutes)
    )


def make_open_exam(student=None, **exam_kwargs):
    """Evaluación publicada y abierta, con 3 preguntas (opción múltiple, V/F y respuesta corta).

    Si se pasa `student`, queda inscrito en el curso.
    """
    now = timezone.now()
    fields = {
        "is_published": True,
        "opens_at": now - timedelta(hours=1),
        "closes_at": now + timedelta(days=1),
    }
    fields.update(exam_kwargs)
    exam = ExamFactory(**fields)
    if student is not None:
        EnrollmentFactory(course=exam.course, student=student)
    for position, factory_class in enumerate(
        [QuestionFactory, TrueFalseQuestionFactory, ShortAnswerQuestionFactory], start=1
    ):
        ExamQuestionFactory(
            exam=exam,
            question=factory_class(course=exam.course),
            points=2,
            position=position,
        )
    return exam
