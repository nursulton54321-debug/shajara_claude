"""
Botdagi statistika chizmalari (Pillow).

Telefonda rasm eni ~360 nuqta bo'lib ko'rinadi, ya'ni 1080 px li chizma
uch baravar kichrayadi. Shuning uchun eng mayda yozuv ham 34 px dan
kichik bo'lmaydi (telefonda ~11 pt).

Ikonkalar rasm fayli (ikonkalar/): serverda emoji shrifti yo'q, emoji
o'rnida bo'sh to'rtburchak chiqardi.
"""
import io
import math
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw

from apps.bot.stat_hisob import OYLAR
from apps.bot.tree_renderer import _font

W, H = 1080, 1350
S = 2                     # ikki baravar katta chizib kichraytiriladi — chetlar silliq
MIN_PX = 34

FON_T, FON_P = (17, 24, 58), (8, 12, 32)
OQ = (244, 247, 255)
XIRA = (186, 198, 232)
KARTA, CHET = (28, 38, 82), (58, 72, 132)
KOK, PUSHTI = (96, 165, 250), (244, 114, 182)
YASHIL, BINAFSHA = (52, 211, 153), (167, 139, 250)
SARIQ, TOQSARIQ, HAVO = (251, 191, 36), (251, 146, 60), (56, 189, 248)

IKONKALAR = Path(__file__).resolve().parent / 'ikonkalar'


@lru_cache(maxsize=64)
def _shrift(px, qalin=True):
    return _font(round(px * S), bold=qalin)


@lru_cache(maxsize=32)
def _ikonka(nomi, px):
    with Image.open(IKONKALAR / f'{nomi}.png') as im:
        return im.convert('RGBA').resize((round(px * S),) * 2, Image.LANCZOS)


def _aralash(a, b, k):
    return tuple(round(x + (y - x) * k) for x, y in zip(a, b))


class Chizma:
    """1080 lik koordinatada chizadi, ichida S baravar katta."""

    def __init__(self, sarlavha, ikonka):
        yolak = Image.new('RGB', (1, 64))
        for y in range(64):
            yolak.putpixel((0, y), _aralash(FON_T, FON_P, y / 63))
        self.im = yolak.resize((W * S, H * S), Image.BILINEAR)
        self.d = ImageDraw.Draw(self.im)
        eni = self.eni(sarlavha, 56)
        x = (W - eni - 100) / 2
        self.ikonka(ikonka, x + 38, 72, 80)
        self.matn(sarlavha, x + 100, 72, 56, OQ, 'lm')

    def eni(self, s, px, qalin=True):
        return self.d.textlength(s, font=_shrift(px, qalin)) / S

    def matn(self, s, x, y, px, rang, tayanch='mm', qalin=True, max_eni=None):
        """max_eni berilsa shrift kichrayadi, lekin MIN_PX dan pastga tushmaydi."""
        while max_eni and px > MIN_PX and self.eni(s, px, qalin) > max_eni:
            px -= 2
        if max_eni and self.eni(s, px, qalin) > max_eni:
            while len(s) > 1 and self.eni(s + '…', px, qalin) > max_eni:
                s = s[:-1]
            s = s.rstrip() + '…'
        self.d.text((x * S, y * S), s, font=_shrift(px, qalin), fill=rang, anchor=tayanch)

    def ikonka(self, nomi, x, y, px):
        im = _ikonka(nomi, px)
        self.im.paste(im, (round((x - px / 2) * S), round((y - px / 2) * S)), im)

    def _q(self, *v):
        return [a * S for a in v]

    def quti(self, x, y, w, h, r, fill=KARTA, chet=CHET, qalinlik=3):
        self.d.rounded_rectangle(self._q(x, y, x + w, y + h), r * S, fill, chet, round(qalinlik * S))

    def doira(self, x, y, r, fill=None, chet=None, qalinlik=0):
        self.d.ellipse(self._q(x - r, y - r, x + r, y + r), fill, chet, round(qalinlik * S))

    def chiziq(self, nuqtalar, rang, qalinlik):
        self.d.line([(x * S, y * S) for x, y in nuqtalar], rang, round(qalinlik * S), joint='curve')
        for x, y in (nuqtalar[0], nuqtalar[-1]):
            self.doira(x, y, qalinlik / 2, rang)

    def odam(self, x, y, h, rang):
        """Kichik odam belgisi, markazi (x, y)."""
        r = h * 0.25
        self.doira(x, y - h * 0.25, r, rang)
        self.d.pieslice(self._q(x - h * .38, y + h * .06, x + h * .38, y + h * .94), 180, 360, rang)

    def tayyor(self) -> bytes:
        buf = io.BytesIO()
        self.im.resize((W, H), Image.LANCZOS).save(buf, 'JPEG', quality=93, subsampling=0)
        return buf.getvalue()


def _foiz(a, b):
    return f'{round(a / b * 100)}%' if b else '0%'


# ── 1. Umumiy: har bir barg — bitta odam ───────────────────────────
def _barglar_joyi(n, cx, cy, rx, ry):
    """n ta doirani ellips ichiga ustma-ust tushirmay joylaydi (ari uyasi tartibi)."""
    r = 64
    while True:
        qadam = 2 * r + max(3, r * .16)
        qator = qadam * .87
        joy = []
        for i in range(-int(ry / qator) - 1, int(ry / qator) + 2):
            siljish = qadam / 2 if i % 2 else 0
            for k in range(-int(rx / qadam) - 1, int(rx / qadam) + 2):
                x, y = k * qadam + siljish, i * qator
                uzoq = math.hypot(x / (rx - r), y / (ry - r))
                if uzoq <= 1:
                    joy.append((uzoq, cx + x, cy + y))
        if len(joy) >= n or r <= 5:
            return r, [(x, y) for _, x, y in sorted(joy)[:n]]
        r -= 1


def umumiy(st) -> bytes:
    c = Chizma("Oilamiz daraxti", 'daraxt')
    cx, cy, rx, ry = 540, 440, 480, 310

    # Tana va shoxlar
    tana = (146, 84, 32)
    c.d.polygon([(x * S, y * S) for x, y in
                 [(492, 850), (512, 640), (505, 520), (575, 520), (568, 640), (588, 850)]], tana)
    c.chiziq([(530, 690), (420, 560), (300, 500)], tana, 22)
    c.chiziq([(550, 690), (660, 560), (780, 500)], tana, 22)
    c.d.ellipse(c._q(330, 832, 750, 872), (30, 58, 62))

    r, joy = _barglar_joyi(st['jami'], cx, cy, rx, ry)
    joy.sort(key=lambda q: -q[1])
    for (x, y), (erkak, vafot) in zip(joy, st['barglar']):
        rang = KOK if erkak else PUSHTI
        if vafot:
            c.doira(x, y, r, _aralash(FON_T, rang, .28), _aralash(FON_T, rang, .75), max(2, r * .09))
            c.odam(x, y, r * 1.15, _aralash(FON_T, rang, .75))
        else:
            c.doira(x, y, r, rang, OQ, max(2, r * .09))
            c.odam(x, y, r * 1.15, OQ)

    c.quti(395, 768, 290, 84, 42, (244, 247, 255), None, 0)
    c.matn(f"{st['jami']} kishi", 540, 811, 50, (23, 32, 74))
    c.matn("Yorqin barg: hayot   ·   Xira barg: vafot etgan", 540, 912, 36, XIRA, qalin=False)

    kartalar = [('erkak', 'Erkak', st['erkak'], KOK), ('ayol', 'Ayol', st['ayol'], PUSHTI),
                ('yurak', 'Hayot', st['tirik'], YASHIL), ('sham', 'Vafot etgan', st['vafot'], BINAFSHA)]
    for i, (ik, nom, son, rang) in enumerate(kartalar):
        x, y = 40 + (i % 2) * 510, 956 + (i // 2) * 188
        c.quti(x, y, 490, 172, 86, KARTA, rang, 4)
        c.doira(x + 86, y + 86, 70, _aralash(KARTA, rang, .3))
        c.ikonka(ik, x + 86, y + 86, 100)
        c.matn(str(son), x + 176, y + 66, 76, rang, 'lm', max_eni=140)
        c.matn(_foiz(son, st['jami']), x + 440, y + 66, 44, OQ, 'rm')
        c.matn(nom, x + 178, y + 128, 40, XIRA, 'lm', max_eni=270)
    return c.tayyor()


# ── 2. Oylar: gul ──────────────────────────────────────────────────
FASLLAR = [('Qish', (11, 0, 1), HAVO), ('Bahor', (2, 3, 4), YASHIL),
           ('Yoz', (5, 6, 7), SARIQ), ('Kuz', (8, 9, 10), TOQSARIQ)]


def oylar(st) -> bytes:
    c = Chizma("Kim qaysi oyda tug'ilgan", 'tort')
    son = st['oylar']
    kop = max(son)
    cx, cy, ichki, tashqi = 540, 590, 118, 372
    rang = {o: r for _, oyl, r in FASLLAR for o in oyl}
    for r in (tashqi, (ichki + tashqi) / 2):
        c.doira(cx, cy, r, None, (44, 56, 108), 2)
    for o, k in enumerate(son):
        b = math.radians(o * 30 - 90)
        r = ichki + 62 + (tashqi - ichki - 62) * (k / kop if kop else 0) if k else ichki + 20
        eng = k and k == kop
        to_ldir = rang[o] if k else (52, 64, 112)
        c.d.pieslice(c._q(cx - r, cy - r, cx + r, cy + r), o * 30 - 90 - 13.2, o * 30 - 90 + 13.2,
                     to_ldir, OQ if eng else None, 5 * S if eng else 0)
        if k:
            q = r - 40
            c.matn(str(k), cx + q * math.cos(b), cy + q * math.sin(b), 50, (16, 22, 52))
        nr = tashqi + 58
        # Yon tomondagi nomlar chetga chiqib ketmasligi uchun ichkariga tayanadi
        c.matn(OYLAR[o][:3] if abs(math.cos(b)) > .8 else OYLAR[o],
               cx + (nr + 10) * math.cos(b), cy + nr * math.sin(b),
               42, OQ if k else XIRA, qalin=bool(k))
    c.doira(cx, cy, ichki - 4, KARTA, CHET, 4)
    c.ikonka('tort', cx, cy, 140)

    eng = [OYLAR[i] for i, k in enumerate(son) if k and k == kop]
    c.quti(40, 1062, 1000, 100, 50, _aralash(FON_P, SARIQ, .2), SARIQ, 4)
    if eng:
        c.matn(f"Eng ko'p: {', '.join(eng)} — {kop} kishi{'dan' if len(eng) > 1 else ''}",
               540, 1112, 48, OQ, max_eni=930)
    else:
        c.matn("Tug'ilgan sanalar hali kiritilmagan", 540, 1112, 44, OQ)
    for i, (nom, oyl, r) in enumerate(FASLLAR):
        x = 40 + i * 255
        c.quti(x, 1186, 235, 124, 30, _aralash(FON_P, r, .22), r, 4)
        c.matn(nom, x + 117, 1222, 40, r)
        c.matn(f'{sum(son[o] for o in oyl)} kishi', x + 117, 1274, 40, OQ, max_eni=215)
    return c.tayyor()


# ── 3. Avlodlar: odamlar qatori + yosh idishlari ───────────────────
def avlodlar(st) -> bytes:
    c = Chizma("Avlodlar va yosh", 'oila')
    A = st['avlodlar']
    tepa, past = 138, 890
    qator = min(96, (past - tepa) / max(1, len(A)))
    px = max(MIN_PX, min(44, qator * .56))
    kop = max((e + a for _, e, a in A), default=1)
    joy_eni = 620
    for i, (n, e, a) in enumerate(A):
        y = tepa + qator * (i + .5)
        rang = _aralash(BINAFSHA, YASHIL, i / max(1, len(A) - 1))
        c.quti(40, y - qator * .43, 1000, qator * .86, qator * .3, _aralash(FON_P, rang, .17), None, 0)
        c.matn(f'{n}-avlod', 66, y, px, rang, 'lm')
        c.matn(str(e + a), 1010, y, px * 1.2, OQ, 'rm')
        # Joy yetsa har bir odam alohida, yetmasa rangli chiziq
        oraliq = min(qator * .8, joy_eni / kop)
        if oraliq >= 20:
            b = min(qator * .74, oraliq * 1.25)
            x0 = 580 - (e + a - 1) * oraliq / 2
            for j in range(e + a):
                c.odam(x0 + j * oraliq, y - b * .02, b, KOK if j < e else PUSHTI)
        else:
            w = max(24, joy_eni * (e + a) / kop)
            m = w * e / (e + a)
            h = qator * .42
            c.quti(580 - w / 2, y - h / 2, w, h, h / 2, PUSHTI, None, 0)
            if e:
                c.quti(580 - w / 2, y - h / 2, max(h, m), h, h / 2, KOK, None, 0)
    c.odam(330, 926, 44, KOK)
    c.matn('erkak', 360, 924, 38, XIRA, 'lm', False)
    c.odam(600, 926, 44, PUSHTI)
    c.matn('ayol', 630, 924, 38, XIRA, 'lm', False)

    c.matn('Hayotdagilar necha yoshda', 540, 992, 46, OQ)
    jami = sum(k for _, k in st['yoshlar'])
    for i, ((nom, k), rang) in enumerate(zip(st['yoshlar'], (HAVO, YASHIL, SARIQ, TOQSARIQ))):
        x, y, w, h = 60 + i * 250, 1034, 210, 210
        # Idish: to'lgan qismi ulushni ko'rsatadi
        niqob = Image.new('L', (w * S, h * S), 0)
        ImageDraw.Draw(niqob).rounded_rectangle([0, 0, w * S - 1, h * S - 1], 46 * S, 255)
        suv = Image.new('RGB', (w * S, h * S), KARTA)
        if jami and k:
            sd = ImageDraw.Draw(suv)
            sath = h * (1 - k / jami * .9) * S
            tolqin = [(q, sath + math.sin(q / (w * S) * 4 * math.pi) * 6 * S) for q in range(0, w * S + 8, 8)]
            sd.polygon([(0, h * S), *tolqin, (w * S, h * S)], _aralash(FON_P, rang, .62))
        c.im.paste(suv, (round(x * S), round(y * S)), niqob)
        c.d.rounded_rectangle(c._q(x, y, x + w, y + h), 46 * S, None, rang, 5 * S)
        c.matn(str(k), x + w / 2, y + 84, 84, OQ)
        c.matn(_foiz(k, jami), x + w / 2, y + 160, 40, OQ)
        c.matn(nom, x + w / 2, y + h + 38, 44, rang)
    return c.tayyor()


# ── 4. Rekordlar: medallar ─────────────────────────────────────────
def _qatorlar(c, s, px, eni):
    """Ismni ko'pi bilan ikki qatorga bo'ladi."""
    if c.eni(s, px) <= eni or ' ' not in s:
        return [s]
    a, b = s.split(' ', 1)
    return [a, b]


def rekordlar(st) -> bytes:
    c = Chizma('Oila rekordlari', 'kubok')
    yoq = {'son': '—', 'ism': "ma'lumot yo'q"}
    k, y, u, f = (st[x] or yoq for x in ('eng_katta', 'eng_yosh', 'uzoq_umr', 'kop_farzand'))
    kartalar = [
        ('toj', 'Eng keksa', k['son'], 'yosh', k['ism'], SARIQ, None),
        ('chaqaloq', 'Eng kichik', y['son'], 'yosh', y['ism'], YASHIL, None),
        ('sham', "Eng uzoq umr", u['son'], 'yil', u['ism'], BINAFSHA, None),
        ('oila', "Eng ko'p farzand", f['son'], 'ta', f['ism'], TOQSARIQ, None),
        ('kamera', 'Rasmi bor', _foiz(st['rasmli'], st['jami']), '', f"{st['rasmli']} / {st['jami']} kishi",
         HAVO, st['rasmli'] / st['jami'] if st['jami'] else 0),
        ('qumsoat', "O'rtacha yosh", st['ortacha'] if st['ortacha'] is not None else '—', 'yosh',
         'hayotdagilar', PUSHTI, None),
    ]
    w, h = 490, 384
    for i, (ik, nom, son, birlik, izoh, rang, ulush) in enumerate(kartalar):
        x, y0 = 40 + (i % 2) * 510, 140 + (i // 2) * 402
        mx = x + w / 2
        c.quti(x, y0 + 40, w, h - 40, 44, _aralash(FON_P, rang, .16), _aralash(FON_P, rang, .7), 4)
        # Medal: tishli doira, kartaning chap yuqori burchagida
        ox, oy, r = x + 98, y0 + 108, 82
        if ulush is None:
            for t in range(16):
                b = t * math.pi / 8
                c.doira(ox + r * math.cos(b), oy + r * math.sin(b), 15, rang)
            c.doira(ox, oy, r, rang)
        else:
            c.doira(ox, oy, r + 12, (52, 64, 112))
            c.d.pieslice(c._q(ox - r - 12, oy - r - 12, ox + r + 12, oy + r + 12), -90, -90 + 360 * ulush, rang)
        c.doira(ox, oy, r - 10, (20, 28, 66))
        c.ikonka(ik, ox, oy, 104)
        # Raqam va birligi medal yonida
        s = str(son)
        px = 98 if len(s) < 3 else 76
        c.matn(s, x + 206, y0 + 158, px, rang, 'ls')
        if birlik and s != '—':
            c.matn(birlik, x + 216 + c.eni(s, px), y0 + 158, 42, OQ, 'ls', max_eni=w - 236 - c.eni(s, px))
        c.matn(nom, mx, y0 + 242, 46, OQ, max_eni=w - 40)
        qat = _qatorlar(c, izoh, 40, w - 40)
        for j, q in enumerate(qat):
            c.matn(q, mx, y0 + (308 if len(qat) == 1 else 298 + j * 48), 40, XIRA, max_eni=w - 40)
    return c.tayyor()


CHIZMALAR = {'umumiy': umumiy, 'oylar': oylar, 'avlodlar': avlodlar, 'rekordlar': rekordlar}
