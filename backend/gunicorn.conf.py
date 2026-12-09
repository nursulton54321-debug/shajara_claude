"""
Gunicorn konfiguratsiyasi — Render.com deployment uchun.

MUHIM: workers = 1 bo'lishi SHART!
Bot ConversationHandler holati xotirada saqlanadi.
Bir nechta worker bo'lsa, har xil worker turli so'rovlarni
qabul qilib, holat yo'qoladi va bot to'xtab qoladi.
"""
import os

workers = 1
worker_class = "sync"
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
    _run("migrate", "migrate", "--no-input")

    # BOOTSTRAP_ADMIN_USERNAME qo'yilgan bo'lsa — o'sha hisob admin qilinadi.
    # Env o'zgaruvchisi yo'q bo'lsa hech narsa qilmaydi.
    if os.environ.get("BOOTSTRAP_ADMIN_USERNAME"):
        _run("make_admin", "make_admin", "--if-env")
