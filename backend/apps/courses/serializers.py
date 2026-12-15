from rest_framework import serializers

from apps.accounts.models import User

from .models import Course, Enrollment


class CourseSerializer(serializers.ModelSerializer):
    teacher = serializers.SerializerMethodField()
    students_count = serializers.SerializerMethodField()

    class Meta:
        model = Course
        fields = (
            "id",
            "name",
            "description",
            "teacher",
            "invite_code",
            "is_archived",
            "students_count",
            "created_at",
        )
        read_only_fields = ("id", "invite_code", "created_at")

    def get_teacher(self, obj):
        return {"id": obj.teacher_id, "name": obj.teacher.get_full_name()}

    def get_students_count(self, obj):
        # La vista anota el valor para evitar una consulta por curso (N+1).
        annotated = getattr(obj, "students_count", None)
        return annotated if annotated is not None else obj.enrollments.count()

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        # El código de invitación es del profesor: el estudiante no lo necesita ver.
        if request and request.user.is_authenticated and request.user.is_student:
            data.pop("invite_code", None)
            data.pop("students_count", None)
        return data


class StudentSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "email", "first_name", "last_name")


class EnrollmentSerializer(serializers.ModelSerializer):
    student = StudentSerializer(read_only=True)

    class Meta:
        model = Enrollment
        fields = ("id", "student", "enrolled_at")


class JoinCourseSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=32)

    def validate(self, attrs):
        code = attrs["code"].strip().upper()
        try:
            attrs["course"] = Course.objects.select_related("teacher").get(
                invite_code=code, is_archived=False
            )
        except Course.DoesNotExist:
            # Mismo mensaje para "no existe" y "archivado": no revela información extra.
            raise serializers.ValidationError(
                {"code": ["Código de invitación inválido."]}
            ) from None
        return attrs
