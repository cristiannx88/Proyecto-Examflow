from django.db.models import Exists, OuterRef
from rest_framework import mixins, viewsets
from rest_framework.exceptions import ValidationError

from apps.accounts.permissions import IsTeacher

from .models import ExamQuestion, Question
from .question_serializers import QuestionSerializer


class QuestionViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Banco de preguntas. Solo profesores, y solo las de sus propios cursos."""

    serializer_class = QuestionSerializer
    permission_classes = [IsTeacher]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        queryset = (
            Question.objects.filter(course__teacher=self.request.user)
            .prefetch_related("choices")
            .annotate(
                in_published_exam=Exists(
                    ExamQuestion.objects.filter(question=OuterRef("pk"), exam__is_published=True)
                )
            )
            .order_by("-created_at", "-id")
        )
        if self.action == "list":
            queryset = self._apply_filters(queryset)
        return queryset

    def _apply_filters(self, queryset):
        params = self.request.query_params

        course = params.get("course")
        if course is not None:
            try:
                queryset = queryset.filter(course_id=int(course))
            except ValueError:
                raise ValidationError({"course": ["Debe ser un número."]}) from None

        question_type = params.get("type")
        if question_type:
            queryset = queryset.filter(type=question_type)

        archived = params.get("is_archived")
        if archived is not None:
            queryset = queryset.filter(is_archived=archived.lower() == "true")

        search = params.get("q")
        if search:
            queryset = queryset.filter(text__icontains=search)
        return queryset

    def perform_destroy(self, instance):
        if instance.exam_questions.exists():
            raise ValidationError(
                "La pregunta se usa en una evaluación: archívala en lugar de eliminarla."
            )
        instance.delete()
