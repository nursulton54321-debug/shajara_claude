"""
Shajara PDF'lari — botda ham saytdagi bilan bir xil.

PDF ni sayt kodi (frontend/src/utils/exportPDF.js, treeSheetPDF.js)
tuzadi: u bitta faylga yig'ilgan (pdf/shajara.cjs) va Node'da alohida
jarayon bo'lib ishlaydi. Shu sababli ikkita alohida dizayn yo'q va
hujjat tuzilayotganda band bo'lgan xotira ish tugagach qaytadi.

Node requirements.txt dagi nodejs-wheel-binaries bilan keladi.
"""
import base64
import hashlib
import importlib.util
import io
import json
import logging
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from django.db.models import Prefetch

logger = logging.getLogger(__name__)

SKRIPT = Path(__file__).resolve().parent / 'pdf' / 'shajara.cjs'
TURLAR = ('kitob', 'a4', 'a3')
VAQT_CHEGARASI = 240     # Renderning bepul serverida kitob bir necha o'n soniya oladi
RASM_PX = 520            # exportPDF.js dagi PHOTO_MAX_PX bilan bir xil


class PdfXatosi(Exception):
    """PDF tuzilmadi."""


def node_yoli() -> str | None:
    """pip bilan kelgan Node, bo'lmasa tizimdagisi."""
    spec = importlib.util.find_spec('nodejs_wheel')
    for joy in (spec.submodule_search_locations or []) if spec else []:
        for nom in ('bin/node', 'node.exe'):
            if (Path(joy) / nom).is_file():
                return str(Path(joy) / nom)
    return shutil.which('node')


def _rasm(person) -> dict | None:
    """Suratni kitobga yetarli o'lchamda beradi. Buzuq bo'lsa — rasmsiz."""
    from PIL import Image, ImageOps
    try:
        with person.photo.open('rb') as fh, Image.open(fh) as img:
            img.draft('RGB', (RASM_PX, RASM_PX))      # katta JPEG to'liq ochilmasin
            img = ImageOps.exif_transpose(img)
            if img.mode in ('RGBA', 'LA', 'P'):
                img = img.convert('RGBA')
                fon = Image.new('RGB', img.size, 'white')
                fon.paste(img, mask=img.split()[-1])
                img = fon
            img = img.convert('RGB')
            img.thumbnail((RASM_PX, RASM_PX), Image.LANCZOS)
            buf = io.BytesIO()
            img.save(buf, 'JPEG', quality=82)
        url = 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()
        return {'dataUrl': url, 'w': img.width, 'h': img.height}
    except Exception as e:
        logger.warning('[PDF] shaxs %s rasmi o\'qilmadi: %s', person.pk, e)
        return None


def malumot(turi: str) -> dict:
    """Skriptga beriladigan ma'lumot — sayt API'si qaytaradigan ko'rinishda."""
    from apps.persons.models import Family, Person, Reminder
    from apps.persons.serializers import PersonShortSerializer

    shaxslar = list(Person.objects.prefetch_related(
        Prefetch('families_as_husband',
                 queryset=Family.objects.filter(is_active=True).select_related('wife')),
        Prefetch('families_as_wife',
                 queryset=Family.objects.filter(is_active=True).select_related('husband')),
    ).order_by('id'))
    if not shaxslar:
        raise PdfXatosi("Bazada hali shaxslar yo'q.")
    data = {'kind': turi, 'persons': [dict(p) for p in PersonShortSerializer(shaxslar, many=True).data]}
    if turi == 'kitob':
        data['events'] = [
            {'person': r.person_id, 'type': r.type, 'type_display': r.get_type_display(),
             'date': r.date.isoformat() if r.date else None, 'note': r.note}
            for r in Reminder.objects.filter(is_active=True).order_by('date', 'id')
        ]
        data['photos'] = {p.pk: r for p in shaxslar if p.photo and (r := _rasm(p))}
    return data


def kalit(data: dict, bugun) -> str:
    """Ma'lumot o'zgarmagan bo'lsa bir xil. Sana ham kiradi: yosh har kuni o'zgarishi mumkin."""
    matn = json.dumps(data, sort_keys=True, default=str) + str(bugun)
    return hashlib.sha256(matn.encode()).hexdigest()


def yasa(data: dict) -> tuple[bytes, dict]:
    """@returns (PDF baytlari, {fileName, namePt, pages})"""
    node = node_yoli()
    if not node:
        raise PdfXatosi("Serverda Node topilmadi.")
    with tempfile.TemporaryDirectory() as papka:
        chiqish = Path(papka) / 'shajara.pdf'
        try:
            r = subprocess.run(
                [node, '--max-old-space-size=192', str(SKRIPT), str(chiqish)],
                input=json.dumps(data, default=str).encode(), capture_output=True,
                timeout=VAQT_CHEGARASI,
                # Yosh va sanalar server emas, O'zbekiston vaqti bilan.
                # Sirlar (token, kalitlar) bu jarayonga berilmaydi.
                env={'TZ': 'Asia/Tashkent', 'PATH': os.environ.get('PATH', ''),
                     **({'SYSTEMROOT': os.environ['SYSTEMROOT']} if 'SYSTEMROOT' in os.environ else {})},
            )
        except subprocess.TimeoutExpired:
            raise PdfXatosi("Hujjat tuzish juda uzoq cho'zildi.")
        if r.returncode or not chiqish.is_file():
            logger.error('[PDF] kod %s: %s', r.returncode, r.stderr.decode(errors='replace')[-1500:])
            raise PdfXatosi('Hujjat tuzilmadi.')
        return chiqish.read_bytes(), json.loads(r.stdout)
