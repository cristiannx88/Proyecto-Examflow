from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("courses", views.CourseViewSet, basename="course")

urlpatterns = [
    path("enrollments/join/", views.JoinCourseView.as_view(), name="enrollment-join"),
    *router.urls,
]
