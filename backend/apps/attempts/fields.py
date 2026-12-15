from rest_framework import serializers

from apps.courses.models import Enrollment
from apps.exams.models import Exam


class StudentExamField(serializers.PrimaryKeyRelatedField):
    """Evaluación publicada de un curso donde el estudiante está inscrito."""

    default_error_messages = {
        "does_not_exist": "Evaluación no encontrada.",
        "incorrect_type": "Id de evaluación inválido.",
    }

    def get_queryset(self):
        request = self.context.get("request")
        if request is None or not request.user.is_authenticated:
            return Exam.objects.none()
        enrolled = Enrollment.objects.filter(student=request.user).values("course_id")
        return Exam.objects.filter(is_published=True, course_id__in=enrolled).select_related(
            "course"
        )
