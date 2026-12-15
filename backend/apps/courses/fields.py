from rest_framework import serializers

from .models import Course


class TeacherCourseField(serializers.PrimaryKeyRelatedField):
    """Referencia a un curso, limitada a los cursos del profesor autenticado.

    Un curso ajeno se rechaza igual que uno inexistente (no revela que existe).
    """

    def get_queryset(self):
        request = self.context.get("request")
        if request is None or not request.user.is_authenticated:
            return Course.objects.none()
        return Course.objects.filter(teacher=request.user)
