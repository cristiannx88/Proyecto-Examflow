from django.utils import timezone
from rest_framework import serializers

from apps.exams.models import Question

from .fields import StudentExamField
from .models import Attempt


def answer_payload(answer):
    return {
        "selected_choice": answer.selected_choice_id,
        "text": answer.text_answer,
        "revision": answer.revision,
        "saved_at": answer.saved_at,
    }


def question_payload(attempt_question):
    """Lo que ve el estudiante durante el intento: nunca respuestas correctas ni explicación."""
    answers = list(attempt_question.answers.all())
    return {
        "id": attempt_question.pk,
        "position": attempt_question.position,
        "type": attempt_question.type,
        "text": attempt_question.text,
        "points": f"{attempt_question.points:.2f}",
        "choices": [
            {"id": choice["id"], "text": choice["text"]} for choice in attempt_question.choices
        ],
        "answer": answer_payload(answers[0]) if answers else None,
    }


class StartAttemptSerializer(serializers.Serializer):
    exam = StudentExamField()


class AttemptSerializer(serializers.ModelSerializer):
    exam = serializers.SerializerMethodField()
    remaining_seconds = serializers.SerializerMethodField()
    server_time = serializers.SerializerMethodField()
    percentage = serializers.SerializerMethodField()
    review_available_at = serializers.SerializerMethodField()

    class Meta:
        model = Attempt
        fields = (
            "id",
            "exam",
            "number",
            "status",
            "started_at",
            "deadline",
            "finished_at",
            "remaining_seconds",
            "server_time",
            "score",
            "max_score",
            "percentage",
            "review_available_at",
        )

    def _now(self):
        return self.context.get("now") or timezone.now()

    def get_exam(self, obj):
        return {"id": obj.exam_id, "title": obj.exam.title}

    def get_remaining_seconds(self, obj):
        # El navegador solo muestra este valor; el servidor decide con `deadline`.
        if obj.status != Attempt.Status.IN_PROGRESS:
            return 0
        return max(0, int((obj.deadline - self._now()).total_seconds()))

    def get_server_time(self, obj):
        return self._now()

    def get_percentage(self, obj):
        if obj.score is None or not obj.max_score:
            return None
        return round(float(obj.score / obj.max_score * 100), 1)

    def get_review_available_at(self, obj):
        # La revisión con respuestas correctas se abre cuando cierra la evaluación.
        if obj.status == Attempt.Status.IN_PROGRESS:
            return None
        return obj.exam.closes_at


class AttemptDetailSerializer(AttemptSerializer):
    questions = serializers.SerializerMethodField()

    class Meta(AttemptSerializer.Meta):
        fields = (*AttemptSerializer.Meta.fields, "questions")

    def get_questions(self, obj):
        return [question_payload(question) for question in obj.questions.all()]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if instance.status != Attempt.Status.IN_PROGRESS:
            data.pop("questions", None)  # terminado: las preguntas ya no se vuelven a enviar
        return data


class AnswerInputSerializer(serializers.Serializer):
    """Entrada del autoguardado. Requiere `context["question"]` (la pregunta del intento)."""

    selected_choice = serializers.IntegerField(allow_null=True, required=False)
    text = serializers.CharField(allow_blank=True, max_length=500, required=False)
    revision = serializers.IntegerField(min_value=1, required=False)

    def validate(self, attrs):
        question = self.context["question"]
        if question.type == Question.Type.SHORT_ANSWER:
            if "selected_choice" in attrs:
                raise serializers.ValidationError(
                    {"selected_choice": ["No aplica a respuesta corta."]}
                )
            if "text" not in attrs:
                raise serializers.ValidationError({"text": ["Este campo es requerido."]})
        else:
            if "text" in attrs:
                raise serializers.ValidationError({"text": ["No aplica a este tipo de pregunta."]})
            if "selected_choice" not in attrs:
                raise serializers.ValidationError(
                    {"selected_choice": ["Este campo es requerido (null para borrar)."]}
                )
            choice = attrs["selected_choice"]
            valid_ids = {item["id"] for item in question.choices}
            if choice is not None and choice not in valid_ids:
                raise serializers.ValidationError(
                    {"selected_choice": ["Alternativa inválida para esta pregunta."]}
                )
        return attrs


def review_question_payload(attempt_question):
    """Revisión de una pregunta de un intento terminado (incluye respuestas correctas)."""
    answers = list(attempt_question.answers.all())
    answer = answers[0] if answers else None
    selected = answer.selected_choice_id if answer else None
    is_short_answer = attempt_question.type == Question.Type.SHORT_ANSWER
    return {
        "id": attempt_question.pk,
        "position": attempt_question.position,
        "type": attempt_question.type,
        "text": attempt_question.text,
        "points": f"{attempt_question.points:.2f}",
        "points_awarded": f"{attempt_question.points_awarded:.2f}",
        "is_correct": attempt_question.is_correct,
        "explanation": attempt_question.explanation,
        "answer": answer_payload(answer) if answer else None,
        "choices": []
        if is_short_answer
        else [
            {
                "id": choice["id"],
                "text": choice["text"],
                "is_correct": choice["is_correct"],
                "selected": choice["id"] == selected,
            }
            for choice in attempt_question.choices
        ],
        "accepted_answers": attempt_question.accepted_answers if is_short_answer else [],
    }


class AttemptReviewSerializer(AttemptSerializer):
    questions = serializers.SerializerMethodField()

    class Meta(AttemptSerializer.Meta):
        fields = (*AttemptSerializer.Meta.fields, "questions")

    def get_questions(self, obj):
        return [review_question_payload(question) for question in obj.questions.all()]
