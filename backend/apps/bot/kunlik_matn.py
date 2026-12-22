"""
Kunlik eslatma xabarining matni.

Botning menyusidagi "Eslatmalar" ro'yxatidan ataylab ajratilgan:
u ro'yxatni ko'rib chiqish uchun (17 turdagi voqea, kelasi hafta
ham ko'rinadi), bu yer esa har kuni ertalab o'zi kelib tushadigan
xabar. Shuning uchun faqat uch turi qoladi — tug'ilgan kun, vafot
etgan kun va xotira kuni — va matn gap bo'lib yoziladi, ro'yxat emas.

Vafot etgan odam haqida "35 yoshga to'ldi" deyish uni tirikdek
ko'rsatadi, shuning uchun jumlalar ikkiga bo'linadi: tirikka
tabrik, vafot etganga xotira.
"""
import html
from datetime import date

# Kunlik xabarga tushadigan turlar. Qolgan 14 turi (to'y, maktab,
# ish, sayohat...) menyudagi ro'yxatda ko'rinadi, lekin har kuni
# ertalab hammaga yuborilmaydi.
TURLAR = ('birthday', 'death', 'memorial')

OYLAR = [
    'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
    'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
]
KUNLAR = [
    'dushanba', 'seshanba', 'chorshanba', 'payshanba',
    'juma', 'shanba', 'yakshanba',
]

CHIZIQ = '━━━━━━━━━━━━━━━━'


def sana_matni(kun: date) -> str:
    """13-dekabr, shanba"""
    return f"{kun.day}-{OYLAR[kun.month - 1]}, {KUNLAR[kun.weekday()]}"


def _belgi(jins: str) -> str:
    return '👨' if jins == 'male' else '👩'


def _t(matn) -> str:
    """
    Xabar HTML bilan yuboriladi. Ism ham, izoh ham foydalanuvchi
    yozgan matn — ichida `<` yoki `&` bo'lsa Telegram butun xabarni
    rad etadi, shuning uchun qochiriladi.
    """
    return html.escape(str(matn or ''))


def _yillar(son: int, birlik: str) -> str:
    """O'zbekchada son ko'plik qo'shimchasini o'zgartirmaydi."""
    return f"{son} {birlik}"


def ajrat(items: list[dict]) -> tuple[list, list, list, list]:
    """
    Bugungi eslatmalarni to'rt guruhga bo'ladi:
    tirikning tug'ilgan kuni, vafot etganning tug'ilgan kuni,
    vafot etgan kuni, xotira kuni.
    """
    tabrik, xotira_tugilgan, xotira_vafot, xotira_kuni = [], [], [], []
    for it in items:
        if it.get('days_until') != 0:
            continue
        tur = it.get('type')
        if tur not in TURLAR:
            continue
        if tur == 'death':
            xotira_vafot.append(it)
        elif tur == 'memorial':
            xotira_kuni.append(it)
        elif it.get('vafot_etgan'):
            xotira_tugilgan.append(it)
        else:
            tabrik.append(it)
    return tabrik, xotira_tugilgan, xotira_vafot, xotira_kuni


def _yosh(it: dict, bugun: date):
    """Bugun to'ladigan yosh. Asl sana bo'lmasa None."""
    asl = it.get('asl_sana')
    if not asl:
        return None
    from apps.persons.yosh import yosh_hisobla
    # Bugun tug'ilgan kuni, ya'ni yosh aynan to'ladi
    return yosh_hisobla(asl, bugun)


def kunlik_matn(items: list[dict], bugun: date = None) -> str | None:
    """
    Kunlik xabar matni. Bugun eslatma bo'lmasa None — bo'sh xabar
    yuborilmaydi (har kuni "bugun hech kim yo'q" degan xabar
    foydalanuvchini bezdiradi).
    """
    if bugun is None:
        from django.utils import timezone
        bugun = timezone.localdate()

    tabrik, xotira_tugilgan, xotira_vafot, xotira_kuni = ajrat(items)
    if not (tabrik or xotira_tugilgan or xotira_vafot or xotira_kuni):
        return None

    q = [f"🌅  <b>{sana_matni(bugun)}</b>", CHIZIQ]

    # ── Tirik: tabrik ──
    if tabrik:
        q.append('')
        q.append("🎂  <b>BUGUN TUG'ILGAN KUN</b>")
        for it in tabrik:
            yosh = _yosh(it, bugun)
            q.append('')
            q.append(f"{_belgi(it['gender'])}  <b>{_t(it['person_name'])}</b>")
            if yosh is not None:
                q.append(f"     Bugun <b>{_yillar(yosh, 'yoshga')}</b> to'ldi!")
            q.append("     🎉  Tug'ilgan kuni bilan tabriklaymiz!")

    # ── Vafot etgan, lekin bugun tug'ilgan kuni ──
    if xotira_tugilgan:
        q.append('')
        q.append("🕯  <b>XOTIRA — tug'ilgan kuni</b>")
        for it in xotira_tugilgan:
            yosh = _yosh(it, bugun)
            q.append('')
            q.append(f"{_belgi(it['gender'])}  <b>{_t(it['person_name'])}</b>")
            if yosh is not None:
                q.append(f"     Bugun <b>{_yillar(yosh, 'yoshga')}</b> to'lar edi.")
            q.append('     🤲  Yorug\' qabrida tinch yotsin.')

    # ── Vafot etgan kuni ──
    if xotira_vafot:
        q.append('')
        q.append('🌿  <b>XOTIRA — vafot etgan kuni</b>')
        for it in xotira_vafot:
            asl = it.get('asl_sana')
            yil = (bugun.year - asl.year) if asl else None
            q.append('')
            q.append(f"{_belgi(it['gender'])}  <b>{_t(it['person_name'])}</b>")
            if yil:
                q.append(f"     Vafotiga <b>{_yillar(yil, 'yil')}</b> bo'ldi.")
            q.append('     🤲  Alloh rahmat qilsin.')

    # ── Xotira kuni (alohida belgilangan sana) ──
    # Bu tur odamning vafot sanasi emas, oilada belgilangan xotira
    # kuni. Shuning uchun "necha yil" emas, izohi ko'rsatiladi.
    if xotira_kuni:
        q.append('')
        q.append('🕊  <b>XOTIRA KUNI</b>')
        for it in xotira_kuni:
            q.append('')
            q.append(f"{_belgi(it['gender'])}  <b>{_t(it['person_name'])}</b>")
            izoh = (it.get('note') or '').strip()
            if izoh:
                q.append(f"     <i>{_t(izoh)}</i>")
            q.append('     🤲  Xotirasi qalbimizda.')

    q.append('')
    q.append(CHIZIQ)
    q.append('<i>Shajara — oilamiz xotirasi</i>')
    return '\n'.join(q)


def push_xabarlari(items: list[dict], bugun: date) -> list[dict]:
    """
    O'sha eslatmalar brauzer bildirishnomasi uchun: har shaxsga bittadan.

    Bildirishnoma HTML emas, oddiy matn — bu yerda qochirish kerak emas.
    """
    tabrik, xotira_tugilgan, xotira_vafot, xotira_kuni = ajrat(items)
    xabarlar = []

    def qosh(it, sarlavha, izoh):
        ism = it['person_name']
        xabarlar.append({
            'title': sarlavha,
            'body':  f"{ism} — {izoh}" if izoh else ism,
            'url':   f"/persons/{it['person_id']}",
        })

    for it in tabrik:
        yosh = _yosh(it, bugun)
        qosh(it, "🎂 Bugun tug'ilgan kun!", f"{yosh} yoshga to'ldi" if yosh else '')
    for it in xotira_tugilgan:
        yosh = _yosh(it, bugun)
        qosh(it, "🕯 Xotira — tug'ilgan kuni", f"{yosh} yoshga to'lar edi" if yosh else '')
    for it in xotira_vafot:
        asl = it.get('asl_sana')
        yil = (bugun.year - asl.year) if asl else None
        qosh(it, '🌿 Xotira — vafot etgan kuni', f"vafotiga {yil} yil bo'ldi" if yil else '')
    for it in xotira_kuni:
        qosh(it, '🕊 Xotira kuni', (it.get('note') or '').strip())
    return xabarlar
