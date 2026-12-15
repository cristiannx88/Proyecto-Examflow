from django.db.models import Prefetch
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.permissions import IsTeacher
from apps.courses.models import Enrollment

from .exam_serializers import ExamSerializer
from .models import Exam, ExamQuestion


class ExamViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """
    Evaluaciones.
    - Profesor: gestiona las de sus cursos. Borrador → publicada.
    - Estudiante: ve solo las publicadas de los cursos donde está inscrito (sin preguntas).
    - Administrador: solo lectura.
    """

    serializer_class = ExamSerializer
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            classes = [IsAuthenticated]
        else:
            classes = [IsTeacher]
        return [cls() for cls in classes]

    def get_queryset(self):
        user = self.request.user
        queryset = Exam.objects.select_related("course").prefetch_related(
            Prefetch(
                "exam_questions",
                queryset=ExamQuestion.objects.select_related("question").order_by("position", "id"),
            )
        )
        if user.is_admin_role:
            pass
        elif user.is_teacher:
            queryset = queryset.filter(course__teacher=user)
        else:
            enrolled = Enrollment.objects.filter(student=user).values("course_id")
            queryset = queryset.filter(is_published=True, course_id__in=enrolled)

        if self.action == "list":
            course = self.request.query_params.get("course")
            if course is not None:
                try:
                    queryset = queryset.filter(course_id=int(course))
                except ValueError:
                    raise ValidationError({"course": ["Debe ser un número."]}) from None
        return queryset.order_by("-opens_at", "-id")

    def perform_destroy(self, instance):
        if instance.is_published:
            raise ValidationError("Despublica la evaluación antes de eliminarla.")
        instance.delete()

    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        exam = self.get_object()
        if exam.is_published:
            raise ValidationError("La evaluación ya está publicada.")
        errors = exam.publish_errors()
        if errors:
            raise ValidationError(errors)
        exam.is_published = True
        exam.save(update_fields=["is_published", "updated_at"])
        return Response(self.get_serializer(exam).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def unpublish(self, request, pk=None):
        exam = self.get_object()
        if not exam.is_published:
            raise ValidationError("La evaluación no está publicada.")
        if exam.attempts.exists():
            raise ValidationError("No se puede despublicar: ya existen intentos de estudiantes.")
        exam.is_published = False
        exam.save(update_fields=["is_published", "updated_at"])
        return Response(self.get_serializer(exam).data)
