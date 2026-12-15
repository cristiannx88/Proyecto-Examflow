from rest_framework.routers import DefaultRouter

from .views import AttemptViewSet

router = DefaultRouter()
router.register("attempts", AttemptViewSet, basename="attempt")

urlpatterns = router.urls
