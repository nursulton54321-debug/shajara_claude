"""PostgreSQL ID hisoblagichlarini jadvallardagi eng katta ID ga moslaydi."""
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Tiklashdan keyin orqada qolgan ID hisoblagichlarini to'g'rilaydi"

    def handle(self, *args, **opts):
        from apps.persons.backup import sync_sequences
        self.stdout.write(f"[sync_sequences] {sync_sequences()} ta hisoblagich moslandi")
