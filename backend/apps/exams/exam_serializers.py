from decimal import Decimal

from django.db import transaction
from rest_framework import serializers

from apps.courses.fields import TeacherCourseField

from .models import Exam, ExamQuestion, Question

MAX_EXAM_QUESTIONS = 100
# Una evaluación publicada solo admite cambios "de calendario y presentación".
EDITABLE_WHEN_PUBLISHED = {"title", "description", "opens_at", "closes_at", "course"}


class QuestionRefField(serializers.PrimaryKeyRelatedField):
    """Entrada: id de la pregunta. Salida: resumen de la pregunta (sin respuestas)."""

    def get_queryset(self):
        request = self.context.get("request")
        if request is None or not request.user.is_authenticated:
            return Question.objects.none()
        return Question.objects.filter(course__teacher=request.user)

    def use_pk_only_optimization(self):
        return False

    def to_representation(self, value):
        return {"id": value.pk, "type": value.type, "text": value.text}


class ExamQuestionSerializer(serializers.ModelSerializer):
    question = QuestionRefField()

    class Meta:
        model = ExamQuestion
        fields = ("question", "points", "position")
        read_only_fields = ("position",)


class ExamSerializer(serializers.ModelSerializer):
    course = TeacherCourseField()
    questions = ExamQuestionSerializer(many=True, source="exam_questions", required=False)
    status = serializers.SerializerMethodField()
    questions_count = serializers.SerializerMethodField()
    total_points = serializers.SerializerMethodField()

    class Meta:
        model = Exam
        fields = (
            "id",
            "course",
            "title",
            "description",
            "opens_at",
            "closes_at",
            "duration_minutes",
            "max_attempts",
            "is_published",
            "status",
            "questions_count",
            "total_points",
            "questions",
            "created_at",
        )
        read_only_fields = ("id", "is_published", "created_at")

    # ---------- lectura ----------
    def get_status(self, obj):
        return obj.status().value

    def get_questions_count(self, obj):
        return len(obj.exam_questions.all())

    def get_total_points(self, obj):
        total = sum((item.points for item in obj.exam_questions.all()), Decimal("0"))
        return f"{total:.2f}"

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        # El estudiante ve los datos de la evaluación, pero nunca las preguntas por esta vía.
        if request and request.user.is_authenticated and request.user.is_student:
            data.pop("questions", None)
            data.pop("is_published", None)
        return data

    # ---------- validación ----------
    def validate_course(self, course):
        if self.instance is not None:
            if course.pk != self.instance.course_id:
                raise serializers.ValidationError("No se puede cambiar el curso de una evaluación.")
        elif course.is_archived:
            raise serializers.ValidationError(
                "No se puede crear una evaluación en un curso archivado."
            )
        return course

    def validate(self, attrs):
        instance = self.instance

        opens_at = attrs.get("opens_at", instance.opens_at if instance else None)
        closes_at = attrs.get("closes_at", instance.closes_at if instance else None)
        if opens_at and closes_at and closes_at <= opens_at:
            raise serializers.ValidationError(
                {"closes_at": ["Debe ser posterior a la fecha de apertura."]}
            )

        if instance is not None and instance.is_published:
            locked = set(attrs) - EDITABLE_WHEN_PUBLISHED
            if locked:
                message = ["No se puede modificar en una evaluación publicada."]
                errors = {
                    ("questions" if name == "exam_questions" else name): message for name in locked
                }
                raise serializers.ValidationError(errors)

        items = attrs.get("exam_questions")
        if items is not None:
            course = attrs.get("course") or instance.course
            self._validate_questions(items, course)
        return attrs

    @staticmethod
    def _validate_questions(items, course):
        if len(items) > MAX_EXAM_QUESTIONS:
            raise serializers.ValidationError(
                {"questions": [f"Máximo {MAX_EXAM_QUESTIONS} preguntas por evaluación."]}
            )
        ids = [item["question"].pk for item in items]
        if len(set(ids)) != len(ids):
            raise serializers.ValidationError(
                {"questions": ["No se puede repetir una pregunta en la evaluación."]}
            )
        for item in items:
            question = item["question"]
            if question.course_id != course.pk:
                raise serializers.ValidationError(
                    {"questions": [f"La pregunta {question.pk} no pertenece a este curso."]}
                )
            if question.is_archived:
                raise serializers.ValidationError(
                    {"questions": [f"La pregunta {question.pk} está archivada."]}
                )

    # ---------- escritura ----------
    @staticmethod
    def _replace_questions(exam, items):
        exam.exam_questions.all().delete()
        ExamQuestion.objects.bulk_create(
            [
                ExamQuestion(
                    exam=exam,
                    question=item["question"],
                    points=item.get("points", Decimal("1.00")),
                    position=position,
                )
                for position, item in enumerate(items, start=1)
            ]
        )

    @transaction.atomic
    def create(self, validated_data):
        items = validated_data.pop("exam_questions", [])
        exam = Exam.objects.create(**validated_data)
        self._replace_questions(exam, items)
        return exam

    @transaction.atomic
    def update(self, instance, validated_data):
        items = validated_data.pop("exam_questions", None)
        instance = super().update(instance, validated_data)
        if items is not None:
            self._replace_questions(instance, items)
        return instance
