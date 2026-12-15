from rest_framework.routers import DefaultRouter

from .exam_views import ExamViewSet
from .question_views import QuestionViewSet

router = DefaultRouter()
router.register("questions", QuestionViewSet, basename="question")
router.register("exams", ExamViewSet, basename="exam")

urlpatterns = router.urls
