# -*- coding: utf-8 -*-
# TREND RADAR v1.1 — бот: обробка кнопок і команд Telegram (запуск кожні ~10 хв)
import os, json
import tg

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data")


def load(n, d):
    try:
        with open(os.path.join(DATA, n), encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return d


def save(n, o):
    os.makedirs(DATA, exist_ok=True)
    with open(os.path.join(DATA, n), "w", encoding="utf-8") as f:
        json.dump(o, f, ensure_ascii=False, indent=1)


def rows(title, lines, note=""):
    if not lines:
        return f"<b>{title}</b>\n\nПоки немає даних."
    return f"<b>{title}</b>\n\n" + "\n".join(lines) + (f"\n\n{note}" if note else "")


def show(key, D):
    T = D.get("topics", [])
    e = tg.e
    if key in tg.CAT and key != "watch":
        L = [x for x in T if x.get("cat") == key and not x.get("new")][:5]
        if not L:
            return f"{tg.CAT[key]}: поки тихо, різкого росту немає."
        return tg.pack(f"<b>{tg.CAT[key]}</b> · що зараз росте", [tg.topic(x) for x in L])
    if key == "new":
        L = sorted([x for x in T if x.get("new")], key=lambda x: -x["last"])[:5]
        return tg.pack("<b>🆕 Новинки</b> · нові статті, які різко набирають перегляди", [tg.topic(x) for x in L]) if L else "🆕 Новинок поки немає."
    if key == "watch":
        L = D.get("watch", [])
        return tg.pack("<b>⭐ Мій список</b>", [tg.topic(x) for x in L]) if L else "⭐ Список порожній. Додай теми в config.json → watch."
    if key == "coins":
        return rows("🪙 Монети в тренді (CoinGecko)",
                    [f"{i + 1}. <a href=\"{c['url']}\">{e(c['name'])}</a> ({e(c['sym'])}) "
                     + ("—" if c.get("ch") is None else "%+.1f%%" % c["ch"]) + f" · #{c.get('rank') or '—'}"
                     for i, c in enumerate(D.get("crypto", [])[:12])],
                    "⚠️ Це список популярних пошуків, а не торговий сигнал.")
    if key == "gh":
        return rows("🛠 Нові проєкти GitHub за тиждень",
                    [f"{i + 1}. <a href=\"{g['url']}\">{e(g['name'])}</a> ⭐{tg.num(g['stars'])}\n    {e(g['desc'])}"
                     for i, g in enumerate(D.get("github", [])[:10])])
    if key == "ph":
        L = D.get("ph", [])
        if not L:
            return "🚀 Product Hunt ще не підключений: додай секрет PH_TOKEN."
        return rows("🚀 Product Hunt — найпопулярніше за 2 дні",
                    [f"{i + 1}. <a href=\"{p['url']}\">{e(p['name'])}</a> 👍{p['votes']}\n    {e(p['tag'])}"
                     for i, p in enumerate(L[:10])])
    ch = D.get("charts", {})
    if key == "music":
        dz = [f"{x['pos']}. {e(x['name'])} — {e(x['by'])}{' 🆕' if x.get('new') else ''}" for x in ch.get("deezer", [])[:10]]
        ap = [f"{x['pos']}. {e(x['name'])} — {e(x['by'])}{' 🆕' if x.get('new') else ''}" for x in ch.get("songs", [])[:10]]
        return rows("🎵 Deezer — світовий топ", dz) + "\n\n" + rows("🍎 Apple — топ пісень", ap)
    if key == "apps":
        return rows("📱 App Store — топ безкоштовних",
                    [f"{x['pos']}. {e(x['name'])}{' 🆕' if x.get('new') else ''}" for x in ch.get("apps", [])[:15]],
                    "🆕 — нове в топі порівняно з учора")
    return "Не зрозумів команду."


def main():
    if not tg.TOK or not tg.CHAT:
        print("Немає TG_TOKEN/TG_CHAT")
        return
    st = load("bot.json", {})
    fav = st.get("fav") or list(tg.DEFAULT_FAV)
    changed = False
    D = load("radar.json", {})
    r = tg.api("getUpdates", timeout=0, allowed_updates=["message", "callback_query"])
    ups = (r or {}).get("result", [])
    for u in ups:
        if "callback_query" in u:
            q = u["callback_query"]
            chat = str(q.get("message", {}).get("chat", {}).get("id"))
            if chat != str(tg.CHAT):
                continue
            tg.api("answerCallbackQuery", callback_query_id=q["id"])
            data, mid = q.get("data", ""), q["message"]["message_id"]
            if data == "m":
                tg.send(f"📋 <b>Меню радара</b>\nДані оновлено: {D.get('updated', '—')}", tg.menu_kb(fav))
            elif data == "f":
                tg.api("editMessageText", chat_id=chat, message_id=mid, parse_mode="HTML",
                       text="⭐ <b>Основні категорії</b> (до 5)\nПо них приходить автоматичний дайджест:",
                       reply_markup={"inline_keyboard": tg.fav_kb(fav)})
            elif data.startswith("t:"):
                c = data[2:]
                if c in fav:
                    fav.remove(c)
                    changed = True
                elif len(fav) < 5:
                    fav.append(c)
                    changed = True
                else:
                    tg.send("Максимум 5 основних. Спочатку зніми одну галочку.")
                tg.api("editMessageReplyMarkup", chat_id=chat, message_id=mid,
                       reply_markup={"inline_keyboard": tg.fav_kb(fav)})
            elif ":" in data:
                tg.send(show(data.split(":", 1)[1], D), tg.MENU_KB)
        elif "message" in u:
            if str(u["message"].get("chat", {}).get("id")) != str(tg.CHAT):
                continue
            tg.send(f"🔭 <b>Радар хайпу</b> · {tg.VERSION}\nДані оновлено: {D.get('updated', '—')}\n\n"
                    f"Дайджест по основних категоріях приходить сам. Інше — кнопками нижче.", tg.menu_kb(fav))
    if ups:
        tg.api("getUpdates", offset=ups[-1]["update_id"] + 1, timeout=0)
    if changed or "fav" not in st:
        st["fav"] = fav
        save("bot.json", st)
    print(tg.VERSION, "оброблено оновлень:", len(ups))


if __name__ == "__main__":
    main()
