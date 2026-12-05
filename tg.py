# -*- coding: utf-8 -*-
# TREND RADAR v1.1 — Telegram: оформлення повідомлень і відправка
import os, html, requests

VERSION = "TREND RADAR v1.1"
TOK = os.environ.get("TG_TOKEN")
CHAT = os.environ.get("TG_CHAT")

CAT = {"finance": "💰 Фінанси", "goods": "🛍 Товари", "people": "👤 Люди", "events": "📰 Події", "fashion": "👗 Мода",
       "crypto": "🪙 Крипта", "tech": "💻 Техніка", "auto": "🚗 Авто", "toys": "🧸 Іграшки", "food": "🍔 Їжа",
       "fun": "🎬 Розваги", "other": "📦 Інше", "watch": "⭐ Мій список"}
DEFAULT_FAV = ["finance", "goods", "people", "events", "fashion"]
STG = {"🌱": "ЗАРОДЖУЄТЬСЯ", "🚀": "РОСТЕ", "🔥": "ПІК", "📉": "СПАДАЄ", "💀": "ЗГАС", "🆕": "НОВА ТЕМА", "—": "СПОКІЙ"}
IDEA = {
    "finance": "розбір компанії чи людини для контенту. Не торговий сигнал: хайп часто вже в ціні.",
    "goods": "перепродаж, аналоги, аксесуари, набори. Глянь дефіцит і ціни на eBay.",
    "people": "відео чи пост «хто це і чому всі говорять», підбірки, цитати.",
    "events": "пояснення «що сталось», хронологія. Мерч — лише якщо тема не трагічна.",
    "fashion": "принти й мерч у стилі тренду (без чужих логотипів), перепродаж, аналоги.",
    "crypto": "контент і спостереження. Не торговий сигнал: у мемкоїнах дуже високий ризик втрат.",
    "tech": "огляди, гайди, аксесуари, перепродаж дефіцитних пристроїв.",
    "auto": "запчастини, тюнінг-аксесуари, огляди, перепродаж.",
    "toys": "ранній вхід до піку: перепродаж, аксесуари, аналоги.",
    "food": "рецепти-контент, інгредієнти, набори «зроби сам».",
    "fun": "реакції, огляди, квізи, свій фан-контент (без захищених персонажів).",
    "other": "контент «що це і чому всі шукають».",
    "watch": "стеж за стадією: найкращий момент — 🌱/🚀, до піку.",
}
MONTHS = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня",
          "листопада", "грудня"]
SEP = "\n\n━━━━━━━━━━\n\n"
MENU_KB = [[{"text": "📋 Меню", "callback_data": "m"}]]


def e(s):
    return html.escape(str(s or ""), quote=False)


def num(n):
    n = n or 0
    if n >= 1e6:
        return f"{n / 1e6:.1f} млн"
    if n >= 1e3:
        return f"{n / 1e3:.0f} тис."
    return str(int(n))


def times(r):
    return "×50+" if r >= 50 else f"×{r:g}"


def date_ua(d):
    return f"{d.day} {MONTHS[d.month - 1]}"


def topic(x):
    name = x.get("n") or x["t"]
    out = [f"{x['stage']} <b>{STG.get(x['stage'], '')}</b> · {CAT.get(x.get('cat'), '')}",
           f"<b>{e(name)}</b>" + (f" — {e(x['desc'])}" if x.get("desc") else "")]
    if x.get("new"):
        out.append(f"📈 нова стаття у Вікіпедії · {num(x['last'])} переглядів за добу")
    else:
        out.append(f"📈 інтерес {times(x['ratio'])} від звичайного · {num(x['last'])} переглядів за добу")
    s = x.get("sim")
    if s:
        out.append(f"⏳ схоже на хайп «{e(s['ref'])}» ({s['year']}): там ріст тривав ~{s['rise']} дн."
                   + (f", до піку орієнтовно ще ~{s['left']} дн." if s.get("left") else ""))
    eb = x.get("ebay")
    if eb:
        t = f"🛒 eBay: {eb['total']:,} оголошень".replace(",", " ")
        if eb.get("med"):
            t += f", ціна ~${eb['med']:.0f}"
        if eb.get("chg") is not None:
            t += f" ({eb['chg']:+d}% за тиждень)"
        out.append(t)
    out.append(f"💡 Ідея: {IDEA.get(x.get('cat'), IDEA['other'])}")
    out.append(f'<a href="{html.escape(x["url"])}">Детальніше →</a>')
    return "\n".join(out)


def pack(head, items, tail=""):
    """Збирає повідомлення, щоб не перевищити ліміт Telegram (4096 символів)."""
    text = head
    for it in items:
        if len(text) + len(it) + len(SEP) + len(tail) > 3900:
            break
        text += SEP + it
    return text + (("\n\n" + tail) if tail else "")


def api(method, **data):
    if not TOK:
        return None
    try:
        return requests.post(f"https://api.telegram.org/bot{TOK}/{method}", json=data, timeout=40).json()
    except Exception as ex:
        print("TG", ex)
        return None


def send(text, kb=None):
    if not CHAT:
        return None
    d = {"chat_id": CHAT, "text": text[:4096], "parse_mode": "HTML", "disable_web_page_preview": True}
    if kb:
        d["reply_markup"] = {"inline_keyboard": kb}
    r = api("sendMessage", **d)
    if r and not r.get("ok"):
        print("TG error:", r)
    return r


def menu_kb(fav):
    rows = [[{"text": "⭐ Основні: " + " ".join(CAT[c].split()[0] for c in fav) + "  ✏️", "callback_data": "f"}]]
    btn = [{"text": CAT[c], "callback_data": "s:" + c} for c in CAT if c != "watch"]
    rows += [btn[i:i + 3] for i in range(0, len(btn), 3)]
    rows += [[{"text": "🆕 Новинки", "callback_data": "x:new"}, {"text": "⭐ Мій список", "callback_data": "x:watch"}],
             [{"text": "🪙 Монети", "callback_data": "x:coins"}, {"text": "🛠 GitHub", "callback_data": "x:gh"},
              {"text": "🚀 Product Hunt", "callback_data": "x:ph"}],
             [{"text": "🎵 Музика", "callback_data": "x:music"}, {"text": "📱 Додатки", "callback_data": "x:apps"}]]
    return rows


def fav_kb(fav):
    btn = [{"text": ("✅ " if c in fav else "▫️ ") + CAT[c], "callback_data": "t:" + c} for c in CAT if c != "watch"]
    return [btn[i:i + 2] for i in range(0, len(btn), 2)] + [[{"text": "⬅️ Готово", "callback_data": "m"}]]
