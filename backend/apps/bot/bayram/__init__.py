"""
Yangi yil tabrigi — VAQTINCHA. Bayramdan keyin olib tashlash tartibi:
  1. shu papka o'chiriladi;
  2. `bayram` so'zi bor joylar tozalanadi: scheduler.py (_bayram, _ishlat_bayram),
     views.py (_register_handlers), tests.py (YangiYilTests);
  3. models.TabrikXabari migratsiya bilan o'chiriladi.
BotGuruh, /guruh buyrug'i va jadvalni tiklash QOLADI: ular bayramga bog'liq emas.
Saytdagi bezak alohida: frontend/src/bayram/bayram.js.
"""
