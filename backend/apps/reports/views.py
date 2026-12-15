from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsTeacherOrAdmin
from apps.courses.models import Course
from apps.exams.models import Exam

from . import csv_export, selectors


def _exam_for(request, pk):
    """Profesor: sus evaluaciones. Administrador: todas. Otra cosa responde 404."""
    queryset = Exam.objects.select_related("course")
    if request.user.is_teacher:
        queryset = queryset.filter(course__teacher=request.user)
    return get_object_or_404(queryset, pk=pk)


def _course_for(request, pk):
    queryset = Course.objects.all()
    if request.user.is_teacher:
        queryset = queryset.filter(teacher=request.user)
    return get_object_or_404(queryset, pk=pk)


def _delimiter(request):
    name = request.query_params.get("delimiter", "comma")
    if name not in csv_export.DELIMITERS:
        raise ValidationError({"delimiter": ["Debe ser 'comma' o 'semicolon'."]})
    return csv_export.DELIMITERS[name]


def _csv_response(rows, delimiter, filename):
    response = HttpResponse(
        csv_export.render_csv(rows, delimiter), content_type="text/csv; charset=utf-8"
    )
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    return response


class ExamReportView(APIView):
    """Notas por estudiante, resumen (promedio, máximo, mínimo, mediana) y acierto por pregunta."""

    permission_classes = [IsTeacherOrAdmin]

    def get(self, request, pk):
        return Response(selectors.exam_report(_exam_for(request, pk)))


class ExamReportCsvView(APIView):
    permission_classes = [IsTeacherOrAdmin]

    def get(self, request, pk):
        delimiter = _delimiter(request)
        exam = _exam_for(request, pk)
        rows = csv_export.exam_report_rows(selectors.exam_report(exam))
        return _csv_response(rows, delimiter, f"evaluacion-{exam.pk}.csv")


class CourseGradesView(APIView):
    """Libro de calificaciones del curso: estudiantes x evaluaciones publicadas."""

    permission_classes = [IsTeacherOrAdmin]

    def get(self, request, pk):
        return Response(selectors.course_gradebook(_course_for(request, pk)))


class CourseGradesCsvView(APIView):
    permission_classes = [IsTeacherOrAdmin]

    def get(self, request, pk):
        delimiter = _delimiter(request)
        course = _course_for(request, pk)
        rows = csv_export.gradebook_rows(selectors.course_gradebook(course))
        return _csv_response(rows, delimiter, f"curso-{course.pk}-calificaciones.csv")
