from django.contrib import admin

from .models import Course, Enrollment


class EnrollmentInline(admin.TabularInline):
    model = Enrollment
    extra = 0
    raw_id_fields = ("student",)


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ("name", "teacher", "invite_code", "is_archived", "created_at")
    list_filter = ("is_archived",)
    search_fields = ("name", "invite_code", "teacher__email")
    readonly_fields = ("invite_code", "created_at", "updated_at")
    raw_id_fields = ("teacher",)
    inlines = [EnrollmentInline]


@admin.register(Enrollment)
class EnrollmentAdmin(admin.ModelAdmin):
    list_display = ("course", "student", "enrolled_at")
    search_fields = ("course__name", "student__email")
    raw_id_fields = ("course", "student")
