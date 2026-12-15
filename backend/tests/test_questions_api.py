import pytest
from django.urls import reverse

from apps.exams.models import Question
from tests.factories import (
    CourseFactory,
    ExamFactory,
    ExamQuestionFactory,
    QuestionFactory,
    ShortAnswerQuestionFactory,
    TeacherFactory,
    TrueFalseQuestionFactory,
)

pytestmark = pytest.mark.django_db


def list_url():
    return reverse("question-list")


def detail_url(question):
    return reverse("question-detail", kwargs={"pk": question.pk})


def mc_payload(course, **overrides):
    payload = {
        "course": course.id,
        "type": "multiple_choice",
        "text": "¿Capital de Chile?",
        "choices": [
            {"text": "Santiago", "is_correct": True},
            {"text": "Lima", "is_correct": False},
        ],
    }
    payload.update(overrides)
    return payload


@pytest.fixture
def my_course(teacher):
    return CourseFactory(teacher=teacher)


# ---------- crear: opción múltiple ----------
def test_create_multiple_choice(client_for, teacher, my_course):
    response = client_for(teacher).post(list_url(), mc_payload(my_course), format="json")
    assert response.status_code == 201
    question = Question.objects.get()
    assert question.course == my_course
    assert [c["text"] for c in response.data["choices"]] == ["Santiago", "Lima"]
    assert [c["is_correct"] for c in response.data["choices"]] == [True, False]
    assert response.data["is_locked"] is False


@pytest.mark.parametrize("correct_flags", [[False, False], [True, True]])
def test_multiple_choice_needs_exactly_one_correct(client_for, teacher, my_course, correct_flags):
    choices = [{"text": f"Opción {i}", "is_correct": flag} for i, flag in enumerate(correct_flags)]
    response = client_for(teacher).post(
        list_url(), mc_payload(my_course, choices=choices), format="json"
    )
    assert response.status_code == 400
    assert "choices" in response.data


@pytest.mark.parametrize("count", [1, 7])
def test_multiple_choice_needs_between_2_and_6_choices(client_for, teacher, my_course, count):
    choices = [{"text": f"Opción {i}", "is_correct": i == 0} for i in range(count)]
    response = client_for(teacher).post(
        list_url(), mc_payload(my_course, choices=choices), format="json"
    )
    assert response.status_code == 400
    assert "choices" in response.data


def test_multiple_choice_rejects_repeated_choices(client_for, teacher, my_course):
    choices = [
        {"text": "Santiago", "is_correct": True},
        {"text": " santiago ", "is_correct": False},
    ]
    response = client_for(teacher).post(
        list_url(), mc_payload(my_course, choices=choices), format="json"
    )
    assert response.status_code == 400


def test_multiple_choice_rejects_accepted_answers(client_for, teacher, my_course):
    response = client_for(teacher).post(
        list_url(), mc_payload(my_course, accepted_answers=["x"]), format="json"
    )
    assert response.status_code == 400
    assert "accepted_answers" in response.data


# ---------- crear: verdadero/falso ----------
@pytest.mark.parametrize(("answer", "correct_text"), [(True, "Verdadero"), (False, "Falso")])
def test_create_true_false_generates_choices(client_for, teacher, my_course, answer, correct_text):
    payload = {
        "course": my_course.id,
        "type": "true_false",
        "text": "El agua hierve a 100 °C al nivel del mar.",
        "true_false_answer": answer,
    }
    response = client_for(teacher).post(list_url(), payload, format="json")
    assert response.status_code == 201
    assert len(response.data["choices"]) == 2
    correct = [c["text"] for c in response.data["choices"] if c["is_correct"]]
    assert correct == [correct_text]
    assert "true_false_answer" not in response.data


def test_true_false_requires_answer(client_for, teacher, my_course):
    payload = {"course": my_course.id, "type": "true_false", "text": "¿Verdad?"}
    response = client_for(teacher).post(list_url(), payload, format="json")
    assert response.status_code == 400
    assert "true_false_answer" in response.data


def test_true_false_rejects_custom_choices(client_for, teacher, my_course):
    payload = mc_payload(my_course, type="true_false", true_false_answer=True)
    response = client_for(teacher).post(list_url(), payload, format="json")
    assert response.status_code == 400
    assert "choices" in response.data


# ---------- crear: respuesta corta ----------
def test_create_short_answer(client_for, teacher, my_course):
    payload = {
        "course": my_course.id,
        "type": "short_answer",
        "text": "¿Cómo se llama el proceso por el que las plantas producen energía?",
        "accepted_answers": ["fotosíntesis", "la fotosíntesis"],
    }
    response = client_for(teacher).post(list_url(), payload, format="json")
    assert response.status_code == 201
    assert response.data["accepted_answers"] == ["fotosíntesis", "la fotosíntesis"]
    assert response.data["choices"] == []


@pytest.mark.parametrize(
    "answers", [[], ["   "], ["Fotosíntesis", "fotosintesis"], [f"r{i}" for i in range(11)]]
)
def test_short_answer_validates_accepted_answers(client_for, teacher, my_course, answers):
    payload = {
        "course": my_course.id,
        "type": "short_answer",
        "text": "Pregunta",
        "accepted_answers": answers,
    }
    response = client_for(teacher).post(list_url(), payload, format="json")
    assert response.status_code == 400


def test_short_answer_rejects_choices(client_for, teacher, my_course):
    payload = mc_payload(my_course, type="short_answer", accepted_answers=["x"])
    response = client_for(teacher).post(list_url(), payload, format="json")
    assert response.status_code == 400
    assert "choices" in response.data


# ---------- crear: reglas generales ----------
def test_invalid_type(client_for, teacher, my_course):
    response = client_for(teacher).post(
        list_url(), mc_payload(my_course, type="ensayo"), format="json"
    )
    assert response.status_code == 400
    assert "type" in response.data


def test_cannot_create_in_another_teachers_course(client_for, teacher):
    foreign = CourseFactory()
    response = client_for(teacher).post(list_url(), mc_payload(foreign), format="json")
    assert response.status_code == 400
    assert "course" in response.data
    assert Question.objects.count() == 0


def test_student_admin_and_anonymous_cannot_use_bank(client_for, api_client, student, admin_user):
    assert client_for(student).get(list_url()).status_code == 403
    assert client_for(admin_user).get(list_url()).status_code == 403
    assert api_client.get(list_url()).status_code == 401


# ---------- listar / filtrar ----------
def test_list_only_own_questions(client_for, teacher, my_course):
    mine = QuestionFactory(course=my_course)
    QuestionFactory()  # de otro profesor
    response = client_for(teacher).get(list_url())
    assert [q["id"] for q in response.data["results"]] == [mine.id]


def test_list_filters(client_for, teacher, my_course):
    other_course = CourseFactory(teacher=teacher)
    mc = QuestionFactory(course=my_course, text="Sobre células")
    tf = TrueFalseQuestionFactory(course=my_course, text="Sobre átomos")
    archived = QuestionFactory(course=my_course, is_archived=True)
    elsewhere = QuestionFactory(course=other_course)
    client = client_for(teacher)

    def ids(**params):
        response = client.get(list_url(), params)
        assert response.status_code == 200
        return {q["id"] for q in response.data["results"]}

    assert ids(course=my_course.id) == {mc.id, tf.id, archived.id}
    assert ids(course=other_course.id) == {elsewhere.id}
    assert ids(course=my_course.id, type="true_false") == {tf.id}
    assert ids(course=my_course.id, is_archived="true") == {archived.id}
    assert ids(course=my_course.id, is_archived="false") == {mc.id, tf.id}
    assert ids(q="células") == {mc.id}


def test_list_invalid_course_param(client_for, teacher):
    assert client_for(teacher).get(list_url(), {"course": "abc"}).status_code == 400


def test_list_has_no_n_plus_one(client_for, teacher, my_course, django_assert_max_num_queries):
    for _ in range(6):
        QuestionFactory(course=my_course)
    with django_assert_max_num_queries(7):
        response = client_for(teacher).get(list_url())
    assert response.status_code == 200
    assert len(response.data["results"]) == 6


# ---------- detalle ----------
def test_other_teacher_gets_404(client_for):
    question = QuestionFactory()
    assert client_for(TeacherFactory()).get(detail_url(question)).status_code == 404


def test_owner_sees_correct_answers(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course)
    response = client_for(teacher).get(detail_url(question))
    assert response.status_code == 200
    assert any(c["is_correct"] for c in response.data["choices"])


# ---------- editar ----------
def test_patch_text_does_not_require_choices(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course)
    response = client_for(teacher).patch(detail_url(question), {"text": "Nuevo"}, format="json")
    assert response.status_code == 200
    question.refresh_from_db()
    assert question.text == "Nuevo"
    assert question.choices.count() == 3


def test_patch_replaces_choices(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course)
    choices = [{"text": "Sí", "is_correct": False}, {"text": "No", "is_correct": True}]
    response = client_for(teacher).patch(detail_url(question), {"choices": choices}, format="json")
    assert response.status_code == 200
    assert [c["text"] for c in response.data["choices"]] == ["Sí", "No"]
    assert question.choices.count() == 2


def test_patch_invalid_choices_keeps_old_ones(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course)
    bad = [{"text": "Sí", "is_correct": True}, {"text": "No", "is_correct": True}]
    response = client_for(teacher).patch(detail_url(question), {"choices": bad}, format="json")
    assert response.status_code == 400
    assert question.choices.count() == 3


def test_patch_flips_true_false_answer(client_for, teacher, my_course):
    question = TrueFalseQuestionFactory(course=my_course)  # Verdadero es la correcta
    response = client_for(teacher).patch(
        detail_url(question), {"true_false_answer": False}, format="json"
    )
    assert response.status_code == 200
    correct = [c["text"] for c in response.data["choices"] if c["is_correct"]]
    assert correct == ["Falso"]


def test_patch_short_answer_accepted_answers(client_for, teacher, my_course):
    question = ShortAnswerQuestionFactory(course=my_course)
    response = client_for(teacher).patch(
        detail_url(question), {"accepted_answers": ["clorofila", "Clorofila a"]}, format="json"
    )
    assert response.status_code == 200
    question.refresh_from_db()
    assert question.accepted_answers == ["clorofila", "Clorofila a"]


def test_cannot_change_type(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course)
    response = client_for(teacher).patch(
        detail_url(question), {"type": "short_answer"}, format="json"
    )
    assert response.status_code == 400
    assert "type" in response.data


def test_cannot_move_question_to_another_course(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course)
    second = CourseFactory(teacher=teacher)
    response = client_for(teacher).patch(detail_url(question), {"course": second.id}, format="json")
    assert response.status_code == 400
    assert "course" in response.data


def test_other_teacher_cannot_update(client_for):
    question = QuestionFactory(text="Original")
    response = client_for(TeacherFactory()).patch(
        detail_url(question), {"text": "Hackeada"}, format="json"
    )
    assert response.status_code == 404
    question.refresh_from_db()
    assert question.text == "Original"


def test_archive_question(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course)
    response = client_for(teacher).patch(detail_url(question), {"is_archived": True}, format="json")
    assert response.status_code == 200
    question.refresh_from_db()
    assert question.is_archived


# ---------- bloqueo por evaluación publicada ----------
def test_question_in_draft_exam_is_editable(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course)
    ExamQuestionFactory(exam=ExamFactory(course=my_course), question=question)
    response = client_for(teacher).patch(detail_url(question), {"text": "Cambio"}, format="json")
    assert response.status_code == 200


def test_question_in_published_exam_is_locked_but_archivable(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course, text="Original")
    exam = ExamFactory(course=my_course, is_published=True)
    ExamQuestionFactory(exam=exam, question=question)
    client = client_for(teacher)

    assert client.get(detail_url(question)).data["is_locked"] is True

    response = client.patch(detail_url(question), {"text": "Cambio"}, format="json")
    assert response.status_code == 400
    question.refresh_from_db()
    assert question.text == "Original"

    response = client.patch(detail_url(question), {"is_archived": True}, format="json")
    assert response.status_code == 200


# ---------- eliminar ----------
def test_delete_unused_question(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course)
    assert client_for(teacher).delete(detail_url(question)).status_code == 204
    assert not Question.objects.filter(pk=question.pk).exists()


def test_cannot_delete_question_used_in_exam(client_for, teacher, my_course):
    question = QuestionFactory(course=my_course)
    ExamQuestionFactory(exam=ExamFactory(course=my_course), question=question)
    response = client_for(teacher).delete(detail_url(question))
    assert response.status_code == 400
    assert Question.objects.filter(pk=question.pk).exists()
