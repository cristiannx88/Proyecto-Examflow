from decimal import Decimal

from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import F, Q
from django.utils import timezone

from apps.courses.models import Course


class Question(models.Model):
    class Type(models.TextChoices):
        MULTIPLE_CHOICE = "multiple_choice", "Opción múltiple"
        TRUE_FALSE = "true_false", "Verdadero/Falso"
        SHORT_ANSWER = "short_answer", "Respuesta corta"

    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="questions")
    type = models.CharField(max_length=20, choices=Type.choices)
    text = models.TextField()
    explanation = models.TextField(blank=True)
    # Solo para respuesta corta: lista de respuestas válidas (se comparan normalizadas).
    accepted_answers = models.JSONField(default=list, blank=True)
    is_archived = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return self.text[:60]

    def is_in_published_exam(self):
        return self.exam_questions.filter(exam__is_published=True).exists()


class Choice(models.Model):
    """Alternativa de una pregunta de opción múltiple o verdadero/falso."""

    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name="choices")
    text = models.CharField(max_length=300)
    is_correct = models.BooleanField(default=False)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]
        constraints = [
            # A lo sumo una alternativa correcta por pregunta, garantizado por la base de datos.
            models.UniqueConstraint(
                fields=["question"],
                condition=Q(is_correct=True),
                name="one_correct_choice_per_question",
            ),
        ]

    def __str__(self):
        return self.text


class Exam(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft", "Borrador"
        SCHEDULED = "scheduled", "Programada"
        OPEN = "open", "Abierta"
        CLOSED = "closed", "Cerrada"

    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="exams")
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    opens_at = models.DateTimeField()
    closes_at = models.DateTimeField()
    duration_minutes = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(600)]
    )
    max_attempts = models.PositiveSmallIntegerField(
        default=1, validators=[MinValueValidator(1), MaxValueValidator(10)]
    )
    is_published = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    questions = models.ManyToManyField(Question, through="ExamQuestion", related_name="exams")

    class Meta:
        ordering = ["-opens_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(closes_at__gt=F("opens_at")), name="exam_closes_after_opens"
            ),
        ]

    def __str__(self):
        return self.title

    def status(self, now=None):
        if not self.is_published:
            return self.Status.DRAFT
        now = now or timezone.now()
        if now < self.opens_at:
            return self.Status.SCHEDULED
        if now <= self.closes_at:
            return self.Status.OPEN
        return self.Status.CLOSED

    def publish_errors(self, now=None):
        """Motivos por los que la evaluación todavía no se puede publicar."""
        now = now or timezone.now()
        errors = []
        exam_questions = list(self.exam_questions.select_related("question"))
        if not exam_questions:
            errors.append("La evaluación debe tener al menos una pregunta.")
        if any(item.question.is_archived for item in exam_questions):
            errors.append("La evaluación incluye preguntas archivadas.")
        if self.closes_at <= now:
            errors.append("La fecha de cierre ya pasó.")
        if self.course.is_archived:
            errors.append("El curso está archivado.")
        return errors


class ExamQuestion(models.Model):
    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name="exam_questions")
    # RESTRICT: no se puede borrar una pregunta usada, pero sí junto con todo su curso.
    question = models.ForeignKey(Question, on_delete=models.RESTRICT, related_name="exam_questions")
    points = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        default=Decimal("1.00"),
        validators=[MinValueValidator(Decimal("0.01"))],
    )
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]
        constraints = [
            models.UniqueConstraint(fields=["exam", "question"], name="unique_question_per_exam"),
        ]

    def __str__(self):
        return f"{self.exam} · {self.question}"
