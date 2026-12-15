"""Consultas de solo lectura para los reportes del profesor.

Política de nota: cuando un estudiante tiene varios intentos, cuenta la nota MÁS ALTA
(en empate, el primer intento que la logró).

Todas las funciones hacen un número constante de consultas, sin importar cuántos
estudiantes o evaluaciones haya.
"""

from collections import defaultdict
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from statistics import mean, median

from django.contrib.auth import get_user_model
from django.db.models import Count, Q, Sum
from django.utils import timezone

from apps.attempts.models import Attempt, AttemptQuestion
from apps.attempts.services import expire_if_due, grace_period
from apps.courses.models import Enrollment
from apps.exams.models import ExamQuestion

TWO_PLACES = Decimal("0.01")
COMPLETED = "completed"
IN_PROGRESS = "in_progress"
NOT_STARTED = "not_started"


def _money(value):
    return f"{value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP):.2f}"


def _percent(part, total):
    return round(float(part / total * 100), 1) if total else None


@dataclass
class Result:
    """Resultado de un estudiante en una evaluación."""

    exam_id: int
    status: str
    attempts_used: int
    best: Attempt | None
    max_score: Decimal

    @property
    def raw_percentage(self):
        if self.best is None or not self.best.max_score:
            return None
        return float(self.best.score / self.best.max_score * 100)

    def as_dict(self):
        best = self.best
        return {
            "exam": self.exam_id,
            "status": self.status,
            "attempts_used": self.attempts_used,
            "best_attempt": best.pk if best else None,
            "best_score": _money(best.score) if best else None,
            "max_score": _money(self.max_score),
            "best_percentage": _percent(best.score, best.max_score) if best else None,
        }


def _close_overdue(exams):
    """Cierra los intentos vencidos antes de reportar (cierre perezoso)."""
    now = timezone.now()
    overdue = Attempt.objects.filter(
        exam__in=exams,
        status=Attempt.Status.IN_PROGRESS,
        deadline__lt=now - grace_period(),
    )
    for attempt in overdue:
        expire_if_due(attempt, now)


def _max_scores(exams):
    rows = (
        ExamQuestion.objects.filter(exam__in=exams)
        .values("exam_id")
        .annotate(total=Sum("points"))
        .order_by()
    )
    totals = {row["exam_id"]: row["total"] for row in rows}
    return {exam.pk: totals.get(exam.pk, Decimal("0")) for exam in exams}


def _collect(course, exams):
    """Estudiantes (inscritos o con intentos) e intentos agrupados por (estudiante, evaluación)."""
    _close_overdue(exams)
    attempts = list(Attempt.objects.filter(exam__in=exams))
    enrolled_ids = set(
        Enrollment.objects.filter(course=course).values_list("student_id", flat=True)
    )
    # Un estudiante que dejó el curso conserva sus notas: se incluye si tiene intentos.
    student_ids = enrolled_ids | {attempt.student_id for attempt in attempts}
    students = list(
        get_user_model()
        .objects.filter(pk__in=student_ids)
        .order_by("last_name", "first_name", "id")
    )
    by_pair = defaultdict(list)
    for attempt in sorted(attempts, key=lambda item: item.number):
        by_pair[(attempt.student_id, attempt.exam_id)].append(attempt)
    return students, enrolled_ids, by_pair


def _best_attempt(attempts):
    finished = [
        attempt
        for attempt in attempts
        if attempt.status != Attempt.Status.IN_PROGRESS and attempt.score is not None
    ]
    if not finished:
        return None
    return max(finished, key=lambda attempt: (attempt.score, -attempt.number))


def _result(exam_id, max_score, attempts):
    best = _best_attempt(attempts)
    if best is not None:
        status = COMPLETED
    elif any(attempt.status == Attempt.Status.IN_PROGRESS for attempt in attempts):
        status = IN_PROGRESS
    else:
        status = NOT_STARTED
    return Result(exam_id, status, len(attempts), best, max_score)


def _student(user, enrolled_ids):
    return {
        "id": user.pk,
        "email": user.email,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "enrolled": user.pk in enrolled_ids,
    }


def _mean_percentage(results):
    values = [r.raw_percentage for r in results if r.raw_percentage is not None]
    return round(mean(values), 1) if values else None


def _summary(results, enrolled_count):
    completed = [r for r in results if r.status == COMPLETED]
    percentages = [r.raw_percentage for r in completed if r.raw_percentage is not None]
    average_score = None
    if completed:
        total = sum((r.best.score for r in completed), Decimal("0"))
        average_score = _money(total / len(completed))
    return {
        "students": len(results),
        "enrolled": enrolled_count,
        "completed": len(completed),
        "in_progress": sum(1 for r in results if r.status == IN_PROGRESS),
        "not_started": sum(1 for r in results if r.status == NOT_STARTED),
        "average_score": average_score,
        "average_percentage": round(mean(percentages), 1) if percentages else None,
        "highest_percentage": round(max(percentages), 1) if percentages else None,
        "lowest_percentage": round(min(percentages), 1) if percentages else None,
        "median_percentage": round(median(percentages), 1) if percentages else None,
    }


def question_stats(exam):
    """Porcentaje de acierto por pregunta, sobre todos los intentos terminados."""
    finished = AttemptQuestion.objects.filter(attempt__exam=exam).exclude(
        attempt__status=Attempt.Status.IN_PROGRESS
    )
    rows = (
        finished.values("question_id")
        .annotate(total=Count("id"), correct=Count("id", filter=Q(is_correct=True)))
        .order_by()
    )
    stats = {row["question_id"]: row for row in rows}

    result = []
    for item in exam.exam_questions.select_related("question").order_by("position", "id"):
        row = stats.get(item.question_id, {"total": 0, "correct": 0})
        result.append(
            {
                "position": item.position,
                "question": item.question_id,
                "type": item.question.type,
                "text": item.question.text,
                "points": _money(item.points),
                "attempts": row["total"],
                "correct": row["correct"],
                "correct_rate": _percent(row["correct"], row["total"]),
            }
        )
    return result


def _exam_header(exam, max_score):
    return {
        "id": exam.pk,
        "title": exam.title,
        "course": exam.course_id,
        "is_published": exam.is_published,
        "opens_at": exam.opens_at,
        "closes_at": exam.closes_at,
        "max_score": _money(max_score),
    }


def exam_report(exam):
    max_score = _max_scores([exam])[exam.pk]
    students, enrolled_ids, by_pair = _collect(exam.course, [exam])
    results = [_result(exam.pk, max_score, by_pair[(s.pk, exam.pk)]) for s in students]
    return {
        "exam": _exam_header(exam, max_score),
        "summary": _summary(results, len(enrolled_ids)),
        "students": [
            {"student": _student(s, enrolled_ids), **r.as_dict()}
            for s, r in zip(students, results, strict=True)
        ],
        "questions": question_stats(exam),
    }


def course_gradebook(course):
    """Libro de calificaciones: estudiantes x evaluaciones publicadas del curso."""
    exams = list(course.exams.filter(is_published=True).order_by("opens_at", "id"))
    max_scores = _max_scores(exams)
    students, enrolled_ids, by_pair = _collect(course, exams)

    rows = []
    results_by_exam = defaultdict(list)
    for student in students:
        results = [
            _result(exam.pk, max_scores[exam.pk], by_pair[(student.pk, exam.pk)]) for exam in exams
        ]
        for exam, result in zip(exams, results, strict=True):
            results_by_exam[exam.pk].append(result)
        completed = [r for r in results if r.status == COMPLETED]
        rows.append(
            {
                "student": _student(student, enrolled_ids),
                "results": [r.as_dict() for r in results],
                "exams_completed": len(completed),
                # Promedio de las evaluaciones rendidas (las no rendidas no cuentan como 0).
                "average_percentage": _mean_percentage(completed),
            }
        )

    return {
        "course": {"id": course.pk, "name": course.name},
        "exams": [_exam_header(exam, max_scores[exam.pk]) for exam in exams],
        "students": rows,
        "exam_averages": [
            {
                "exam": exam.pk,
                "average_percentage": _mean_percentage(
                    [r for r in results_by_exam[exam.pk] if r.status == COMPLETED]
                ),
            }
            for exam in exams
        ],
    }
