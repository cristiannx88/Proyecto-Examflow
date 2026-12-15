from django.core.management.base import BaseCommand

from apps.attempts.services import close_expired_attempts


class Command(BaseCommand):
    help = "Cierra los intentos en curso cuyo plazo ya venció (útil para ejecutar con un cron)."

    def handle(self, *args, **options):
        closed = close_expired_attempts()
        self.stdout.write(self.style.SUCCESS(f"Intentos cerrados: {closed}"))
