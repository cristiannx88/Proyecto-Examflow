from apps.attempts import services
from tests.factories import EnrollmentFactory, UserFactory

ALL = ("multiple_choice", "true_false", "short_answer")


def enroll(exam, **user_fields):
    student = UserFactory(**user_fields)
    EnrollmentFactory(course=exam.course, student=student)
    return student


def take(exam, student, correct=ALL, submit=True):
    """Rinde la evaluación: responde bien los tipos en `correct` y mal el resto.

    Cada pregunta vale 2 puntos (la evaluación tiene 3): el máximo es 6.
    """
    attempt, _ = services.start_attempt(exam=exam, student=student)
    for question in attempt.questions.all():
        ok = question.type in correct
        if question.type == "short_answer":
            data = {"text": "fotosíntesis" if ok else "otra cosa"}
        else:
            data = {"selected_choice": question.choices[0 if ok else 1]["id"]}
        services.save_answer(attempt=attempt, question=question, data=data)
    if submit:
        return services.submit_attempt(attempt=attempt)
    return attempt
