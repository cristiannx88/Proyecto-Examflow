from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.exams.models import Exam, Question


class Attempt(models.Model):
    class Status(models.TextChoices):
        IN_PROGRESS = "in_progress", "En curso"
        SUBMITTED = "submitted", "Enviado"
        EXPIRED = "expired", "Tiempo agotado"

    # PROTECT: las notas históricas no se pierden por borrar una evaluación o un usuario.
    exam = models.ForeignKey(Exam, on_delete=models.PROTECT, related_name="attempts")
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="attempts"
    )
    number = models.PositiveSmallIntegerField()
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.IN_PROGRESS)
    started_at = models.DateTimeField(default=timezone.now)
    # Fijado por el servidor al iniciar: min(inicio + duración, cierre de la evaluación).
    deadline = models.DateTimeField()
    finished_at = models.DateTimeField(null=True, blank=True)
    # Se calculan al cerrar el intento (envío o tiempo agotado); nulos mientras está en curso.
    score = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    max_score = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)

    class Meta:
        ordering = ["-started_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["exam", "student", "number"], name="unique_attempt_number"
            ),
            # Un solo intento en curso por estudiante y evaluación.
            models.UniqueConstraint(
                fields=["exam", "student"],
                condition=Q(status="in_progress"),
                name="one_active_attempt_per_student",
            ),
            # "En curso" <=> todavía sin fecha de término.
            models.CheckConstraint(
                condition=(
                    Q(status="in_progress", finished_at__isnull=True)
                    | (~Q(status="in_progress") & Q(finished_at__isnull=False))
                ),
                name="attempt_finished_at_matches_status",
            ),
        ]

    def __str__(self):
        return f"{self.student} · {self.exam} · intento {self.number}"


class AttemptQuestion(models.Model):
    """Copia (snapshot) de una pregunta tal como la vio el estudiante al iniciar el intento.

    Calificar contra esta copia, y no contra el banco, hace que editar o archivar preguntas
    después no cambie las notas históricas.
    """

    attempt = models.ForeignKey(Attempt, on_delete=models.CASCADE, related_name="questions")
    question = models.ForeignKey(
        Question, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    position = models.PositiveSmallIntegerField()
    points = models.DecimalField(max_digits=6, decimal_places=2)
    type = models.CharField(max_length=20, choices=Question.Type.choices)
    text = models.TextField()
    explanation = models.TextField(blank=True)
    # [{"id": <id original de la alternativa>, "text": "...", "is_correct": bool}]
    choices = models.JSONField(default=list, blank=True)
    accepted_answers = models.JSONField(default=list, blank=True)
    # Resultado de la calificación (nulo hasta que el intento se cierra).
    is_correct = models.BooleanField(null=True, blank=True)
    points_awarded = models.DecimalField(max_digits=6, decimal_places=2, default=Decimal("0"))

    class Meta:
        ordering = ["position", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["attempt", "position"], name="unique_position_per_attempt"
            ),
        ]

    def __str__(self):
        return f"{self.attempt_id}#{self.position}"


class Answer(models.Model):
    attempt_question = models.ForeignKey(
        AttemptQuestion, on_delete=models.CASCADE, related_name="answers"
    )
    # Id de la alternativa dentro del snapshot (opción múltiple y verdadero/falso).
    selected_choice_id = models.PositiveBigIntegerField(null=True, blank=True)
    # Respuesta corta.
    text_answer = models.CharField(max_length=500, blank=True)
    # Contador que envía el cliente para que una petición atrasada no pise a una más nueva.
    revision = models.PositiveIntegerField(default=0)
    saved_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["attempt_question"], name="one_answer_per_question"),
        ]

    def __str__(self):
        return f"Respuesta a {self.attempt_question_id}"
