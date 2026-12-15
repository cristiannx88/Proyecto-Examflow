from django.urls import path

from . import views

urlpatterns = [
    path("exams/<int:pk>/report/", views.ExamReportView.as_view(), name="exam-report"),
    path("exams/<int:pk>/report/csv/", views.ExamReportCsvView.as_view(), name="exam-report-csv"),
    path("courses/<int:pk>/grades/", views.CourseGradesView.as_view(), name="course-grades"),
    path(
        "courses/<int:pk>/grades/csv/",
        views.CourseGradesCsvView.as_view(),
        name="course-grades-csv",
    ),
]
