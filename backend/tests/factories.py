from datetime import timedelta

import factory
from django.utils import timezone
from factory.django import DjangoModelFactory

from apps.accounts.models import User
from apps.courses.models import Course, Enrollment
from apps.exams.models import Choice, Exam, ExamQuestion, Question

DEFAULT_PASSWORD = "ClaveSegura#2026"


class UserFactory(DjangoModelFactory):
    class Meta:
        model = User

    email = factory.Sequence(lambda n: f"user{n}@example.com")
    first_name = "Ana"
    last_name = "Pérez"
    role = User.Role.STUDENT

    @classmethod
    def _create(cls, model_class, *args, **kwargs):
        password = kwargs.pop("password", DEFAULT_PASSWORD)
        return model_class.objects.create_user(password=password, **kwargs)


class TeacherFactory(UserFactory):
    role = User.Role.TEACHER


class AdminFactory(UserFactory):
    role = User.Role.ADMIN


class CourseFactory(DjangoModelFactory):
    class Meta:
        model = Course

    teacher = factory.SubFactory(TeacherFactory)
    name = factory.Sequence(lambda n: f"Curso {n}")
    description = "Descripción del curso"


class EnrollmentFactory(DjangoModelFactory):
    class Meta:
        model = Enrollment

    course = factory.SubFactory(CourseFactory)
    student = factory.SubFactory(UserFactory)


class QuestionFactory(DjangoModelFactory):
    """Por defecto, opción múltiple con 3 alternativas (la primera es la correcta)."""

    class Meta:
        model = Question
        skip_postgeneration_save = True

    course = factory.SubFactory(CourseFactory)
    type = Question.Type.MULTIPLE_CHOICE
    text = factory.Sequence(lambda n: f"Pregunta {n}")

    @factory.post_generation
    def choices(self, create, extracted, **kwargs):
        if not create:
            return
        if self.type == Question.Type.MULTIPLE_CHOICE:
            specs = [("Alternativa A", True), ("Alternativa B", False), ("Alternativa C", False)]
        elif self.type == Question.Type.TRUE_FALSE:
            specs = [("Verdadero", True), ("Falso", False)]
        else:
            specs = []
        for position, (text, is_correct) in enumerate(specs, start=1):
            Choice.objects.create(
                question=self, text=text, is_correct=is_correct, position=position
            )


class TrueFalseQuestionFactory(QuestionFactory):
    type = Question.Type.TRUE_FALSE


class ShortAnswerQuestionFactory(QuestionFactory):
    type = Question.Type.SHORT_ANSWER
    accepted_answers = factory.LazyFunction(lambda: ["fotosíntesis"])


class ExamFactory(DjangoModelFactory):
    class Meta:
        model = Exam

    course = factory.SubFactory(CourseFactory)
    title = factory.Sequence(lambda n: f"Evaluación {n}")
    opens_at = factory.LazyFunction(lambda: timezone.now() + timedelta(hours=1))
    closes_at = factory.LazyFunction(lambda: timezone.now() + timedelta(days=2))
    duration_minutes = 60
    max_attempts = 1


class ExamQuestionFactory(DjangoModelFactory):
    class Meta:
        model = ExamQuestion

    exam = factory.SubFactory(ExamFactory)
    question = factory.SubFactory(QuestionFactory, course=factory.SelfAttribute("..exam.course"))
    points = 1
    position = factory.Sequence(lambda n: n + 1)
