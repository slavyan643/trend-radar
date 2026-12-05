# -*- coding: utf-8 -*-
# TREND RADAR v1.0 — збирач даних (запуск: python collector.py)
import os, json, math, time, datetime as dt, urllib.parse
import requests

VERSION = "TREND RADAR v1.0"
ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data")
with open(os.path.join(ROOT, "config.json"), encoding="utf-8") as f:
    CFG = json.load(f)
S = requests.Session()
S.headers["User-Agent"] = "TrendRadar/1.0 (personal, non-commercial; %s)" % CFG.get("contact", "").encode("ascii", "ignore").decode()
WM = "https://wikimedia.org/api/rest_v1/metrics/pageviews"
TODAY = dt.datetime.utcnow().date()

CAT_UA = {"events": "Події та люди", "finance": "Фінанси", "crypto": "Крипта", "tech": "Техніка",
          "goods": "Товари", "fashion": "Одяг", "auto": "Авто", "toys": "Іграшки", "food": "Їжа",
          "fun": "Розваги", "other": "Інше"}

# Типи з Вікіданих (P31) -> категорія. Порядок важливий.
QMAP = {
    "crypto": {"Q13479982"},
    "events": {"Q5", "Q1656682", "Q1190554", "Q198", "Q3839081", "Q40231", "Q175331", "Q2223653",
               "Q8065", "Q7944", "Q8092", "Q16510064", "Q27020041", "Q500834", "Q13406554",
               "Q12973014", "Q476028", "Q847017"},
    "auto": {"Q3231690", "Q1420", "Q786820"},
    "tech": {"Q7397", "Q9135", "Q22645", "Q166142", "Q620615", "Q1668024", "Q35127", "Q3966"},
    "toys": {"Q11422", "Q131436"},
    "food": {"Q2095", "Q746549", "Q40050"},
    "fashion": {"Q11460"},
    "fun": {"Q11424", "Q5398426", "Q7889", "Q482994", "Q7366", "Q134556", "Q215380", "Q21191270",
            "Q24856", "Q202866", "Q581714", "Q8261", "Q7725634", "Q47461344", "Q15416", "Q8274",
            "Q63952888", "Q24862"},
    "finance": {"Q4830453", "Q783794", "Q891723", "Q6881511", "Q167037", "Q8142", "Q11691"},
    "goods": {"Q431289", "Q2424752"},
}
KW = {
    "crypto": ["cryptocurrency", "memecoin", "blockchain"],
    "auto": ["automobile", " car ", "car model", "vehicle", "motorcycle", "pickup truck"],
    "tech": ["smartphone", "software", "mobile app", "chatbot", "artificial intelligence", "laptop", "gadget", "website"],
    "toys": ["toy", "board game", "collectible"],
    "food": ["food", "dish", "drink", "beverage", "snack", "chocolate", "candy"],
    "fashion": ["clothing", "footwear", "shoe", "sneaker", "fashion", "apparel"],
    "fun": ["film", "television", "series", "album", "song", "video game", "band", "anime", "novel", "rapper", "singer", "actor", "actress"],
    "finance": ["company", "corporation", "bank", "stock", "investor", "conglomerate"],
    "goods": ["brand", "product"],
    "events": ["election", "war", "earthquake", "attack", "disaster", "politician", "footballer", "player", "president"],
}
NS = {"Special", "Spécial", "Spezial", "Especial", "Служебная", "Спеціальна", "Wikipedia", "Вікіпедія",
      "Википедия", "File", "Файл", "Datei", "Archivo", "Portal", "Портал", "Category", "Категорія",
      "Категория", "Kategorie", "Categoría", "Help", "Довідка", "Справка", "Hilfe", "Ayuda", "Template",
      "Шаблон", "Vorlage", "Plantilla", "User", "Користувач", "Участник", "Benutzer", "Usuario", "Talk", "Anexo"}
MAIN = {"Main_Page", "Головна_сторінка", "Заглавная_страница", "Wikipedia:Hauptseite", "Wikipedia:Portada", "-"}


def load(n, d):
    try:
        with open(os.path.join(DATA, n), encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return d


def save(n, o):
    os.makedirs(DATA, exist_ok=True)
    with open(os.path.join(DATA, n), "w", encoding="utf-8") as f:
        json.dump(o, f, ensure_ascii=False, separators=(",", ":"))


def get(url, params=None, headers=None):
    for i in range(4):
        try:
            r = S.get(url, params=params, headers=headers, timeout=40)
            if r.status_code == 200:
                return r.json()
            if r.status_code in (400, 403, 404):
                return None
        except Exception as e:
            print("ERR", url[:90], e)
        time.sleep(3 * (i + 1))
    return None


def top_day(lang):
    for back in (1, 2, 3):
        d = TODAY - dt.timedelta(days=back)
        j = get(f"{WM}/top/{lang}.wikipedia/all-access/{d:%Y/%m/%d}")
        if j:
            return d, [(a["article"], a["views"]) for a in j["items"][0]["articles"]]
    return None, []


def series(lang, title, start, end):
    t = urllib.parse.quote(title, safe="")
    j = get(f"{WM}/per-article/{lang}.wikipedia/all-access/user/{t}/daily/{start:%Y%m%d}00/{end:%Y%m%d}00")
    if not j:
        return []
    m = {it["timestamp"][:8]: it["views"] for it in j.get("items", [])}
    out, d = [], start
    while d <= end:
        out.append(m.get(d.strftime("%Y%m%d"), 0))
        d += dt.timedelta(days=1)
    return out


def ok_title(t):
    if t in MAIN:
        return False
    if ":" in t and t.split(":", 1)[0] in NS:
        return False
    low = t.lower()
    return not any(b in low for b in CFG.get("blocklist", []))


def analyze(v):
    if len(v) < 21 or max(v) == 0:
        return None
    w = sorted(v[:-7])
    base = max(w[len(w) // 2], 1)
    last, peak = v[-1], max(v)
    ratio = last / base
    mom = (sum(v[-3:]) / 3) / max(sum(v[-6:-3]) / 3, 1)
    if peak / base >= 5 and last < 0.2 * peak and ratio < 2:
        st = "💀"
    elif ratio >= 1.5 and last < 0.6 * peak:
        st = "📉"
    elif ratio >= 3 and mom >= 1.15:
        st = "🚀"
    elif ratio >= 3:
        st = "🔥"
    elif ratio >= 1.5 and mom >= 1.05:
        st = "🌱"
    else:
        st = "—"
    k, i = 0, len(v) - 1
    while i >= 0 and v[i] >= 1.5 * base:
        k, i = k + 1, i - 1
    dbl = round(max(k, 1) / math.log2(ratio), 1) if ratio > 1.5 else None
    return {"base": base, "last": last, "ratio": round(ratio, 1), "mom": round(mom, 2), "stage": st, "days": k, "dbl": dbl}


def smooth(v, n=7):
    out, s = [], 0
    for i, x in enumerate(v):
        s += x
        if i >= n:
            s -= v[i - n]
        out.append(s / min(i + 1, n))
    return out


def build_refs():
    refs = load("refs.json", {})
    end, start = TODAY - dt.timedelta(days=2), dt.date(2015, 7, 1)
    for t in CFG["reference_hypes"]:
        if t in refs:
            continue
        v = series("en", t, start, end)
        if len(v) < 200 or max(v) < 1000:
            print("REF skip", t)
            continue
        s = smooth(v)
        pk = s.index(max(s))
        w = sorted(s[max(0, pk - 150):max(1, pk - 30)]) or [1]
        base = max(w[len(w) // 2], 1)
        a = pk
        while a > 0 and s[a - 1] >= 1.5 * base:
            a -= 1
        e = pk
        while e < len(s) - 1 and s[e] >= max(0.3 * s[pk], 1.5 * base):
            e += 1
        mult = s[pk] / base
        refs[t] = {"name": t.replace("_", " "), "peak": str(start + dt.timedelta(days=pk)), "rise": pk - a,
                   "fall": e - pk, "mult": round(mult, 1), "dbl": round(max(pk - a, 1) / math.log2(max(mult, 2)), 1)}
    save("refs.json", refs)
    return refs


def similar(a, refs):
    if a["stage"] not in ("🌱", "🚀") or not a["dbl"] or not refs:
        return None
    b = min(refs.values(), key=lambda r: abs(math.log(max(a["dbl"], 0.3) / max(r["dbl"], 0.3))))
    return {"ref": b["name"], "year": b["peak"][:4], "rise": b["rise"], "fall": b["fall"], "mult": b["mult"],
            "left": max(b["rise"] - a["days"], 0)}


def qids(lang, titles):
    out = {}
    for i in range(0, len(titles), 50):
        ch = titles[i:i + 50]
        j = get(f"https://{lang}.wikipedia.org/w/api.php",
                {"action": "query", "prop": "pageprops", "ppprop": "wikibase_item", "redirects": 1, "format": "json",
                 "titles": "|".join(t.replace("_", " ") for t in ch)})
        if not j:
            continue
        q = j.get("query", {})
        back = {}
        for n in q.get("normalized", []) + q.get("redirects", []):
            back[n["to"]] = back.get(n["from"], n["from"])
        for p in q.get("pages", {}).values():
            qid = p.get("pageprops", {}).get("wikibase_item")
            if qid:
                out[back.get(p["title"], p["title"]).replace(" ", "_")] = qid
    return out


def wd_types(ids):
    res = {}
    for i in range(0, len(ids), 80):
        ch = ids[i:i + 80]
        q = ("SELECT ?i ?t ?d WHERE { VALUES ?i { %s } OPTIONAL { ?i wdt:P31 ?t } "
             "OPTIONAL { ?i schema:description ?d FILTER(lang(?d)='en') } }") % " ".join("wd:" + x for x in ch)
        j = get("https://query.wikidata.org/sparql", {"query": q, "format": "json"},
                {"Accept": "application/sparql-results+json"})
        if not j:
            continue
        for b in j["results"]["bindings"]:
            k = b["i"]["value"].rsplit("/", 1)[1]
            r = res.setdefault(k, {"t": set(), "d": ""})
            if "t" in b:
                r["t"].add(b["t"]["value"].rsplit("/", 1)[1])
            if "d" in b:
                r["d"] = b["d"]["value"]
    return res


def category(r):
    for cat, ids in QMAP.items():
        if r["t"] & ids:
            return cat
    d = " " + r["d"].lower() + " "
    for cat, words in KW.items():
        if any(w in d for w in words):
            return cat
    return "other"


def wiki_auto(refs):
    cats = load("cats.json", {})
    found, day = {}, None
    for lang in CFG["langs"]:
        d, top = top_day(lang)
        if not d:
            continue
        day = d
        minv = CFG["min_views"].get(lang, 1000)
        rows = []
        for t in [t for t, _ in top if ok_title(t)][:CFG["top_per_lang"]]:
            v = series(lang, t, d - dt.timedelta(days=59), d)
            a = analyze(v)
            if a and a["ratio"] >= 1.5 and a["last"] >= minv:
                rows.append((t, v, a))
        miss = [t for t, _, _ in rows if f"{lang}:{t}" not in cats]
        qm = qids(lang, miss)
        info = wd_types(list(set(qm.values())))
        for t in miss:
            q = qm.get(t)
            r = info.get(q, {"t": set(), "d": ""})
            cats[f"{lang}:{t}"] = {"q": q or f"{lang}:{t}", "c": category(r), "d": r["d"][:120]}
        for t, v, a in rows:
            c = cats[f"{lang}:{t}"]
            score = round(a["ratio"] * math.log10(a["last"] + 10), 1)
            item = {"t": t.replace("_", " "), "lang": lang, "url": f"https://{lang}.wikipedia.org/wiki/{urllib.parse.quote(t)}",
                    "cat": c["c"], "desc": c["d"], "v": v, "score": score, "sim": similar(a, refs), **a}
            old = found.get(c["q"])
            langs = sorted(set((old or {}).get("langs", []) + [lang]))
            if not old or score > old["score"]:
                found[c["q"]] = item
            found[c["q"]]["langs"] = langs
        print(lang, d, "кандидатів:", len(rows))
    save("cats.json", cats)
    return day, sorted(found.values(), key=lambda x: -x["score"])


def resolve(lang, q):
    j = get(f"https://{lang}.wikipedia.org/w/api.php",
            {"action": "query", "list": "search", "srsearch": q, "srlimit": 1, "format": "json"})
    try:
        return j["query"]["search"][0]["title"].replace(" ", "_")
    except Exception:
        return None


def wiki_watch(refs, day):
    out = []
    for w in CFG.get("watch", []):
        lang = w.get("lang", "en")
        t = resolve(lang, w["q"])
        if not t:
            continue
        v = series(lang, t, day - dt.timedelta(days=59), day)
        a = analyze(v)
        if a:
            out.append({"q": w["q"], "t": t.replace("_", " "), "lang": lang, "cat": "watch",
                        "url": f"https://{lang}.wikipedia.org/wiki/{urllib.parse.quote(t)}", "v": v, "sim": similar(a, refs), **a})
    return out


def crypto():
    k = os.environ.get("COINGECKO_KEY")
    j = get("https://api.coingecko.com/api/v3/search/trending", headers={"x-cg-demo-api-key": k} if k else None) or {}
    out = []
    for c in j.get("coins", [])[:15]:
        it = c["item"]
        ch = ((it.get("data") or {}).get("price_change_percentage_24h") or {}).get("usd")
        out.append({"name": it["name"], "sym": it["symbol"], "rank": it.get("market_cap_rank"),
                    "ch": round(ch, 1) if ch is not None else None, "url": f"https://www.coingecko.com/en/coins/{it['id']}"})
    return out


def github():
    tok = os.environ.get("GITHUB_TOKEN")
    j = get("https://api.github.com/search/repositories",
            {"q": f"created:>{TODAY - dt.timedelta(days=7)}", "sort": "stars", "order": "desc", "per_page": 25},
            {"Authorization": "Bearer " + tok} if tok else None) or {}
    return [{"name": r["full_name"], "desc": (r.get("description") or "")[:140], "stars": r["stargazers_count"],
             "lang": r.get("language"), "url": r["html_url"]} for r in j.get("items", [])]


def charts(snap):
    lists = {}
    j = get("https://api.deezer.com/chart/0/tracks", {"limit": 50}) or {}
    lists["deezer"] = [{"k": str(x["id"]), "name": x["title"], "by": x["artist"]["name"], "url": x["link"]} for x in j.get("data", [])]
    for key, path in (("songs", "music/most-played/50/songs"), ("apps", "apps/top-free/50/apps")):
        j = get(f"https://rss.applemarketingtools.com/api/v2/{CFG['apple_country']}/{path}.json") or {}
        lists[key] = [{"k": x["id"], "name": x["name"], "by": x.get("artistName", ""), "url": x["url"]}
                      for x in j.get("feed", {}).get("results", [])]
    if snap.get("date") != str(TODAY):
        snap["prev"], snap["date"] = snap.get("cur", {}), str(TODAY)
    snap["cur"] = {k: [x["k"] for x in v] for k, v in lists.items() if v}
    for k, v in lists.items():
        prev = set(snap.get("prev", {}).get(k, []))
        for i, x in enumerate(v):
            x["pos"], x["new"] = i + 1, bool(prev) and x["k"] not in prev
    return lists


def alerts(topics, watch):
    tok, chat = os.environ.get("TG_TOKEN"), os.environ.get("TG_CHAT")
    if not tok or not chat:
        return
    lim = str(TODAY - dt.timedelta(days=7))
    sent = {k: v for k, v in load("alerted.json", {}).items() if v >= lim}
    msgs = []
    for x in watch + topics:
        if x["stage"] in ("🌱", "🚀") and x["ratio"] >= CFG["alert_ratio"]:
            key = x["lang"] + ":" + x["t"]
            if key in sent:
                continue
            sent[key] = str(TODAY)
            line = f"{x['stage']} {x['t']} ({x['lang']}) ×{x['ratio']} — {CAT_UA.get(x.get('cat'), '⭐ мій список')}"
            s = x.get("sim")
            if s:
                line += f"\n   схоже на {s['ref']} {s['year']}: ріст до піку ~{s['rise']} дн."
            msgs.append(line + "\n   " + x["url"])
    msgs = msgs[:CFG["alert_max"]]
    if msgs:
        try:
            S.post(f"https://api.telegram.org/bot{tok}/sendMessage", timeout=30,
                   data={"chat_id": chat, "text": "🔭 " + VERSION + "\n\n" + "\n\n".join(msgs), "disable_web_page_preview": "true"})
        except Exception as e:
            print("TG", e)
    save("alerted.json", sent)


def main():
    old, state = load("radar.json", {}), load("state.json", {})
    refs = build_refs()
    topics, watch = old.get("topics", []), old.get("watch", [])
    yday = TODAY - dt.timedelta(days=1)
    ready = get(f"{WM}/top/en.wikipedia/all-access/{yday:%Y/%m/%d}") is not None
    if state.get("wiki") != str(yday) and (ready or not state.get("wiki")):
        d, t = wiki_auto(refs)
        if d and t:
            topics, watch, state["wiki"] = t, wiki_watch(refs, d), str(d)
            alerts(topics, watch)
    snap = load("snap.json", {})
    out = {"version": VERSION, "updated": dt.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC"), "day": state.get("wiki"),
           "topics": topics[:CFG["max_topics"]], "watch": watch, "crypto": crypto() or old.get("crypto", []),
           "github": github() or old.get("github", []), "charts": charts(snap),
           "refs": sorted(refs.values(), key=lambda r: r["peak"])}
    save("snap.json", snap)
    save("state.json", state)
    save("radar.json", out)
    print(VERSION, "готово:", len(out["topics"]), "тем")


if __name__ == "__main__":
    main()
