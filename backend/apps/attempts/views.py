from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.accounts.permissions import IsStudent

from .exceptions import AttemptNotAllowed
from .models import Attempt
from .serializers import (
    AnswerInputSerializer,
    AttemptDetailSerializer,
    AttemptReviewSerializer,
    AttemptSerializer,
    StartAttemptSerializer,
    answer_payload,
)
from .services import expire_if_due, save_answer, start_attempt, submit_attempt


class AttemptViewSet(viewsets.GenericViewSet):
    """Intentos del estudiante autenticado: iniciar, ver, responder y enviar."""

    permission_classes = [IsStudent]
    http_method_names = ["get", "post", "put", "head", "options"]

    def get_serializer_class(self):
        if self.action in {"create", "retrieve"}:
            return AttemptDetailSerializer
        if self.action == "review":
            return AttemptReviewSerializer
        return AttemptSerializer

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["now"] = timezone.now()  # un solo "ahora" por respuesta
        return context

    def get_queryset(self):
        queryset = Attempt.objects.filter(student=self.request.user).select_related("exam")
        if self.action in {"create", "retrieve", "review"}:
            queryset = queryset.prefetch_related("questions__answers")
        if self.action == "list":
            exam = self.request.query_params.get("exam")
            if exam is not None:
                try:
                    queryset = queryset.filter(exam_id=int(exam))
                except ValueError:
                    raise ValidationError({"exam": ["Debe ser un número."]}) from None
        return queryset.order_by("-started_at", "-id")

    def list(self, request):
        page = self.paginate_queryset(self.get_queryset())
        serializer = self.get_serializer(page, many=True)
        return self.get_paginated_response(serializer.data)

    def create(self, request):
        """Inicia un intento (201) o retoma el que está en curso (200)."""
        serializer = StartAttemptSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        attempt, created = start_attempt(
            exam=serializer.validated_data["exam"], student=request.user
        )
        attempt = self.get_queryset().get(pk=attempt.pk)
        return Response(self.get_serializer(attempt).data, status=201 if created else 200)

    def retrieve(self, request, pk=None):
        attempt = self.get_object()
        expire_if_due(attempt)
        return Response(self.get_serializer(attempt).data)

    @action(
        detail=True,
        methods=["put"],
        url_path=r"answers/(?P<question_id>[0-9]+)",
        url_name="answer",
    )
    def answer(self, request, pk=None, question_id=None):
        """Autoguardado: reemplaza la respuesta de una pregunta. Seguro de reintentar."""
        attempt = self.get_object()
        question = get_object_or_404(attempt.questions.all(), pk=question_id)
        serializer = AnswerInputSerializer(data=request.data, context={"question": question})
        serializer.is_valid(raise_exception=True)
        saved, applied = save_answer(
            attempt=attempt, question=question, data=serializer.validated_data
        )
        return Response({"question": question.pk, **answer_payload(saved), "applied": applied})

    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        attempt = submit_attempt(attempt=self.get_object())
        return Response(self.get_serializer(attempt).data)

    @action(detail=True, methods=["get"])
    def review(self, request, pk=None):
        """Revisión con respuestas correctas y explicaciones, solo cuando cierra la evaluación."""
        attempt = self.get_object()
        expire_if_due(attempt)
        if attempt.status == Attempt.Status.IN_PROGRESS:
            raise AttemptNotAllowed(
                "attempt_in_progress", "Termina el intento para poder revisarlo."
            )
        if timezone.now() <= attempt.exam.closes_at:
            raise AttemptNotAllowed(
                "review_not_available",
                "La revisión estará disponible cuando cierre la evaluación.",
            )
        return Response(self.get_serializer(attempt).data)
