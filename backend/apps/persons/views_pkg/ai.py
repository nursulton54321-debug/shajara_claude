import logging
import re
import time
from ._base import *

log = logging.getLogger(__name__)

# Javob bermayotgan AI xizmati so'rovni ushlab turmasin: bitta urinish
# shuncha kutadi, modellarni navbatma-navbat sinash esa JAMI dan oshmaydi.
AI_KUTISH = 20
AI_JAMI = 40

# ── Gemini / Groq helpers ─────────────────────────────────────────

# Bepul kvota har model uchun alohida: birinchisi tugasa keyingisi ishlaydi.
GEMINI_MODELS_PRIORITY = [
    'gemini-3.8-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash-lite',
    'gemini-flash-latest',
]

GROQ_MODELS_PRIORITY = [
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
]


def _vaqt_ichida(modellar):
    """Modellarni AI_JAMI soniya tugaguncha beradi (birinchisi doim beriladi)."""
    tugash = time.monotonic() + AI_JAMI
    for i, model in enumerate(modellar):
        if i and time.monotonic() > tugash:
            return
        yield model


def _gemini_client():
    api_key = getattr(settings, 'GEMINI_API_KEY', '')
    try:
        # google-generativeai >= 2.0 (yangi SDK)
        from google import genai as google_genai
        return google_genai.Client(api_key=api_key, http_options={'timeout': AI_KUTISH * 1000})
    except (ImportError, AttributeError):
        # google-generativeai 0.x (eski SDK) — wrapper
        import google.generativeai as old_genai
        old_genai.configure(api_key=api_key)
        return old_genai


def _gemini_call(client, prompt, img_bytes=None, img_mime=None):
    last_err = None
    # Yangi SDK (google.genai.Client instance)
    try:
        from google.genai import types as gt
        for model in _vaqt_ichida(GEMINI_MODELS_PRIORITY):
            try:
                contents = (
                    [gt.Part.from_bytes(data=img_bytes, mime_type=img_mime or 'image/jpeg'), prompt]
                    if img_bytes else prompt
                )
                resp = client.models.generate_content(model=model, contents=contents)
                text = resp.text
                if not text:
                    raise Exception(f"{model}: bo'sh javob")
                return text.strip(), model
            except Exception as e:
                last_err = e
                continue
        if last_err:
            raise last_err
    except ImportError:
        pass

    # Eski SDK (google.generativeai module)
    for model in _vaqt_ichida(GEMINI_MODELS_PRIORITY):
        try:
            m = client.GenerativeModel(model)
            if img_bytes:
                import PIL.Image, io
                img = PIL.Image.open(io.BytesIO(img_bytes))
                resp = m.generate_content([img, prompt])
            else:
                resp = m.generate_content(prompt)
            text = resp.text
            if not text:
                raise Exception(f"{model}: bo'sh javob")
            return text.strip(), model
        except Exception as e:
            last_err = e
            continue
    raise last_err


def _gemini_chat(client, system_prompt, history, message):
    last_err = None
    # Yangi SDK
    try:
        from google.genai import types as gt
        for model in _vaqt_ichida(GEMINI_MODELS_PRIORITY):
            try:
                chat_history = [
                    gt.Content(role='user' if h['role'] == 'user' else 'model',
                               parts=[gt.Part(text=h['text'])])
                    for h in history
                ]
                chat = client.chats.create(
                    model=model,
                    config=gt.GenerateContentConfig(system_instruction=system_prompt),
                    history=chat_history,
                )
                resp = chat.send_message(message)
                text = resp.text
                if not text:
                    raise Exception(f"{model}: bo'sh javob")
                return text.strip(), model
            except Exception as e:
                last_err = e
                continue
        if last_err:
            raise last_err
    except ImportError:
        pass

    # Eski SDK
    for model in _vaqt_ichida(GEMINI_MODELS_PRIORITY):
        try:
            m = client.GenerativeModel(model, system_instruction=system_prompt)
            hist = []
            for h in history:
                hist.append({'role': 'user' if h['role'] == 'user' else 'model',
                             'parts': [h['text']]})
            chat = m.start_chat(history=hist)
            resp = chat.send_message(message)
            text = resp.text
            if not text:
                raise Exception(f"{model}: bo'sh javob")
            return text.strip(), model
        except Exception as e:
            last_err = e
            continue
    raise last_err


def _groq_javob(client, model, messages):
    # gpt-oss avval o'ylaydi va o'ylagani ham max_tokens ga kiradi:
    # chegara kichik bo'lsa javobning o'zi bo'sh qaytadi.
    resp = client.chat.completions.create(
        model=model, messages=messages, max_tokens=2048, temperature=0.7,
        reasoning_effort='low')
    text = (resp.choices[0].message.content or '').strip()
    if not text:
        raise Exception(f"{model}: bo'sh javob")
    return text


def _groq_call(prompt, system_prompt=None):
    from groq import Groq
    api_key = getattr(settings, 'GROQ_API_KEY', '')
    if not api_key:
        raise Exception('GROQ_API_KEY sozlanmagan')
    client = Groq(api_key=api_key, timeout=AI_KUTISH, max_retries=0)
    messages = []
    if system_prompt:
        messages.append({'role': 'system', 'content': system_prompt})
    messages.append({'role': 'user', 'content': prompt})
    last_err = None
    for model in _vaqt_ichida(GROQ_MODELS_PRIORITY):
        try:
            return _groq_javob(client, model, messages), f'groq/{model}'
        except Exception as e:
            last_err = e
            continue
    raise last_err


def _groq_chat(system_prompt, history, message):
    from groq import Groq
    api_key = getattr(settings, 'GROQ_API_KEY', '')
    if not api_key:
        raise Exception('GROQ_API_KEY sozlanmagan')
    client = Groq(api_key=api_key, timeout=AI_KUTISH, max_retries=0)
    messages = [{'role': 'system', 'content': system_prompt}]
    for h in history:
        messages.append({'role': h['role'], 'content': h['text']})
    messages.append({'role': 'user', 'content': message})
    last_err = None
    for model in _vaqt_ichida(GROQ_MODELS_PRIORITY):
        try:
            return _groq_javob(client, model, messages), f'groq/{model}'
        except Exception as e:
            last_err = e
            continue
    raise last_err


OPENAI_MODELS_PRIORITY = [
    'gpt-4o',
    'gpt-4o-mini',
    'gpt-3.5-turbo',
]


def _openai_call(prompt, system_prompt=None):
    from openai import OpenAI
    api_key = getattr(settings, 'OPENAI_API_KEY', '')
    if not api_key:
        raise Exception('OPENAI_API_KEY sozlanmagan')
    client = OpenAI(api_key=api_key, timeout=AI_KUTISH, max_retries=0)
    messages = []
    if system_prompt:
        messages.append({'role': 'system', 'content': system_prompt})
    messages.append({'role': 'user', 'content': prompt})
    last_err = None
    for model in _vaqt_ichida(OPENAI_MODELS_PRIORITY):
        try:
            resp = client.chat.completions.create(
                model=model, messages=messages, max_tokens=512, temperature=0.7
            )
            return resp.choices[0].message.content.strip(), f'openai/{model}'
        except Exception as e:
            last_err = e
            continue
    raise last_err


def _ai_call(prompt, system_prompt=None, img_bytes=None, img_mime=None):
    gemini_key = getattr(settings, 'GEMINI_API_KEY', '')
    if gemini_key:
        try:
            client = _gemini_client()
            return _gemini_call(client, prompt, img_bytes=img_bytes, img_mime=img_mime)
        except Exception as e:
            if img_bytes:
                raise e

    groq_key = getattr(settings, 'GROQ_API_KEY', '')
    if groq_key and not img_bytes:
        try:
            return _groq_call(prompt, system_prompt=system_prompt)
        except Exception:
            pass

    raise Exception('Hech qanday AI xizmati ishlamadi')


def _ai_chat(system_prompt, history, message):
    gemini_key = getattr(settings, 'GEMINI_API_KEY', '')
    if gemini_key:
        try:
            client = _gemini_client()
            return _gemini_chat(client, system_prompt, history, message)
        except Exception as e:
            log.warning(f"[AI] Gemini xato: {e}")

    groq_key = getattr(settings, 'GROQ_API_KEY', '')
    log.info(f"[AI] GROQ_API_KEY mavjud: {bool(groq_key)}")
    if groq_key:
        try:
            return _groq_chat(system_prompt, history, message)
        except Exception as e:
            log.warning(f"[AI] Groq xato: {e}")
            raise Exception(f'Groq xato: {e}')

    raise Exception("Hech qanday AI xizmati ishlamadi — GROQ_API_KEY yo'q")


# ── Munosabatni tushuntirish ─────────────────────────────────────
#
# Qarindoshlikni sayt hisoblaydi, AI faqat ravon gap tuzadi. Tashqi xizmatga
# ismlar ketmaydi: odamlar [A], [B], [O1] belgilari bilan yuboriladi, ismlar
# javob kelgach shu yerda qo'yiladi. Javob tekshiruvdan o'tmasa, dasturning
# o'z matni qaytadi.

_QADAM = {
    'up':     {'male': 'otasi', 'female': 'onasi'},
    'down':   {'male': "o'g'li", 'female': 'qizi'},
    'spouse': {'male': 'eri', 'female': 'xotini'},
}
_ZANJIR_MAX = 40
_MUROJAAT = re.compile(
    r"salom|hurmatli|qadrli|\b(?:men|biz|siz|sen)(?:ning|lar\w*|ga|ni|dan|da)?\b"
    r"|\b(?:mening|menga|meni|mendan)\b", re.I)


class _Munosabat:
    """So'rovdagi zanjir. Noto'g'ri bo'lsa ValueError."""

    def __init__(self, d):
        zanjir = d.get('zanjir')
        if not isinstance(zanjir, list) or not 2 <= len(zanjir) <= _ZANJIR_MAX:
            raise ValueError('zanjir')
        self.ab, self.ba = (str(d.get(k) or '').strip()[:200] for k in ('ab', 'ba'))
        if not self.ab or not self.ba:
            raise ValueError('nom')
        oxiri = len(zanjir) - 1
        self.belgilar = ['[A]', *(f'[O{i}]' for i in range(1, oxiri)), '[B]']
        self.ismlar, self.qadamlar = {}, []
        for i, z in enumerate(zanjir):
            if not isinstance(z, dict) or z.get('jins') not in ('male', 'female'):
                raise ValueError('shaxs')
            self.ismlar[self.belgilar[i]] = str(z.get('ism') or '').strip()[:120] or "Noma'lum"
            if i:
                if z.get('dir') not in _QADAM:
                    raise ValueError('qadam')
                self.qadamlar.append(
                    f"{self.belgilar[i]} — {self.belgilar[i - 1]}ning "
                    f"{_QADAM[z['dir']][z['jins']]}.")
        ajdod = d.get('ajdod')
        # Umumiy ajdod faqat ikkalasidan boshqa odam bo'lsa aytiladi
        self.ajdod = ajdod if type(ajdod) is int and 0 < ajdod < oxiri else None

    def asosiy(self):
        gaplar = [f"[B] — [A]ning {self.ba}.", f"[A] esa [B]ning {self.ab}."]
        if self.ajdod is not None:
            gaplar.append(
                f"Ularning eng yaqin umumiy ajdodi — {self.belgilar[self.ajdod]}: "
                f"[A] undan {self.ajdod} avlod, "
                f"[B] esa {len(self.belgilar) - 1 - self.ajdod} avlod keyin turadi.")
        return gaplar

    def sorov(self):
        faktlar = '\n'.join(f'- {g}' for g in self.asosiy() + self.qadamlar)
        return (
            "Shajaradagi ikki qarindosh, [A] va [B], qanday bog'langanini o'zbek tilida "
            "(lotin yozuvida) 2-3 ta sodda gapda tushuntir.\n\n"
            f"Aniq ma'lumotlar:\n{faktlar}\n\n"
            "Qoidalar:\n"
            f"1. Birinchi gap so'zma-so'z shunday bo'lsin: [B] — [A]ning {self.ba}.\n"
            "2. Keyin bu qarindoshlik qaysi oraliq odamlar orqali kelib chiqqanini ayt.\n"
            "3. Odamlarni faqat [A], [B], [O1] kabi belgilar bilan yoz. Belgini o'zgartirma, "
            "ism to'qima.\n"
            "4. Faqat uchinchi shaxsda yoz. Salomlashma, hech kimga murojaat qilma, "
            "\"men\", \"biz\", \"siz\" so'zlarini ishlatma.\n"
            "5. Yuqorida yo'q ma'lumotni qo'shma. Emoji, sarlavha va ro'yxat bo'lmasin."
        )

    def ismli(self, matn):
        return re.sub(r'\[(?:A|B|O\d+)\]', lambda m: self.ismlar[m[0]], matn)

    def shablon(self):
        return self.ismli(' '.join(self.asosiy()))

    def tekshir(self, matn):
        """AI javobi yaroqli bo'lsa ismlar qo'yilgan matn, aks holda None."""
        matn = re.sub(r"[ʻʼ‘’`´]", "'", (matn or '').replace('*', ''))
        matn = re.sub(r'\]\s*-?(ning|ni|ga|dan|da)\b', r']\1', re.sub(r'\s+', ' ', matn)).strip()
        belgilar = set(re.findall(r'\[[^\]]*\]', matn))
        if (not {'[A]', '[B]'} <= belgilar or not belgilar <= set(self.ismlar)
                or len(matn) > 1200 or _MUROJAAT.search(matn)):
            return None
        # Asosiy da'vo so'zma-so'z turishi shart: yo'nalish ham shunda saqlanadi
        if f'[A]ning {self.ba}' not in matn and f'[B]ning {self.ab}' not in matn:
            return None
        return self.ismli(matn)


# ── Views ─────────────────────────────────────────────────────────

class AiExplainView(APIView):
    # Ilgari AllowAny va cheklovsiz edi: begona odam takror so'rov
    # yuborib pullik AI kvotasini yoqib yuborishi mumkin edi.
    permission_classes = [IsAuthenticated]
    throttle_scope = 'ai'

    def post(self, request):
        try:
            m = _Munosabat(request.data)
        except ValueError:
            return Response({'error': "Munosabat ma'lumoti noto'g'ri. Sahifani yangilang."}, status=400)

        if getattr(settings, 'GEMINI_API_KEY', '') or getattr(settings, 'GROQ_API_KEY', ''):
            try:
                javob, used_model = _ai_call(m.sorov())
                text = m.tekshir(javob)
                if text:
                    return Response({'text': text, 'source': used_model})
                log.warning(f"[AiExplain] {used_model} javobi tekshiruvdan o'tmadi")
            except Exception as e:
                log.warning(f"[AiExplain] AI xato, dastur matni beriladi: {e}")
        return Response({'text': m.shablon(), 'source': 'template'})


class AiExplainGptView(APIView):
    """ChatGPT orqali qarindoshlik tushuntirishi."""
    permission_classes = [IsAuthenticated]
    throttle_scope = 'ai'

    def post(self, request):
        try:
            m = _Munosabat(request.data)
        except ValueError:
            return Response({'error': "Munosabat ma'lumoti noto'g'ri."}, status=400)

        openai_key = getattr(settings, 'OPENAI_API_KEY', '')
        if not openai_key:
            return Response({'error': 'OPENAI_API_KEY sozlanmagan', 'source': 'no_key'}, status=503)

        try:
            javob, used_model = _openai_call(m.sorov())
            text = m.tekshir(javob)
            if not text:
                return Response({'text': m.shablon(), 'source': 'template'})
            return Response({'text': text, 'source': used_model})
        except Exception as e:
            err_str = str(e)
            log.warning(f"[AiExplainGpt] xato: {e}")
            if '429' in err_str or 'quota' in err_str.lower() or 'RateLimitError' in err_str:
                return Response({'error': 'OpenAI API kredit tugagan. platform.openai.com/billing', 'source': 'quota_exceeded'}, status=429)
            return Response({'error': err_str[:200], 'source': 'error'}, status=502)


class OcrView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = 'ai'

    def post(self, request):
        img = request.FILES.get('image')
        if not img:
            return Response({'error': 'Rasm yuklanmadi'}, status=400)

        api_key = getattr(settings, 'GEMINI_API_KEY', '')
        if not api_key:
            return Response({'error': 'OCR uchun GEMINI_API_KEY kerak.', 'source': 'no_api'}, status=503)

        try:
            import re
            client    = _gemini_client()
            img_bytes = img.read()
            mime_type = img.content_type or 'image/jpeg'
            prompt = (
                "Bu hujjat/rasmdan quyidagi ma'lumotlarni JSON formatida chiqar:\n"
                "- full_name: to'liq ism-familiya-otasining ismi\n"
                "- birth_date: tug'ilgan sana YYYY-MM-DD formatida (topa olmasang null)\n"
                "- birth_place: tug'ilgan joy (topa olmasang null)\n"
                "- gender: 'male' yoki 'female' (topa olmasang null)\n"
                "- notes: boshqa foydali ma'lumotlar (ixtiyoriy)\n\n"
                "MUHIM: Faqat JSON qaytardir, boshqa hech narsa yozma.\n"
                "Misol: {\"full_name\": \"Karimov Ali Vohidovich\", \"birth_date\": \"1990-05-20\", "
                "\"birth_place\": \"Toshkent shahri\", \"gender\": \"male\", \"notes\": \"\"}"
            )
            raw, used_model = _gemini_call(client, prompt, img_bytes=img_bytes, img_mime=mime_type)
            m = re.search(r'```(?:json)?\s*(\{.*?\})\s*```', raw, re.DOTALL)
            if not m:
                m = re.search(r'\{.*\}', raw, re.DOTALL)
            if m:
                import json as _json
                json_str = m.group(1) if m.lastindex else m.group()
                data = _json.loads(json_str)
                return Response({'data': data, 'source': f'gemini/{used_model}'})
            return Response({'error': 'AI javob tushunarsiz', 'raw': raw}, status=422)
        except Exception as e:
            err_str = str(e)
            if '429' in err_str or 'RESOURCE_EXHAUSTED' in err_str:
                return Response({'error': "Gemini API kvotasi tugagan.", 'source': 'quota_exceeded'}, status=429)
            if '403' in err_str or 'PERMISSION_DENIED' in err_str:
                return Response({'error': "API kaliti noto'g'ri yoki ruxsat yo'q.", 'source': 'auth_error'}, status=403)
            return Response({'error': f'AI xatosi: {err_str[:200]}'}, status=500)


class AiChatView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = 'ai'

    def _find_person_in_db(self, user, message):
        msg_lower = message.lower()
        persons = Person.objects.all()
        best = None
        best_score = 0
        for p in persons:
            name_parts = p.full_name.lower().split()
            score = sum(1 for part in name_parts if len(part) > 2 and part in msg_lower)
            if score > best_score:
                best_score = score
                best = p
        return best if best_score >= 2 else None

    def post(self, request):
        message      = request.data.get('message', '').strip()
        history      = request.data.get('history', [])
        ctx          = request.data.get('context', {})
        if not message:
            return Response({'error': "Xabar bo'sh"}, status=400)

        user         = request.user
        user_name    = user.get_full_name() or user.username
        total        = ctx.get('total_persons', 0)
        current_page = ctx.get('page', '')
        persons_list = ctx.get('persons', [])

        plist_str = ', '.join(
            f"{p['name']} ({p.get('birth_year') or '?'})"
            for p in persons_list[:40]
        ) if persons_list else "Ma'lumot yuborilmagan."

        found_person = self._find_person_in_db(user, message)
        is_person_query = any(w in message.lower() for w in [
            'haqida', 'kim', "ma'lumot", "tug'ilgan", 'yoshi', 'qayer'
        ])
        if found_person and is_person_query:
            p = found_person
            lines = [f"👤 **{p.full_name}** haqida ma'lumot:"]
            lines.append(f"• Tug'ilgan sana: {p.birth_date if p.birth_date else 'kiritilmagan'}")
            if p.birth_place:
                lines.append(f"• Tug'ilgan joy: {p.birth_place}")
            lines.append(f"• Jins: {'Erkak 👨' if p.gender == 'male' else 'Ayol 👩' if p.gender == 'female' else 'kiritilmagan'}")
            if p.death_date:
                lines.append(f"• Vafot sanasi: {p.death_date}")
            if p.phone:
                lines.append(f"• Telefon: {p.phone}")
            lines.append("\n💡 Qarindoshlik ma'lumoti uchun /relationship sahifasiga o'ting.")
            return Response({'text': '\n'.join(lines), 'source': 'db_direct'})

        person_data_str = ''
        if found_person:
            p = found_person
            fields = [f"Ismi: {p.full_name}"]
            if p.birth_date:  fields.append(f"Tug'ilgan sana: {p.birth_date}")
            if p.birth_place: fields.append(f"Tug'ilgan joy: {p.birth_place}")
            if p.gender:      fields.append(f"Jins: {'Erkak' if p.gender == 'male' else 'Ayol'}")
            person_data_str = "\n\nDB MA'LUMOTI:\n" + "\n".join(fields)
            person_data_str += "\nOTA/ONA/FARZAND MA'LUMOTI YO'Q — bu haqda hech narsa yozma."

        system_prompt = f"""Sen "Shajara" oila daraxti ilovasining AI yordamchisisisan.

FOYDALANUVCHI: {user_name}
JORIY SAHIFA: {current_page}
OILADAGI JAMI A'ZOLAR: {total} ta

ILOVA BO'LIMLARI:
🌲 /tree — Vizual oila daraxti
👥 /persons — Barcha a'zolar ro'yxati
➕ /persons/add — Yangi shaxs qo'shish
📊 /statistics — Tahlil va grafiklar
🔗 /relationship — Qarindoshlikni hisoblash
👤 /my-profile — O'z profilingni bog'lash
🔔 /notifications — Tug'ilgan kun eslatmalari

OILADAGI A'ZOLAR:
{plist_str}{person_data_str}

QATIY QOIDALAR:
1. O'zbekcha javob ber, qisqa va aniq (2-4 gap)
2. Shaxs haqida SO'RALGANDA: FAQAT "DB MA'LUMOTI" bo'limini ishlat
3. Ota, ona, aka, uka, farzand munosabatlarini HECH QACHON o'zingdan TO'QIMA
4. Qarindoshlik bilmoqchi bo'lsa: "/relationship sahifasiga o'ting" de
5. Bazada yo'q ma'lumotni ixtiro qilma"""

        try:
            text, used_model = _ai_chat(system_prompt, history[-12:], message)
            return Response({'text': text, 'source': used_model})
        except Exception as e:
            err_str = str(e)
            if '429' in err_str or 'RESOURCE_EXHAUSTED' in err_str:
                return Response({
                    'text': "⚠️ AI kvotasi tugagan.\n\nGroq bepul kaliti oling: https://console.groq.com/keys",
                    'source': 'quota_error',
                })
            return Response({'text': f"⚠️ Xato: {err_str[:200]}", 'source': 'server_error'})


class AiStatusView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = 'ai'   # har so'rov haqiqiy AI chaqiruvi

    def get(self, request):
        api_key = getattr(settings, 'GEMINI_API_KEY', '')
        if not api_key:
            return Response({'status': 'no_key', 'message': 'GEMINI_API_KEY sozlanmagan.'})
        try:
            client    = _gemini_client()
            text, mdl = _gemini_call(client, 'Salom! Qisqa test.')
            return Response({
                'status':  'ok',
                'model':   mdl,
                'message': f"✅ AI ishlaydi! Model: {mdl}",
                'sample':  text[:60],
            })
        except Exception as e:
            err = str(e)
            if '429' in err or 'RESOURCE_EXHAUSTED' in err:
                return Response({'status': 'quota_exceeded', 'message': "⚠️ Kvota tugagan."})
            if '403' in err or 'PERMISSION_DENIED' in err:
                return Response({'status': 'invalid_key', 'message': "❌ API kalit noto'g'ri."})
            return Response({'status': 'error', 'message': err[:200]})
