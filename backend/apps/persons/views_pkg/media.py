"""Bazada saqlangan rasmlarni uzatish."""
from django.http import HttpResponse, HttpResponseNotModified, Http404
from django.views.decorators.cache import cache_control
from django.views.decorators.http import require_safe

from apps.persons.models import MediaFile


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
        raise Http404('Rasm topilmadi')

    etag = f'"{row.size}-{int(row.uploaded_at.timestamp())}"'
    if request.headers.get('If-None-Match') == etag:
        return HttpResponseNotModified()

    resp = HttpResponse(bytes(row.data), content_type=row.content_type)
    resp['Content-Length'] = str(row.size)
    resp['ETag'] = etag
    return resp
