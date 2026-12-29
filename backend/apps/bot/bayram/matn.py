"""Tabrik matni va "Menga atalgan tilak" kartochkalari."""
from apps.bot.matn import esc

YIL = 2027

# Callback oynasi 200 belgidan uzun matnni ko'rsatmaydi
TILAKLAR = [
    "🌟 Bu yil siz ko'pdan beri orzu qilgan ish kutilmaganda oson bitadi. Birinchi qadamni yanvardayoq qo'ying!",
    "☕ 2027-yilda qaynoq choy, shirin suhbat va shoshilmaydigan oqshomlar ko'p bo'lsin!",
    "📞 Anchadan beri gaplashmagan yaqiningiz bor-ku? Shu yil birinchi qo'ng'iroqni siz qiling — u kutyapti.",
    "🌱 Bu yil ekkan niholingiz ildiz otadi: farzandmi, hunarmi, yaxshi odatmi — mevasini ko'rasiz.",
    "🏡 Uyingiz mehmonga, dasturxoningiz nonga, yuragingiz xotirjamlikka to'la bo'lsin!",
    "💪 Sog'lik — eng katta boylik. Bu yil tanangiz baquvvat, uyqungiz tinch, kulgingiz baland bo'lsin!",
    "🧭 Yo'lingiz ochiq, hamrohlaringiz vafodor, qaytadigan uyingiz doim iliq bo'lsin!",
    "🤲 Ota-ona duosi shu yil sizga soyabon bo'lsin. Imkon topib, ularni bir quchoqlab qo'ying.",
    "🎶 Bu yil uyingizda to'y qo'shig'i yangrasin, xursandchilik ketma-ket kelsin!",
    "📖 Kattalardan bitta eski voqeani so'rab, yozib qo'ying. Nevaralaringiz sizdan minnatdor bo'ladi.",
    "🌙 Tashvishlar qordek erib ketsin, quvonchlar qor uyumidek yig'ilaversin!",
    "🌳 Siz shu daraxtning kerakli shoxisiz. Siz bor joyda oila to'liq. Baxtli bo'ling!",
]


def tilak(odam_id: int) -> str:
    """Har kimga o'ziniki: qayta bossa ham shu tilak chiqadi."""
    return TILAKLAR[(odam_id * 7 + YIL) % len(TILAKLAR)]


def tabrik_matni(ism: str = '', avlod: int = 0, soni: int = 0, guruh: bool = False) -> str:
    """Animatsiya tagidagi izoh: Telegram chegarasi — 1024 belgi."""
    if guruh:
        salom = "Assalomu alaykum, <b>aziz oilamiz</b>!"
    else:
        salom = f"Assalomu alaykum, aziz <b>{esc(ism.strip()[:60])}</b>!" if ism.strip() else "Assalomu alaykum, <b>aziz yaqinimiz</b>!"
    shajara = (f"Bugun shu daraxtda <b>{avlod} avlod</b>, <b>{soni} nafar</b> yaqinimiz bir-biriga bog'lanib turibdi.\n\n"
               if avlod > 1 and soni > 1 else '')
    return (
        f"🎄✨ <b>YANGI {YIL}-YIL MUBORAK!</b> ✨🎄\n\n"
        f"{salom}\n"
        "Eski yil eshikni ohista yopdi, yangisi qor hidi va umid bilan kirib keldi. ❄️\n\n"
        "<blockquote>🌳 Oila — bir daraxt.\n"
        "Ildizi — bobo-buvilarimiz duosi,\n"
        "tanasi — ota-onamiz mehri,\n"
        "shoxlari — bizlar,\n"
        "yangi kurtaklari — farzandlarimiz.</blockquote>\n"
        f"{shajara}"
        "Yangi yil xonadoningizga olib kelsin:\n"
        "🤍 mustahkam sog'lik\n"
        "🕊 tinchlik va xotirjamlik\n"
        "🍞 to'kin dasturxon, halol baraka\n"
        "☕ bir dasturxon atrofida tez-tez yig'ilish\n\n"
        "🕯 <i>Oramizda yo'q yaqinlarimizni ham duo bilan eslaylik: ular ildizimizda yashaydi.</i>\n\n"
        "Bir-biringizni asrang, bir-biringizga qo'ng'iroq qiling! 💛\n"
        "— <b>Matayev &amp; Abdumannonovlar shajarasi</b>"
    )
