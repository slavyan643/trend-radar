# -*- coding: utf-8 -*-
# TREND RADAR v1.1 — збирач даних (запуск: python collector.py)
import os, json, math, time, datetime as dt, urllib.parse
import requests
import tg

VERSION = "TREND RADAR v1.1"
ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data")
with open(os.path.join(ROOT, "config.json"), encoding="utf-8") as f:
    CFG = json.load(f)
S = requests.Session()
S.headers["User-Agent"] = "TrendRadar/1.1 (personal, non-commercial; %s)" % CFG.get("contact", "").encode("ascii", "ignore").decode()
WM = "https://wikimedia.org/api/rest_v1/metrics/pageviews"
TODAY = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None).date()

# Типи з Вікіданих (P31) -> категорія. Порядок важливий.
QMAP = {
    "crypto": {"Q13479982"},
    "people": {"Q5"},
    "events": {"Q1656682", "Q1190554", "Q198", "Q3839081", "Q40231", "Q175331", "Q2223653", "Q8065", "Q7944",
               "Q8092", "Q16510064", "Q27020041", "Q500834", "Q13406554", "Q12973014", "Q476028", "Q847017"},
    "auto": {"Q3231690", "Q1420", "Q786820"},
    "tech": {"Q7397", "Q9135", "Q22645", "Q166142", "Q620615", "Q1668024", "Q35127", "Q3966"},
    "toys": {"Q11422", "Q131436"},
    "food": {"Q2095", "Q746549", "Q40050"},
    "fashion": {"Q11460"},
    "fun": {"Q11424", "Q5398426", "Q7889", "Q482994", "Q7366", "Q134556", "Q215380", "Q21191270", "Q24856",
            "Q202866", "Q581714", "Q8261", "Q7725634", "Q47461344", "Q15416", "Q8274", "Q63952888", "Q24862"},
    "finance": {"Q4830453", "Q783794", "Q891723", "Q6881511", "Q167037", "Q8142", "Q11691"},
    "goods": {"Q431289", "Q2424752"},
}
KW = {
    "crypto": ["cryptocurrency", "memecoin", "blockchain"],
    "people": ["politician", "footballer", "player", "businessman", "businesswoman", "singer", "actor", "actress",
               "rapper", "journalist", "athlete", "influencer", "youtuber"],
    "auto": ["automobile", " car ", "car model", "vehicle", "motorcycle", "pickup truck"],
    "tech": ["smartphone", "software", "mobile app", "chatbot", "artificial intelligence", "laptop", "gadget", "website"],
    "toys": ["toy", "board game", "collectible"],
    "food": ["food", "dish", "drink", "beverage", "snack", "chocolate", "candy"],
    "fashion": ["clothing", "footwear", "shoe", "sneaker", "fashion", "apparel"],
    "fun": ["film", "television", "series", "album", "song", "video game", "band", "anime", "novel"],
    "finance": ["company", "corporation", "bank", "stock", "investor", "conglomerate"],
    "goods": ["brand", "product"],
    "events": ["election", "war", "earthquake", "attack", "disaster", "tournament", "championship", "festival"],
}
NS = {"Special", "Spécial", "Spezial", "Especial", "Служебная", "Спеціальна", "Wikipedia", "Вікіпедія",
      "Википедия", "File", "Файл", "Datei", "Archivo", "Portal", "Портал", "Category", "Категорія",
      "Категория", "Kategorie", "Categoría", "Help", "Довідка", "Справка", "Hilfe", "Ayuda", "Template",
      "Шаблон", "Vorlage", "Plantilla", "User", "Користувач", "Участник", "Benutzer", "Usuario", "Talk", "Anexo", "Evento"}
MAIN = {"Main_Page", "Головна_сторінка", "Заглавная_страница", "Wikipedia:Hauptseite", "Wikipedia:Portada", "-"}
EXCL = {"Q47150325", "Q3186692", "Q577", "Q14795564"}  # дати й роки — не теми
EBAY_CATS = {"goods", "fashion", "toys", "auto", "tech", "food"}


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
            if r.status_code in (400, 401, 403, 404):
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


def analyze(v, minb=0):
    if len(v) < 21 or max(v) == 0:
        return None
    hist = v[:-7]
    w = sorted(hist)
    base = max(w[len(w) // 2], 1)
    # нова або майже невідома стаття: немає нормальної «норми» для порівняння
    new = sum(1 for x in hist if x > 0) < 14 or base < minb
    last, peak = v[-1], max(v)
    ratio = last / base
    mom = (sum(v[-3:]) / 3) / max(sum(v[-6:-3]) / 3, 1)
    if new:
        st = "🆕"
    elif peak / base >= 5 and last < 0.2 * peak and ratio < 2:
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
    dbl = round(max(k, 1) / math.log2(ratio), 1) if ratio > 1.5 and not new else None
    return {"base": base, "last": last, "ratio": round(ratio, 1), "mom": round(mom, 2), "stage": st, "days": k,
            "dbl": dbl, "new": new}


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
    if a["stage"] not in ("🌱", "🚀") or not a["dbl"] or a["days"] < 3 or not refs:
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


def wd_info(ids):
    res = {}
    for i in range(0, len(ids), 60):
        ch = ids[i:i + 60]
        q = ("SELECT ?i ?t ?lu ?le ?du ?de WHERE { VALUES ?i { %s } OPTIONAL { ?i wdt:P31 ?t } "
             "OPTIONAL { ?i rdfs:label ?lu FILTER(lang(?lu)='uk') } OPTIONAL { ?i rdfs:label ?le FILTER(lang(?le)='en') } "
             "OPTIONAL { ?i schema:description ?du FILTER(lang(?du)='uk') } "
             "OPTIONAL { ?i schema:description ?de FILTER(lang(?de)='en') } }") % " ".join("wd:" + x for x in ch)
        j = get("https://query.wikidata.org/sparql", {"query": q, "format": "json"},
                {"Accept": "application/sparql-results+json"})
        if not j:
            continue
        for b in j["results"]["bindings"]:
            k = b["i"]["value"].rsplit("/", 1)[1]
            r = res.setdefault(k, {"t": set(), "lu": "", "le": "", "du": "", "de": ""})
            if "t" in b:
                r["t"].add(b["t"]["value"].rsplit("/", 1)[1])
            for f in ("lu", "le", "du", "de"):
                if f in b:
                    r[f] = b[f]["value"]
    return res


def category(r):
    for cat, ids in QMAP.items():
        if r["t"] & ids:
            return cat
    d = " " + r["de"].lower() + " "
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
            a = analyze(v, CFG["min_base"].get(lang, 15))
            if a and (a["ratio"] >= 1.5 or a["new"]) and a["last"] >= minv:
                rows.append((t, v, a))
        miss = [t for t, _, _ in rows if "n" not in cats.get(f"{lang}:{t}", {})]
        qm = qids(lang, miss)
        info = wd_info(list(set(qm.values())))
        for t in miss:
            q = qm.get(t)
            r = info.get(q)
            if not q or not r or r["t"] & EXCL:
                cats[f"{lang}:{t}"] = {"q": None, "n": ""}
                continue
            cats[f"{lang}:{t}"] = {"q": q, "c": category(r), "n": r["lu"] or r["le"] or t.replace("_", " "),
                                   "e": r["le"] or t.replace("_", " "), "d": (r["du"] or r["de"])[:110]}
        for t, v, a in rows:
            c = cats[f"{lang}:{t}"]
            if not c.get("q"):
                continue  # немає запису у Вікіданих — службова чи сміттєва сторінка
            score = 0 if a["new"] else round(a["ratio"] * math.log10(a["last"] + 10), 1)
            item = {"t": t.replace("_", " "), "n": c["n"], "e": c["e"], "lang": lang, "cat": c["c"], "desc": c["d"],
                    "url": f"https://{lang}.wikipedia.org/wiki/{urllib.parse.quote(t)}", "v": v, "score": score,
                    "sim": similar(a, refs), **a}
            old = found.get(c["q"])
            langs = sorted(set((old or {}).get("langs", []) + [lang]))
            if not old or score > old["score"] or (a["new"] and old.get("new") and a["last"] > old["last"]):
                found[c["q"]] = item
            found[c["q"]]["langs"] = langs
        print(lang, d, "кандидатів:", len(rows))
    save("cats.json", cats)
    L = sorted(found.values(), key=lambda x: -x["score"])
    return day, [x for x in L if not x["new"]][:CFG["max_topics"]] + sorted(
        [x for x in L if x["new"]], key=lambda x: -x["last"])[:40]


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
            out.append({"q": w["q"], "t": t.replace("_", " "), "n": w["q"], "e": w["q"], "lang": lang, "cat": "watch",
                        "url": f"https://{lang}.wikipedia.org/wiki/{urllib.parse.quote(t)}", "v": v,
                        "sim": similar(a, refs), **a})
    return out


def ebay(items):
    cid, sec = os.environ.get("EBAY_CLIENT_ID"), os.environ.get("EBAY_CLIENT_SECRET")
    if not cid or not sec:
        return
    try:
        r = requests.post("https://api.ebay.com/identity/v1/oauth2/token", auth=(cid, sec), timeout=30,
                          data={"grant_type": "client_credentials", "scope": "https://api.ebay.com/oauth/api_scope"})
        tok = r.json().get("access_token")
    except Exception as ex:
        print("EBAY token", ex)
        return
    if not tok:
        print("EBAY: токен не отримано", r.text[:200])
        return
    hist = load("ebay.json", {})
    h = {"Authorization": "Bearer " + tok, "X-EBAY-C-MARKETPLACE-ID": "EBAY_US"}
    for x in items:
        q = x.get("e") or x["t"]
        j = get("https://api.ebay.com/buy/browse/v1/item_summary/search", {"q": q, "limit": 50}, h)
        if not j:
            continue
        pr = sorted(float(i["price"]["value"]) for i in j.get("itemSummaries", []) if i.get("price", {}).get("value"))
        total, med = int(j.get("total", 0)), (pr[len(pr) // 2] if pr else None)
        rec = hist.setdefault(q, {})
        rec[str(TODAY)] = [total, med]
        for k in sorted(rec)[:-40]:
            del rec[k]
        old = [rec[k][0] for k in sorted(rec) if k <= str(TODAY - dt.timedelta(days=6))]
        chg = int(round((total / old[-1] - 1) * 100)) if old and old[-1] else None
        x["ebay"] = {"total": total, "med": med, "chg": chg}
    save("ebay.json", hist)


def producthunt():
    tok = os.environ.get("PH_TOKEN")
    if not tok:
        return []
    q = "query($d:DateTime){posts(first:20,order:VOTES,postedAfter:$d){edges{node{name tagline votesCount url}}}}"
    try:
        r = S.post("https://api.producthunt.com/v2/api/graphql", timeout=40,
                   headers={"Authorization": "Bearer " + tok, "Content-Type": "application/json"},
                   json={"query": q, "variables": {"d": (dt.datetime.now(dt.timezone.utc).replace(tzinfo=None) - dt.timedelta(days=2)).strftime("%Y-%m-%dT%H:%M:%SZ")}})
        ed = r.json()["data"]["posts"]["edges"]
        return [{"name": e["node"]["name"], "tag": e["node"]["tagline"], "votes": e["node"]["votesCount"],
                 "url": e["node"]["url"]} for e in ed]
    except Exception as ex:
        print("PH", ex)
        return []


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
    for key, path in (("songs", "topsongs"), ("apps", "topfreeapplications")):
        j = get(f"https://itunes.apple.com/{CFG['apple_country']}/rss/{path}/limit=50/json") or {}
        rows = []
        for x in j.get("feed", {}).get("entry", []):
            try:
                rows.append({"k": x["id"]["attributes"]["im:id"], "name": x["im:name"]["label"],
                             "by": x.get("im:artist", {}).get("label", ""), "url": x["id"]["label"]})
            except Exception:
                pass
        lists[key] = rows
    if snap.get("date") != str(TODAY):
        snap["prev"], snap["date"] = snap.get("cur", {}), str(TODAY)
    snap["cur"] = {k: [x["k"] for x in v] for k, v in lists.items() if v}
    for k, v in lists.items():
        prev = set(snap.get("prev", {}).get(k, []))
        for i, x in enumerate(v):
            x["pos"], x["new"] = i + 1, bool(prev) and x["k"] not in prev
    return lists


def digest(topics, watch, day):
    if not tg.TOK or not tg.CHAT:
        return
    fav = load("bot.json", {}).get("fav") or tg.DEFAULT_FAV
    lim = str(TODAY - dt.timedelta(days=7))
    sent = {k: v for k, v in load("alerted.json", {}).items() if v >= lim}
    good = lambda x: x["stage"] in ("🌱", "🚀", "🔥") and x["ratio"] >= CFG["alert_ratio"] and x.get("days", 0) >= 2 and (x["lang"] + ":" + x["t"]) not in sent
    w = [x for x in watch if good(x)]
    pick = [x for x in topics if not x.get("new") and x["cat"] in fav and good(x)][:CFG["alert_max"]]
    news = [x for x in topics if x.get("new")]
    if not w and not pick:
        print("Дайджест: нового немає")
        save("alerted.json", sent)
        return
    for x in w + pick:
        sent[x["lang"] + ":" + x["t"]] = str(TODAY)
    head = (f"🔭 <b>Радар хайпу</b> · {tg.date_ua(day)}\n"
            f"Теми, до яких різко зростає інтерес (твої основні: {' '.join(tg.CAT[c].split()[0] for c in fav)})")
    tail = f"🆕 Ще {len(news)} нових тем — кнопка «Меню» → «Новинки»" if news else ""
    tg.send(tg.pack(head, [tg.topic(x) for x in w + pick], tail), tg.MENU_KB)
    save("alerted.json", sent)


def main():
    old, state = load("radar.json", {}), load("state.json", {})
    refs = build_refs()
    topics, watch = old.get("topics", []), old.get("watch", [])
    yday = TODAY - dt.timedelta(days=1)
    ready = get(f"{WM}/top/en.wikipedia/all-access/{yday:%Y/%m/%d}") is not None
    fresh = state.get("wiki") != str(yday) or state.get("ver") != VERSION
    if fresh and (ready or not state.get("wiki") or state.get("ver") != VERSION):
        d, t = wiki_auto(refs)
        if d and t:
            topics, watch = t, wiki_watch(refs, d)
            ebay([x for x in topics if x["cat"] in EBAY_CATS and not x["new"]][:20] + watch)
            state["wiki"], state["ver"] = str(d), VERSION
            digest(topics, watch, d)
    snap = load("snap.json", {})
    out = {"version": VERSION, "updated": dt.datetime.now(dt.timezone.utc).replace(tzinfo=None).strftime("%Y-%m-%d %H:%M UTC"), "day": state.get("wiki"),
           "topics": topics, "watch": watch, "crypto": crypto() or old.get("crypto", []),
           "github": github() or old.get("github", []), "ph": producthunt() or old.get("ph", []),
           "charts": charts(snap), "refs": sorted(refs.values(), key=lambda r: r["peak"])}
    save("snap.json", snap)
    save("state.json", state)
    save("radar.json", out)
    print(VERSION, "готово:", len(out["topics"]), "тем")


if __name__ == "__main__":
    main()
