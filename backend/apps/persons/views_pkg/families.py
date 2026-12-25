from ._base import *


class FamilyListCreateView(generics.ListCreateAPIView):
    serializer_class   = FamilySerializer
    permission_classes = [IsEditorOrAuthenticatedReadOnly]

    def get_queryset(self):
        qs = Family.objects.select_related('husband', 'wife').all()
        person_id = self.request.query_params.get('person')
        if person_id:
            qs = qs.filter(Q(husband_id=person_id) | Q(wife_id=person_id))
        return qs

    def perform_create(self, serializer):
        from apps.persons.services import (adopt_orphan_wedding_reminders,
                                           sync_family_reminders)
        from django.db import IntegrityError, transaction
        from rest_framework.exceptions import ValidationError
        try:
            with transaction.atomic():
                instance = serializer.save(created_by=self.request.user)
        except IntegrityError:
            # Ikki so'rov bir vaqtda keldi: ikkalasi ham tekshiruvdan o'tib ketgan
            raise ValidationError({'detail': "Bu juft uchun oila yozuvi allaqachon mavjud."})
        log_action(self.request, 'create', instance)
        # Eski ma'lumotda sana faqat eslatmada qolgan bo'lsa — oilaga ko'chiramiz
        adopt_orphan_wedding_reminders(instance)
        sync_family_reminders(instance, self.request.user)


class FamilyDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset           = Family.objects.select_related('husband', 'wife')
    serializer_class   = FamilySerializer
    permission_classes = [IsEditorOrAuthenticatedReadOnly]

    def get_permissions(self):
        if self.request.method == 'DELETE':
            return [IsAdmin()]
        if self.request.method in ('PUT', 'PATCH'):
            return [IsModeratorOrAdmin()]
        # Ilgari AllowAny edi — oila bog'lamlari loginsiz ko'rinardi.
        return [IsAuthenticated()]

    def perform_update(self, serializer):
        from apps.persons.services import sync_family_reminders
        instance = serializer.save()
        log_action(self.request, 'update', instance)
        # To'y sanasi o'zgarsa ikkala juftning eslatmasi ham yangilanadi
        sync_family_reminders(instance, self.request.user)

    def perform_destroy(self, instance):
        # family=CASCADE — shu oiladan kelib chiqqan to'y eslatmalari ham o'chadi
        log_action(self.request, 'delete', instance)
        instance.delete()
