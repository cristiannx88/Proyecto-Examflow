"""Calificación automática. Siempre se califica contra la copia (snapshot) del intento."""

from decimal import Decimal

from apps.exams.models import Question
from apps.exams.text import normalize_answer

from .models import AttemptQuestion


def is_answer_correct(
    *, question_type, choices, accepted_answers, selected_choice_id=None, text=""
):
    """Decide si una respuesta es correcta. Sin crédito parcial ni puntaje negativo."""
    if question_type == Question.Type.SHORT_ANSWER:
        given = normalize_answer(text or "")
        return bool(given) and given in {normalize_answer(answer) for answer in accepted_answers}
    if selected_choice_id is None:
        return False
    return any(choice["id"] == selected_choice_id and choice["is_correct"] for choice in choices)


def grade_attempt(attempt):
    """Califica (o recalifica) un intento y guarda el resultado. Es idempotente."""
    questions = list(attempt.questions.prefetch_related("answers"))
    score = Decimal("0")
    max_score = Decimal("0")
    for question in questions:
        answers = list(question.answers.all())
        answer = answers[0] if answers else None
        correct = is_answer_correct(
            question_type=question.type,
            choices=question.choices,
            accepted_answers=question.accepted_answers,
            selected_choice_id=answer.selected_choice_id if answer else None,
            text=answer.text_answer if answer else "",
        )
        question.is_correct = correct
        question.points_awarded = question.points if correct else Decimal("0")
        score += question.points_awarded
        max_score += question.points
    AttemptQuestion.objects.bulk_update(questions, ["is_correct", "points_awarded"])
    attempt.score = score
    attempt.max_score = max_score
    attempt.save(update_fields=["score", "max_score"])
    return attempt
