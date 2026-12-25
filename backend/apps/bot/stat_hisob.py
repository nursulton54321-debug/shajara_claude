"""Botdagi statistika chizmalari uchun raqamlar (bazadan bitta o'qishda)."""
from collections import Counter, deque

from apps.persons.yosh import yosh_hisobla

OYLAR = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
         'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr']
YOSH_GURUHLARI = [("0–18", 0, 18), ("19–35", 19, 35), ("36–60", 36, 60), ("60+", 61, 999)]


def avlodlar(shaxslar, juftlar) -> dict[int, int]:
    """
    Har bir shaxsning avlod raqami (1 dan) — saytdagi daraxt bilan bir xil:
    ota-onadan keyingi avlod; ota-onasi bazada yo'q kelin-kuyov juftiniki.
    """
    bor = {p.id for p in shaxslar}
    farzand = {i: [] for i in bor}
    kirish = dict.fromkeys(bor, 0)
    for p in shaxslar:
        for ota in (p.father_id, p.mother_id):
            if ota in bor:
                farzand[ota].append(p.id)
                kirish[p.id] += 1
    ildizsiz = {i for i, n in kirish.items() if not n}
    gen = dict.fromkeys(bor, 1)
    navbat = deque(ildizsiz)
    while navbat:
        i = navbat.popleft()
        for k in farzand[i]:
            gen[k] = max(gen[k], gen[i] + 1)
            kirish[k] -= 1
            if not kirish[k]:
                navbat.append(k)
    ozgardi = True
    while ozgardi:
        ozgardi = False
        for a, b in juftlar:
            for x, y in ((a, b), (b, a)):
                if x in ildizsiz and y in bor and gen[y] > gen[x]:
                    gen[x] = gen[y]
                    ozgardi = True
    return gen


def hisobla(bugun) -> dict:
    from apps.persons.models import Family, Person

    P = list(Person.objects.only(
        'id', 'gender', 'birth_date', 'death_date', 'deceased', 'father_id', 'mother_id',
        'last_name', 'first_name', 'photo').order_by('id'))
    juftlar = list(Family.objects.filter(is_active=True).values_list('husband_id', 'wife_id'))
    gen = avlodlar(P, juftlar)

    def ism(p):
        return f"{p.last_name or ''} {p.first_name or ''}".strip()

    tirik = [p for p in P if not p.is_deceased]
    yosh = [(yosh_hisobla(p.birth_date, bugun), p) for p in tirik if p.birth_date]
    yosh = [(y, p) for y, p in yosh if y is not None and y >= 0]
    umr = [(yosh_hisobla(p.birth_date, p.death_date), p) for p in P if p.birth_date and p.death_date]
    umr = [(y, p) for y, p in umr if y is not None and y >= 0]

    bolalar = Counter(i for p in P for i in (p.father_id, p.mother_id) if i)
    nomi = {p.id: ism(p) for p in P}
    kop = [i for i in bolalar if i in nomi]
    kop_id = min(kop, key=lambda i: (-bolalar[i], i)) if kop else None

    oylar = [0] * 12
    for p in P:
        if p.birth_date:
            oylar[p.birth_date.month - 1] += 1

    qator = {}
    for p in P:
        qator.setdefault(gen[p.id], [0, 0])[0 if p.gender == 'male' else 1] += 1

    def rekord(juft):
        return {'son': juft[0], 'ism': ism(juft[1])} if juft else None

    # Teng bo'lsa kattaroq/kichikrogi tug'ilgan sana bilan aniqlanadi
    return {
        'jami': len(P),
        'erkak': sum(p.gender == 'male' for p in P),
        'ayol': sum(p.gender != 'male' for p in P),
        'tirik': len(tirik),
        'vafot': len(P) - len(tirik),
        'rasmli': sum(bool(p.photo) for p in P),
        'ortacha': round(sum(y for y, _ in yosh) / len(yosh)) if yosh else None,
        # Barglar: avval katta avlodlar (tana yonida), keyin yoshlar (tepada)
        'barglar': [(p.gender == 'male', p.is_deceased)
                    for p in sorted(P, key=lambda p: (not p.is_deceased, gen[p.id], p.id))],
        'oylar': oylar,
        'avlodlar': [(n, *qator[n]) for n in sorted(qator)],
        'yoshlar': [(nom, sum(a <= y <= b for y, _ in yosh)) for nom, a, b in YOSH_GURUHLARI],
        'eng_katta': rekord(min(yosh, key=lambda x: x[1].birth_date) if yosh else None),
        'eng_yosh': rekord(max(yosh, key=lambda x: x[1].birth_date) if yosh else None),
        'uzoq_umr': rekord(max(umr, key=lambda x: (x[0], -x[1].id)) if umr else None),
        'kop_farzand': {'son': bolalar[kop_id], 'ism': nomi[kop_id]} if kop_id else None,
    }
