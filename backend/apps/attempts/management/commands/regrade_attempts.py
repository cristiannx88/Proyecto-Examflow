from django.core.management.base import BaseCommand
from django.db import transaction

from apps.attempts.grading import grade_attempt
from apps.attempts.models import Attempt


class Command(BaseCommand):
    help = (
        "Califica los intentos terminados que aún no tienen nota. "
        "Con --all recalifica todos los intentos terminados."
    )

    def add_arguments(self, parser):
        parser.add_argument("--all", action="store_true", help="Recalifica todos los intentos.")

    def handle(self, *args, **options):
        attempts = Attempt.objects.exclude(status=Attempt.Status.IN_PROGRESS)
        if not options["all"]:
            attempts = attempts.filter(score__isnull=True)
        count = 0
        for attempt in attempts:
            with transaction.atomic():
                grade_attempt(attempt)
            count += 1
        self.stdout.write(self.style.SUCCESS(f"Intentos calificados: {count}"))
