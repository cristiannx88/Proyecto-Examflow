from django.db import transaction
from rest_framework import serializers

from apps.courses.fields import TeacherCourseField

from .models import Choice, Question
from .text import normalize_answer

MIN_CHOICES = 2
MAX_CHOICES = 6
MAX_ACCEPTED_ANSWERS = 10
TRUE_LABEL = "Verdadero"
FALSE_LABEL = "Falso"


class ChoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Choice
        fields = ("id", "text", "is_correct")
        read_only_fields = ("id",)


class QuestionSerializer(serializers.ModelSerializer):
    course = TeacherCourseField()
    choices = ChoiceSerializer(many=True, required=False)
    accepted_answers = serializers.ListField(
        child=serializers.CharField(max_length=200), required=False
    )
    # Solo escritura: en verdadero/falso el servidor genera las dos alternativas.
    true_false_answer = serializers.BooleanField(write_only=True, required=False)
    is_locked = serializers.SerializerMethodField()

    class Meta:
        model = Question
        fields = (
            "id",
            "course",
            "type",
            "text",
            "explanation",
            "choices",
            "accepted_answers",
            "true_false_answer",
            "is_archived",
            "is_locked",
            "created_at",
        )
        read_only_fields = ("id", "created_at")

    # ---------- lectura ----------
    def get_is_locked(self, obj):
        return self._is_locked(obj)

    @staticmethod
    def _is_locked(question):
        # La vista anota el valor para no hacer una consulta por pregunta.
        annotated = getattr(question, "in_published_exam", None)
        return annotated if annotated is not None else question.is_in_published_exam()

    # ---------- validación ----------
    def validate_course(self, course):
        if self.instance is not None and course.pk != self.instance.course_id:
            raise serializers.ValidationError("No se puede cambiar el curso de una pregunta.")
        return course

    def validate_type(self, value):
        if self.instance is not None and value != self.instance.type:
            raise serializers.ValidationError("No se puede cambiar el tipo de una pregunta.")
        return value

    def validate(self, attrs):
        instance = self.instance
        if instance is not None and self._is_locked(instance) and set(attrs) - {"is_archived"}:
            raise serializers.ValidationError(
                "La pregunta forma parte de una evaluación publicada: solo puede archivarse."
            )

        question_type = instance.type if instance else attrs["type"]
        creating = instance is None
        if question_type == Question.Type.MULTIPLE_CHOICE:
            self._validate_multiple_choice(attrs, creating)
        elif question_type == Question.Type.TRUE_FALSE:
            self._validate_true_false(attrs, creating)
        else:
            self._validate_short_answer(attrs, creating)
        return attrs

    @staticmethod
    def _not_applicable(field):
        return serializers.ValidationError({field: ["No aplica a este tipo de pregunta."]})

    def _validate_multiple_choice(self, attrs, creating):
        if attrs.get("accepted_answers"):
            raise self._not_applicable("accepted_answers")
        if "true_false_answer" in attrs:
            raise self._not_applicable("true_false_answer")
        if not (creating or "choices" in attrs):
            return

        choices = attrs.get("choices", [])
        if not MIN_CHOICES <= len(choices) <= MAX_CHOICES:
            raise serializers.ValidationError(
                {
                    "choices": [
                        f"Debe haber entre {MIN_CHOICES} y {MAX_CHOICES} alternativas.",
                    ]
                }
            )
        if sum(1 for choice in choices if choice.get("is_correct", False)) != 1:
            raise serializers.ValidationError(
                {"choices": ["Debe haber exactamente una alternativa correcta."]}
            )
        texts = [normalize_answer(choice["text"]) for choice in choices]
        if len(set(texts)) != len(texts):
            raise serializers.ValidationError(
                {"choices": ["Las alternativas no pueden repetirse."]}
            )

    def _validate_true_false(self, attrs, creating):
        if attrs.get("choices"):
            raise self._not_applicable("choices")
        if attrs.get("accepted_answers"):
            raise self._not_applicable("accepted_answers")
        if creating and "true_false_answer" not in attrs:
            raise serializers.ValidationError(
                {"true_false_answer": ["Este campo es requerido para verdadero/falso."]}
            )

    def _validate_short_answer(self, attrs, creating):
        if attrs.get("choices"):
            raise self._not_applicable("choices")
        if "true_false_answer" in attrs:
            raise self._not_applicable("true_false_answer")
        if not (creating or "accepted_answers" in attrs):
            return

        answers = attrs.get("accepted_answers", [])
        if not 1 <= len(answers) <= MAX_ACCEPTED_ANSWERS:
            raise serializers.ValidationError(
                {
                    "accepted_answers": [
                        f"Debe haber entre 1 y {MAX_ACCEPTED_ANSWERS} respuestas aceptadas.",
                    ]
                }
            )
        normalized = [normalize_answer(answer) for answer in answers]
        if not all(normalized):
            raise serializers.ValidationError(
                {"accepted_answers": ["Las respuestas no pueden estar vacías."]}
            )
        if len(set(normalized)) != len(normalized):
            raise serializers.ValidationError(
                {"accepted_answers": ["Hay respuestas repetidas (ignorando mayúsculas y tildes)."]}
            )

    # ---------- escritura ----------
    @staticmethod
    def _true_false_specs(is_true):
        return [
            {"text": TRUE_LABEL, "is_correct": bool(is_true)},
            {"text": FALSE_LABEL, "is_correct": not is_true},
        ]

    @staticmethod
    def _replace_choices(question, specs):
        question.choices.all().delete()
        Choice.objects.bulk_create(
            [
                Choice(
                    question=question,
                    text=spec["text"],
                    is_correct=spec.get("is_correct", False),
                    position=position,
                )
                for position, spec in enumerate(specs, start=1)
            ]
        )

    @transaction.atomic
    def create(self, validated_data):
        choices = validated_data.pop("choices", [])
        true_false_answer = validated_data.pop("true_false_answer", None)
        question = Question.objects.create(**validated_data)
        if question.type == Question.Type.TRUE_FALSE:
            choices = self._true_false_specs(true_false_answer)
        if choices:
            self._replace_choices(question, choices)
        return question

    @transaction.atomic
    def update(self, instance, validated_data):
        choices = validated_data.pop("choices", None)
        true_false_answer = validated_data.pop("true_false_answer", None)
        instance = super().update(instance, validated_data)
        if instance.type == Question.Type.MULTIPLE_CHOICE and choices is not None:
            self._replace_choices(instance, choices)
        elif instance.type == Question.Type.TRUE_FALSE and true_false_answer is not None:
            self._replace_choices(instance, self._true_false_specs(true_false_answer))
        return instance
