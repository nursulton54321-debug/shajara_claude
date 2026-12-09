"""Bazada saqlangan rasmlarni uzatish."""
import logging

from django.http import HttpResponse, HttpResponseNotModified, Http404
from django.views.decorators.cache import cache_control
from django.views.decorators.http import require_safe

from apps.persons.models import MediaFile, Person

logger = logging.getLogger(__name__)


@require_safe
@cache_control(public=True, max_age=60 * 60 * 24 * 365, immutable=True)
def serve_media(request, path):
    """
    /media/<nom> — faylni bazadan o'qib qaytaradi.

    Rasm nomi o'zgarmaguncha mazmuni ham o'zgarmaydi, shuning uchun
    brauzer uni bir yil keshlaydi va qayta so'ramaydi — sahifa tez ochiladi.
    """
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
