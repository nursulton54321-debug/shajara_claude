"""
Tug'ilgan va vafot sanalari qoidalari — bitta joyda.

Nega kerak: bu qoidalar ilgari faqat botning suhbat oqimida bor edi,
API da esa umuman yo'q edi. Natijada veb orqali (yoki to'g'ridan
to'g'ri API ga murojaat qilib) kelajakda tug'ilgan yoki tug'ilishidan
oldin vafot etgan odam saqlanardi. Shunday yozuvlar `age` ni manfiy
qilib qo'yadi ("-64 yosh"), eslatmalar ro'yxatini buzadi va
statistikani noto'g'ri hisoblaydi.

Yosh hisobi ham shunday bitta joyga yig'ilgan: apps/persons/yosh.py.
"""
from datetime import date


def sana_xatolari(birth=None, death=None, bugun=None) -> dict:
    """
    Sanalardagi xatolarni {maydon: xabar} ko'rinishida qaytaradi.

    Bo'sh lug'at — xato yo'q. Sanalar `date` yoki None bo'lishi kerak.
    """
    if bugun is None:
        from django.utils import timezone
        bugun = timezone.localdate()

    xatolar = {}

    if birth and birth > bugun:
        xatolar['birth_date'] = "Tug'ilgan sana kelajakda bo'lishi mumkin emas."

    if death:
        if death > bugun:
            xatolar['death_date'] = "Vafot sanasi kelajakda bo'lishi mumkin emas."
        elif birth and death < birth:
            # Bir kunda tug'ilib vafot etish — bo'ladigan holat,
            # shuning uchun teng sanaga ruxsat bor.
            xatolar['death_date'] = "Vafot sanasi tug'ilgan sanadan oldin bo'lishi mumkin emas."

    return xatolar
