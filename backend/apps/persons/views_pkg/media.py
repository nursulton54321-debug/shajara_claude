"""Bazada saqlangan rasmlarni uzatish."""
import logging

from django.http import (
    HttpResponse, HttpResponseNotModified, HttpResponseForbidden, Http404,
)
from django.views.decorators.cache import cache_control
from django.views.decorators.http import require_safe

from apps.persons.models import MediaFile, Person
from apps.persons.media_sign import tekshir

logger = logging.getLogger(__name__)


def _ruxsat(request, path) -> bool:
    """
    Rasmni ko'rsatish mumkinmi.

    Brauzerdagi `<img>` so'roviga JWT qo'shilmaydi, shuning uchun asosiy
    yo'l — manzildagi imzo. Admin panelidan (sessiya bilan) kirgan
    foydalanuvchi uchun imzosiz ham ochiladi.
    """
    if tekshir(path, request.GET.get('sig', '')):
        return True
    return bool(getattr(request, 'user', None) and request.user.is_authenticated)


@require_safe
@cache_control(private=True, max_age=60 * 60 * 24 * 7)
def serve_media(request, path):
    """
    /media/<nom> — faylni bazadan o'qib qaytaradi.

    Himoya: havola imzolangan bo'lishi shart (apps.persons.media_sign).
    Imzoni faqat server yasaydi, ya'ni rasmni API orqali havolani olgan
    odamgina ko'radi. Ilgari bu manzil butunlay ochiq edi va rasm nomini
    topgan begona odam oila suratlarini yuklab olishi mumkin edi.

    Kesh `private`: imzo foydalanuvchiga berilgan havolaning bir qismi,
    uni umumiy proksi keshiga qo'yib bo'lmaydi.
    """
    if not _ruxsat(request, path):
        return HttpResponseForbidden('Imzosiz havola')

    row = (MediaFile.objects
           .filter(name=path)
           .only('data', 'content_type', 'size', 'uploaded_at')
           .first())
    if row is None:
        _forget_missing(path)
        raise Http404('Rasm topilmadi')

    etag = f'"{row.size}-{int(row.uploaded_at.timestamp())}"'
    if request.headers.get('If-None-Match') == etag:
        return HttpResponseNotModified()

    resp = HttpResponse(bytes(row.data), content_type=row.content_type)
    resp['Content-Length'] = str(row.size)
    resp['ETag'] = etag
    return resp


def _forget_missing(path):
    """
    Fayl bazada yo'q — demak u butunlay yo'qolgan (eski serverdan ko'chirish,
    chala tiklangan ZIP va hokazo). Shaxsdagi o'lik havolani tozalaymiz,
    shunda interfeys buzilgan rasm o'rniga ikonka ko'rsatadi va bu so'rov
    qayta takrorlanmaydi.
    """
    try:
        n = Person.objects.filter(photo=path).update(photo=None)
        if n:
            logger.info("Yo'qolgan rasm havolasi tozalandi: %s (%s ta shaxs)", path, n)
    except Exception:
        logger.exception("Rasm havolasini tozalab bo'lmadi: %s", path)
