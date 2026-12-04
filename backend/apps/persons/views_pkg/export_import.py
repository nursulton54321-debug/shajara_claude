import logging

from ._base import *
from apps.persons.services import normalize_gender

logger = logging.getLogger(__name__)


class PersonExportCSVView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        persons = Person.objects.all().order_by('id')
        response = HttpResponse(content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = 'attachment; filename="shajara.csv"'
        response.write('﻿')  # UTF-8 BOM for Excel
        writer = csv.writer(response)
        writer.writerow([
            'id', 'familiya', 'ism', 'otasining_ismi',
            'jins', 'tugulgan_sana', 'vafot_sana',
            'telefon', 'nechanchi_farzand',
            'ota_id', 'ona_id', 'juft_id',
        ])
        for p in persons:
            writer.writerow([
                p.id, p.last_name or '', p.first_name or '', p.middle_name or '',
                p.gender or '', p.birth_date or '', p.death_date or '',
                p.phone or '', p.child_number or '',
                p.father_id or '', p.mother_id or '', p.spouse_id or '',
            ])
        log_action(request, 'export', model_name='CSV', changes={'rows': persons.count()})
        return response


class PersonImportCSVView(APIView):
    permission_classes = [IsAdmin]
    parser_classes = [MultiPartParser]

    def post(self, request):
        csv_file = request.FILES.get('file')
        if not csv_file:
            return Response({'error': 'CSV fayl yuklanmadi'}, status=400)
        try:
            content = csv_file.read().decode('utf-8-sig')
            reader = csv.DictReader(io.StringIO(content))
            created_count = updated_count = 0
            errors = []
            for row_num, row in enumerate(reader, start=2):
                try:
                    pk = row.get('id', '').strip()
                    gender = normalize_gender(row.get('jins'))
                    if not gender:
                        raise ValueError(f"jins noto'g'ri: '{row.get('jins', '')}' (erkak/ayol yozing)")
                    data = {
                        'first_name':  row.get('ism', '').strip(),
                        'last_name':   row.get('familiya', '').strip(),
                        'middle_name': row.get('otasining_ismi', '').strip(),
                        'gender':      gender,
                        'phone':       row.get('telefon', '').strip() or None,
                    }
                    birth = row.get('tugulgan_sana', '').strip()
                    death = row.get('vafot_sana', '').strip()
                    cn    = row.get('nechanchi_farzand', '').strip()
                    if birth: data['birth_date'] = birth
                    if death: data['death_date'] = death
                    if cn:    data['child_number'] = int(cn)
                    if pk:
                        obj, created = Person.objects.update_or_create(
                            pk=int(pk), defaults={**data, 'created_by': request.user}
                        )
                        if created: created_count += 1
                        else:       updated_count += 1
                    else:
                        Person.objects.create(**data, created_by=request.user)
                        created_count += 1
                except Exception as e:
                    errors.append(f"Satr {row_num}: {str(e)}")
            log_action(request, 'import', model_name='CSV',
                       changes={'created': created_count, 'updated': updated_count, 'errors': len(errors)})
            return Response({
                'created': created_count, 'updated': updated_count,
                'errors': errors,
                'message': f"{created_count} ta qo'shildi, {updated_count} ta yangilandi",
            })
        except Exception as e:
            return Response({'error': str(e)}, status=400)



class BackupZipView(APIView):
    """To'liq zahira ZIP — hisoblar ham ichida, shuning uchun faqat admin."""
    permission_classes = [IsAdmin]

    def get(self, request):
        from apps.persons.backup import build_backup_zip
        data, meta = build_backup_zip()
        response = HttpResponse(data, content_type='application/zip')
        response['Content-Disposition'] = f'attachment; filename="shajara-backup-{meta["created_at"][:10]}.zip"'
        log_action(request, 'export', model_name='Backup',
                   changes={'persons': meta['persons'], 'families': meta['families']})
        return response


class ImportZipView(APIView):
    permission_classes = [IsAdmin]
    parser_classes = [MultiPartParser]

    def post(self, request):
        from apps.persons.backup import restore_backup_zip
        file = request.FILES.get('file')
        if not file:
            return Response({'error': 'Fayl yuklanmadi'}, status=400)
        if not file.name.lower().endswith('.zip'):
            return Response({'error': 'ZIP fayl yuklang'}, status=400)
        mode = (request.data.get('mode') or 'merge').lower()
        if mode not in ('merge', 'replace'):
            return Response({'error': "mode faqat 'merge' yoki 'replace'"}, status=400)
        try:
            result = restore_backup_zip(io.BytesIO(file.read()), mode=mode,
                                        keep_user_ids=(request.user.id,))
        except zipfile.BadZipFile:
            return Response({'error': "Noto'g'ri ZIP fayl"}, status=400)
        except ValueError as e:
            return Response({'error': str(e)}, status=400)
        except Exception as e:
            logger.exception("Zahiradan tiklash xatosi")
            return Response({'error': f"Tiklashda xato: {e}"[:300]}, status=400)
        log_action(request, 'import', model_name='Backup', changes=result)
        return Response(result)


class BackupStatusView(APIView):
    """GET — oxirgi zahiralar tarixi; POST — hozir zahira olib Telegramga yuborish."""
    permission_classes = [IsAdmin]

    def get(self, request):
        from apps.persons.models import BackupLog
        from apps.persons.backup import AUTO_INTERVAL
        logs = BackupLog.objects.all()[:15]
        last_ok = BackupLog.objects.filter(ok=True).first()
        return Response({
            'interval_hours': int(AUTO_INTERVAL.total_seconds() // 3600),
            'last_ok_at': last_ok.created_at if last_ok else None,
            'logs': [{
                'id': l.id, 'created_at': l.created_at, 'trigger': l.trigger, 'ok': l.ok,
                'persons': l.persons, 'families': l.families, 'size_kb': l.size_kb,
                'sent_to': l.sent_to, 'error': l.error,
            } for l in logs],
        })

    def post(self, request):
        from apps.persons.backup import run_backup
        log = run_backup('manual')
        if not log.ok:
            return Response({'ok': False, 'error': log.error})  # 200: xato matnini UI o'zi ko'rsatadi (global 5xx toast takrorlanmasin)
        return Response({'ok': True, 'persons': log.persons, 'families': log.families, 'sent_to': log.sent_to})


class BackupPreviewView(APIView):
    """Yuklangan ZIP ichida nima borligini tiklashdan OLDIN ko'rsatadi."""
    permission_classes = [IsAdmin]
    parser_classes = [MultiPartParser]

    def post(self, request):
        import json as _json
        file = request.FILES.get('file')
        if not file:
            return Response({'error': 'Fayl yuklanmadi'}, status=400)
        try:
            with zipfile.ZipFile(io.BytesIO(file.read())) as zf:
                names = zf.namelist()
                meta = _json.loads(zf.read('meta.json')) if 'meta.json' in names else {}
                photos = sum(1 for n in names if n.startswith('photos/') and not n.endswith('/'))
        except zipfile.BadZipFile:
            return Response({'error': "Noto'g'ri ZIP fayl"}, status=400)
        except Exception as e:
            return Response({'error': str(e)[:200]}, status=400)
        return Response({
            'format_version': meta.get('format_version', 2),
            'created_at': meta.get('created_at'),
            'persons': meta.get('persons', 0), 'families': meta.get('families', 0),
            'reminders': meta.get('reminders', 0), 'users': meta.get('users', 0),
            'counts': meta.get('counts', {}), 'photos': photos,
            'full': 'data.json' in names,
        })