"""Reglas de negocio de los intentos. El reloj del servidor es la única fuente de verdad."""

from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone

from apps.exams.models import Question

from .exceptions import AttemptNotAllowed
from .grading import grade_attempt
from .models import Answer, Attempt, AttemptQuestion


def grace_period():
    """Tolerancia para respuestas que el navegador envió justo antes de terminar el tiempo."""
    return timedelta(seconds=settings.ATTEMPT_GRACE_SECONDS)


def compute_deadline(started_at, exam):
    return min(started_at + timedelta(minutes=exam.duration_minutes), exam.closes_at)


def is_overdue(attempt, now):
    return now > attempt.deadline + grace_period()


def _finish(attempt, status, finished_at):
    attempt.status = status
    attempt.finished_at = finished_at
    attempt.save(update_fields=["status", "finished_at"])
    grade_attempt(attempt)  # se califica en la misma transacción que el cierre


_SYNCED_FIELDS = ("status", "finished_at", "score", "max_score")


def _sync(target, source):
    """Copia al objeto en memoria el estado que quedó guardado en la base de datos."""
    for field in _SYNCED_FIELDS:
        setattr(target, field, getattr(source, field))


def expire_if_due(attempt, now=None):
    """Cierra como "vencido" un intento en curso cuyo plazo (más tolerancia) ya pasó.

    Cierre perezoso: no hay tareas en segundo plano; se aplica cuando alguien consulta,
    responde o envía el intento. Devuelve True si lo cerró.
    """
    now = now or timezone.now()
    if attempt.status != Attempt.Status.IN_PROGRESS or not is_overdue(attempt, now):
        return False
    with transaction.atomic():
        locked = Attempt.objects.select_for_update().get(pk=attempt.pk)
        if locked.status != Attempt.Status.IN_PROGRESS:  # otro proceso lo cerró primero
            _sync(attempt, locked)
            return False
        _finish(locked, Attempt.Status.EXPIRED, locked.deadline)
    _sync(attempt, locked)
    return True


def close_expired_attempts(now=None):
    """Cierra todos los intentos vencidos (para el comando de mantenimiento y los reportes)."""
    now = now or timezone.now()
    overdue = Attempt.objects.filter(
        status=Attempt.Status.IN_PROGRESS, deadline__lt=now - grace_period()
    )
    return sum(1 for attempt in overdue if expire_if_due(attempt, now))


# ---------- iniciar ----------
def _start_error(exam, now):
    if not exam.is_published:
        return AttemptNotAllowed("exam_not_available", "La evaluación no está disponible.")
    if exam.course.is_archived:
        return AttemptNotAllowed("course_archived", "El curso está archivado.")
    if now < exam.opens_at:
        return AttemptNotAllowed("exam_not_open", "La evaluación aún no está abierta.")
    if now >= exam.closes_at:
        return AttemptNotAllowed("exam_closed", "La evaluación ya cerró.")
    return None


def _create_attempt(exam, student, number, now):
    attempt = Attempt.objects.create(
        exam=exam,
        student=student,
        number=number,
        started_at=now,
        deadline=compute_deadline(now, exam),
    )
    snapshots = []
    items = exam.exam_questions.select_related("question").prefetch_related("question__choices")
    for item in items:
        question = item.question
        snapshots.append(
            AttemptQuestion(
                attempt=attempt,
                question=question,
                position=item.position,
                points=item.points,
                type=question.type,
                text=question.text,
                explanation=question.explanation,
                choices=[
                    {"id": choice.pk, "text": choice.text, "is_correct": choice.is_correct}
                    for choice in question.choices.all()
                ],
                accepted_answers=list(question.accepted_answers),
            )
        )
    AttemptQuestion.objects.bulk_create(snapshots)
    return attempt


def start_attempt(*, exam, student, now=None):
    """Inicia un intento o retoma el que está en curso. Devuelve (intento, creado)."""
    now = now or timezone.now()
    with transaction.atomic():
        # Bloquea la fila del estudiante: dos "iniciar" simultáneos del mismo estudiante
        # se ejecutan uno tras otro, así que no se puede superar el límite de intentos.
        get_user_model().objects.select_for_update().get(pk=student.pk)

        attempts = Attempt.objects.filter(exam=exam, student=student)
        for stale in attempts.filter(status=Attempt.Status.IN_PROGRESS):
            expire_if_due(stale, now)

        active = attempts.filter(status=Attempt.Status.IN_PROGRESS).first()
        if active is not None:
            return active, False

        error = _start_error(exam, now)
        used = attempts.count()
        if error is None and used >= exam.max_attempts:
            error = AttemptNotAllowed(
                "attempts_exhausted", "Ya usaste todos los intentos de esta evaluación."
            )
        if error is None:
            return _create_attempt(exam, student, used + 1, now), True
    raise error  # fuera del bloque atómico, para conservar los cierres perezosos


# ---------- responder ----------
def _writable_error(attempt, now):
    if attempt.status != Attempt.Status.IN_PROGRESS:
        return AttemptNotAllowed("attempt_finished", "El intento ya fue finalizado.")
    if expire_if_due(attempt, now):
        return AttemptNotAllowed("time_expired", "El tiempo del intento terminó.")
    return None


def save_answer(*, attempt, question, data, now=None):
    """Guarda (o reemplaza) la respuesta de una pregunta. Devuelve (respuesta, aplicada).

    Es idempotente: repetir la misma petición deja el mismo resultado.
    """
    assert question.attempt_id == attempt.pk
    now = now or timezone.now()
    with transaction.atomic():
        locked = Attempt.objects.select_for_update().get(pk=attempt.pk)
        error = _writable_error(locked, now)
        if error is None:
            answer, _ = Answer.objects.get_or_create(attempt_question=question)
            revision = data.get("revision")
            if revision is not None and revision <= answer.revision:
                return answer, False  # petición atrasada: ya hay algo más nuevo guardado
            if question.type == Question.Type.SHORT_ANSWER:
                answer.text_answer = data["text"]
            else:
                answer.selected_choice_id = data["selected_choice"]
            if revision is not None:
                answer.revision = revision
            answer.save()
            return answer, True
    raise error


# ---------- enviar ----------
def submit_attempt(*, attempt, now=None):
    """Finaliza el intento. Idempotente: reenviar un intento ya cerrado no es un error."""
    now = now or timezone.now()
    with transaction.atomic():
        locked = Attempt.objects.select_for_update().get(pk=attempt.pk)
        if locked.status == Attempt.Status.IN_PROGRESS and not expire_if_due(locked, now):
            _finish(locked, Attempt.Status.SUBMITTED, min(now, locked.deadline))
    return locked
