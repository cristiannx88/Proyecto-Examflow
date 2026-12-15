from django.contrib import admin

from .models import Choice, Exam, ExamQuestion, Question


class ChoiceInline(admin.TabularInline):
    model = Choice
    extra = 0


@admin.register(Question)
class QuestionAdmin(admin.ModelAdmin):
    list_display = ("text", "type", "course", "is_archived", "created_at")
    list_filter = ("type", "is_archived")
    search_fields = ("text", "course__name")
    raw_id_fields = ("course",)
    inlines = [ChoiceInline]


class ExamQuestionInline(admin.TabularInline):
    model = ExamQuestion
    extra = 0
    raw_id_fields = ("question",)


@admin.register(Exam)
class ExamAdmin(admin.ModelAdmin):
    list_display = ("title", "course", "opens_at", "closes_at", "is_published")
    list_filter = ("is_published",)
    search_fields = ("title", "course__name")
    raw_id_fields = ("course",)
    inlines = [ExamQuestionInline]
