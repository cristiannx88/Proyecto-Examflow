from django.contrib import admin

from .models import Attempt


@admin.register(Attempt)
class AttemptAdmin(admin.ModelAdmin):
    """Solo lectura: los intentos los crea el sistema, no se editan a mano."""

    list_display = ("student", "exam", "number", "status", "score", "max_score", "started_at")
    list_filter = ("status",)
    search_fields = ("student__email", "exam__title")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
