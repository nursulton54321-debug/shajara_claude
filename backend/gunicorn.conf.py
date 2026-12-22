"""
Gunicorn konfiguratsiyasi — Render.com deployment uchun.

MUHIM: workers = 1 bo'lishi SHART!
Bot ConversationHandler holati xotirada saqlanadi.
Bir nechta worker bo'lsa, har xil worker turli so'rovlarni
qabul qilib, holat yo'qoladi va bot to'xtab qoladi.
"""
import os

workers = 1
# Bitta jarayon, lekin bir nechta oqim: AI javobi yoki katta ZIP kutilayotganda
# sayt boshqalarga javob beraveradi. Bot holati jarayon ichida, oqimlar uni
# bo'lishadi — workers=1 sharti buzilmaydi.
worker_class = "gthread"
threads = 4
timeout = 600          # sekin internetdan katta ZIP yuklanishi uzoq ketishi mumkin
graceful_timeout = 60
bind = f"0.0.0.0:{os.environ.get('PORT', '8000')}"
accesslog = "-"
errorlog = "-"
loglevel = "info"


def _run(label, *args):
    """manage.py buyrug'ini ishga tushirib, natijasini logga yozadi."""
    import subprocess, sys
    result = subprocess.run(
        [sys.executable, "manage.py", *args],
        capture_output=True, text=True
    )
    if result.stdout:
        print(f"[gunicorn] {label} stdout:", result.stdout)
    if result.returncode != 0 and result.stderr:
        print(f"[gunicorn] {label} stderr:", result.stderr)
    return result.returncode


def on_starting(server):
    """Har deploy/restart da migration avtomatik qo'llanadi."""
    kod = _run("migrate", "migrate", "--no-input")

    # Migratsiya yiqilsa ishga tushmaymiz.
    #
    # Avval bu xato e'tiborsiz qoldirilardi: ilova eski sxema bilan
    # ko'tarilaverardi va yangi ustunga tegadigan har bir so'rov 500
    # berardi — buni sezish uchun odam bot yoki saytni sinab ko'rishi
    # kerak edi. Endi deploy darhol yiqiladi, Render esa oldingi
    # ishlaydigan versiyani ushlab turadi: ya'ni sayt o'chmaydi,
    # faqat yangi versiya chiqmaydi va logda sabab ko'rinadi.
    if kod != 0:
        import sys
        print(
            "[gunicorn] TO'XTATILDI: migrate yiqildi (kod "
            f"{kod}). Buzuq sxema bilan ishga tushmaymiz.",
            file=sys.stderr, flush=True,
        )
        sys.exit(1)

    # Zahiradan tiklangan bazada ID hisoblagichlari orqada qolgan bo'lishi
    # mumkin — unda yangi yozuv qo'shish "duplicate key" bilan yiqiladi.
    _run("sync_sequences", "sync_sequences")

    # BOOTSTRAP_ADMIN_USERNAME qo'yilgan bo'lsa — o'sha hisob admin qilinadi.
    # Env o'zgaruvchisi yo'q bo'lsa hech narsa qilmaydi.
    # Bu yerdagi xato deployni to'xtatmaydi: admin tayinlash sxema
    # kabi hayotiy emas, saytning qolgan qismi usiz ham ishlaydi.
    # Bo'sh bazada (masalan boshqa provayderga ko'chganda) birinchi
    # admin hisobi yo'q bo'ladi, ochiq ro'yxatdan o'tish esa yopiq —
    # ya'ni saytga kirib bo'lmaydi. BOOTSTRAP_ADMIN_USERNAME va
    # BOOTSTRAP_ADMIN_PASSWORD berilgan bo'lsa hisob shu yerda
    # yaratiladi. Mavjud hisobga tegmaydi.
    if os.environ.get("BOOTSTRAP_ADMIN_USERNAME"):
        _run("bootstrap_admin", "create_default_superuser", "--if-env")
        _run("make_admin", "make_admin", "--if-env")
