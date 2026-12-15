from django.db.models import Count
from django.shortcuts import get_object_or_404
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsStudent, IsTeacher, IsTeacherOrAdmin

from .models import Course, Enrollment
from .serializers import (
    CourseSerializer,
    EnrollmentSerializer,
    JoinCourseSerializer,
)


class CourseViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    """
    Cursos. No hay DELETE: los cursos se archivan (`is_archived`) para conservar el historial.
    El queryset depende del rol, así que un curso ajeno responde 404 (no revela que existe).
    """

    serializer_class = CourseSerializer
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_permissions(self):
        if self.action == "create":
            classes = [IsTeacher]
        elif self.action in {"update", "partial_update", "regenerate_code", "remove_student"}:
            classes = [IsTeacher]
        elif self.action == "students":
            classes = [IsTeacherOrAdmin]
        else:
            classes = [IsAuthenticated]
        return [cls() for cls in classes]

    def get_queryset(self):
        user = self.request.user
        queryset = Course.objects.select_related("teacher")
        if user.is_admin_role:
            pass
        elif user.is_teacher:
            queryset = queryset.filter(teacher=user)
        else:
            enrolled = Enrollment.objects.filter(student=user).values("course_id")
            queryset = queryset.filter(id__in=enrolled)
        return queryset.annotate(students_count=Count("enrollments", distinct=True)).order_by(
            "-created_at", "-id"
        )

    def perform_create(self, serializer):
        # El profesor siempre es quien hace la petición, nunca un valor del cliente.
        serializer.save(teacher=self.request.user)

    @action(detail=True, methods=["post"], url_path="regenerate-code", url_name="regenerate-code")
    def regenerate_code(self, request, pk=None):
        course = self.get_object()
        course.regenerate_invite_code()
        return Response(self.get_serializer(course).data)

    @action(detail=True, methods=["get"])
    def students(self, request, pk=None):
        course = self.get_object()
        enrollments = course.enrollments.select_related("student").order_by(
            "student__last_name", "student__first_name", "id"
        )
        return Response(EnrollmentSerializer(enrollments, many=True).data)

    @action(
        detail=True,
        methods=["delete"],
        url_path=r"students/(?P<student_id>[0-9]+)",
        url_name="remove-student",
    )
    def remove_student(self, request, pk=None, student_id=None):
        course = self.get_object()
        enrollment = get_object_or_404(course.enrollments, student_id=student_id)
        enrollment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class JoinCourseView(APIView):
    permission_classes = [IsStudent]

    def post(self, request):
        serializer = JoinCourseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        course = serializer.validated_data["course"]

        _, created = Enrollment.objects.get_or_create(course=course, student=request.user)
        if not created:
            raise ValidationError({"code": ["Ya estás inscrito en este curso."]})

        data = CourseSerializer(course, context={"request": request}).data
        return Response(data, status=status.HTTP_201_CREATED)
