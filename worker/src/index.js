import { CONTRACTS } from "./contracts.js";
import { APP_HTML } from "./app.html.js";
// TREND RADAR v3.10 — Cloudflare Worker: Telegram-бот «Радар хайпу» + сповіщення кожні 30 хв
// Джерела без акаунтів: Google Trends (Trending Now RSS), GeckoTerminal (мемкоїни pump.fun/Solana),
// CoinGecko, Alpha Vantage + Finnhub (акції, безкоштовні ключі), Polymarket, Bluesky, Hacker News, GitHub, Apple, Deezer.
// Переклад і пояснення українською — Workers AI (якщо недоступний, показуємо оригінал).

const VERSION = "TREND RADAR v3.10";
const UA = { "User-Agent": "TrendRadar/3.10 (personal, non-commercial)" };
const AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast"; // велика: лише пояснення Google-трендів
const AI_SMALL = "@cf/meta/llama-3.1-8b-instruct-fast";      // дешева (~6× економніша): прості переклади

// Пороги сповіщень
const TREND_MIN = 20000;       // Google: від 20 тис. пошуків
const MEME_GROWTH = 300;       // мемкоїн: +300% за добу
const MEME_VOL = 300000;       // обсяг за добу від $300 тис.
const MEME_LIQ = 30000;        // ліквідність від $30 тис. (менше — дуже легко «руг»)
const MEME_MAX_AGE_H = 168;    // монеті не більше 7 днів
// Ранні мемкоїни (ще до великого росту)
const EARLY_MAX_AGE_H = 12, EARLY_LIQ = 20000, EARLY_VOL_H1 = 20000, EARLY_BUYERS = 50;
// Інтерес CoinGecko: монета в тренді, а ціна за добу змінилась менше ніж на ±10%
const INTEREST_MAX_CHG = 10;
// Ф'ючерси OKX: відкритий інтерес +25% за ~4 год, ціна змінилась не більше ±3%, OI від $3 млн
const OI_GROWTH = 25, OI_MAX_PRICE = 3, OI_MIN_USD = 3e6;
// Накопичення: обсяг за добу в 2.5+ рази вищий, ніж добу тому, ціна змінилась не більше ±5%, капа від $50 млн
const ACC_VOL_X = 2.5, ACC_MAX_PRICE = 5, ACC_MIN_MCAP = 5e7;
// Polymarket крипто: ймовірність змінилась на 15+ п.п. за добу при обсязі від $50 тис.
const POLY_JUMP = 15, POLY_MIN_VOL = 50000;
// Репозиторії великих крипто-проєктів для відстеження релізів
const DEV_REPOS = [
  ["Bitcoin", "bitcoin/bitcoin"], ["Ethereum", "ethereum/go-ethereum"], ["Solana", "anza-xyz/agave"], ["XRP", "XRPLF/rippled"],
  ["Cardano", "IntersectMBO/cardano-node"], ["Dogecoin", "dogecoin/dogecoin"], ["Polkadot", "paritytech/polkadot-sdk"],
  ["Avalanche", "ava-labs/avalanchego"], ["NEAR", "near/nearcore"], ["Aptos", "aptos-labs/aptos-core"], ["Sui", "MystenLabs/sui"],
  ["Cosmos", "cosmos/gaia"], ["TON", "ton-blockchain/ton"], ["TRON", "tronprotocol/java-tron"], ["Chainlink", "smartcontractkit/chainlink"],
  ["Litecoin", "litecoin-project/litecoin"], ["Stellar", "stellar/stellar-core"], ["Hedera", "hashgraph/hedera-services"],
  ["Filecoin", "filecoin-project/lotus"], ["Arbitrum", "OffchainLabs/nitro"], ["Optimism", "ethereum-optimism/optimism"],
  ["zkSync", "matter-labs/zksync-era"], ["Sei", "sei-protocol/sei-chain"], ["Celestia", "celestiaorg/celestia-node"],
  ["Algorand", "algorand/go-algorand"], ["MultiversX", "multiversx/mx-chain-go"], ["Zcash", "zcash/zcash"],
  ["Monero", "monero-project/monero"], ["Kaspa", "kaspanet/rusty-kaspa"], ["BNB Chain", "bnb-chain/bsc"],
];
// Підозрілі мемкоїни: продавців менше 10% від покупців (типово для ботів і «збірок» з власних гаманців)
const FAKE_SELL_RATIO = 0.1, FAKE_MIN_BUYERS = 100;
// Статистика сигналів: скільки днів стежити, скільки сигналів зберігати
const TRACK_DAYS = 7, SIG_MAX = 2000, SIG_KEEP_DAYS = 45;
// Пороги, які можна змінити кнопкою «Застосувати» в рекомендаціях
const CFGV = { earlyLiq: 20000 };
const STABLE = /^(usdt|usdc|dai|fdusd|usde|tusd|pyusd|usds|busd|frax|usd1|rlusd|eurc|xaut|paxg|wbtc|weth|steth|wsteth|cbbtc|weeth|susde|bsc-usd|usdd|gusd|lusd)$/;

const CAT = {
  finance: "💰 Фінанси", goods: "🛍 Товари", people: "👤 Люди", events: "📰 Події", fashion: "👗 Мода",
  crypto: "🪙 Крипта", tech: "💻 Техніка", auto: "🚗 Авто", toys: "🧸 Іграшки", food: "🍔 Їжа",
  fun: "🎬 Розваги", other: "📦 Інше",
};
const DEFAULT_FAV = ["finance", "goods", "people", "events", "fashion"];
const IDEA = {
  finance: "розбір теми для контенту. Не торговий сигнал: хайп часто вже в ціні.",
  goods: "перепродаж, аналоги, аксесуари, набори — перевір дефіцит і ціни.",
  people: "пост чи відео «хто це і чому всі говорять», підбірки, цитати.",
  events: "пояснення «що сталось», хронологія. Мерч — лише якщо тема не трагічна.",
  fashion: "принти й мерч у стилі тренду (без чужих логотипів), перепродаж, аналоги.",
  crypto: "контент і спостереження. Не торговий сигнал: дуже високий ризик втрат.",
  tech: "огляди, гайди, аксесуари, перепродаж дефіцитних пристроїв.",
  auto: "запчастини, аксесуари, огляди, перепродаж.",
  toys: "ранній вхід до піку: перепродаж, аксесуари, аналоги.",
  food: "рецепти-контент, інгредієнти, набори «зроби сам».",
  fun: "реакції, огляди, квізи, свій фан-контент (без захищених персонажів).",
  sport: "хайлайти, прогнози-контент, фан-мерч без офіційних логотипів.",
  other: "контент «що це і чому всі шукають».",
};

// Ключові слова для запасної класифікації (коли AI недоступний)
const KW = [
  ["crypto", /\b(bitcoin|btc|crypto|ethereum|eth|solana|dogecoin|xrp|memecoin|token|coinbase|binance)\b/],
  ["sport", /\b(vs|nfl|nba|mlb|nhl|ufc|wwe|ncaa|football|soccer|basketball|baseball|hockey|playoffs?|match|score|coach|quarterback|bowl|league|cup|grand prix|f1|tennis|golf|waived|traded|roster|touchdown|injury report|draft|steelers|cowboys|eagles|chiefs|lakers|yankees|dodgers|celtics|warriors)\b/],
  ["finance", /\b(stocks?|shares|market|fed|interest rates?|earnings|ipo|nasdaq|dow|s&p|bank|inflation|mortgage|tariffs?|economy|jobs report|gold price|oil price)\b/],
  ["fun", /\b(movie|film|series|season|episode|album|song|trailer|netflix|hbo|disney|show|concert|tour|grammy|oscars?|awards?|actor|actress|singer|rapper|anime)\b/],
  ["tech", /\b(iphone|ipad|apple|google|ai|chatgpt|openai|gemini|android|samsung|app|outage|nvidia|microsoft|windows|update|meta|x\.com|tiktok)\b/],
  ["auto", /\b(car|cars|tesla|ford|toyota|honda|chevy|chevrolet|jeep|recall|truck|ev)\b/],
  ["fashion", /\b(fashion|dress|sneakers?|nike|adidas|outfit|shein|zara|gucci|collection|jordan)\b/],
  ["toys", /\b(toy|toys|lego|labubu|pokemon|funko|barbie)\b/],
  ["food", /\b(recipe|restaurant|food|mcdonald'?s|starbucks|menu|drink|chipotle|taco bell|wendy'?s)\b/],
  ["goods", /\b(sale|deal|deals|black friday|cyber monday|costco|walmart|target|amazon|product|launch|stanley|shop)\b/],
  ["events", /\b(election|shooting|storm|weather|snow|hurricane|tornado|earthquake|war|protest|crash|fire|killed|police|court|trial|verdict|attack|strike|explosion)\b/],
  ["people", /\b(died|dies|dead|death|wife|husband|net worth|age|arrested|engaged|divorce|obituary)\b/],
];

// ---------- дрібні помічники ----------
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const num = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} млн` : n >= 1e3 ? `${Math.round(n / 1e3)} тис.` : `${Math.round(n || 0)}`);
const usd = (n) => (n >= 1e12 ? `$${(n / 1e12).toFixed(2)}T` : n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n || 0)}`);
const pct = (n) => (n == null || isNaN(n) ? "—" : `${n >= 0 ? "+" : ""}${Math.round(n)}%`);
// ціна з 3 значущими цифрами без «e-7»: 0.000000585 → $0.000000585
const fp = (n) => { if (!(n > 0)) return "—"; if (n >= 1) return "$" + n.toFixed(2); return "$" + n.toFixed(Math.min(14, 2 - Math.floor(Math.log10(n)))); };
const fx = (r) => (r == null || !isFinite(r) ? "—" : "×" + (r >= 10 ? Math.round(r) : r.toFixed(r >= 2 ? 1 : 2)));
const SEP = "\n\n━━━━━━━━━━\n\n";

function ago(ts) {
  const m = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (m < 60) return `${m} хв тому`;
  if (m < 1440) return `${Math.round(m / 60)} год тому`;
  return `${Math.round(m / 1440)} д тому`;
}
function decode(s) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).trim();
}
function pack(head, items, tail = "") {
  let t = head;
  for (const it of items) {
    if (t.length + it.length + SEP.length + tail.length > 3900) break;
    t += SEP + it;
  }
  return t + (tail ? "\n\n" + tail : "");
}
// ttl = 0 — без кешу Cloudflare (для цін: мають бути свіжими, і закешована помилка не «застрягне»)
let SUB = 0; // запити за один запуск (план Workers Paid — до 1000; з запасом)
const SUB_MAX = 950; // v3.1: було 400 — у повних запусках китам не вистачало запитів
const T_MAX = 12000; // v3.5: жоден сайт не може тримати бота довше 12 с
const NET = {}; // останній код відповіді кожного сервісу — для самодіагностики
async function getJSON(url, headers = {}, ttl = 120) {
  let host = "";
  try { host = new URL(url).host; } catch {}
  if (++SUB > SUB_MAX) { NET[host] = "SKIP"; return null; }
  if (host === "finnhub.io") apiHit("finnhub"); else if (host === "www.alphavantage.co") apiHit("av");
  try {
    const go = () => fetch(url, { signal: AbortSignal.timeout(T_MAX), headers: { ...UA, ...headers }, ...(ttl > 0 ? { cf: { cacheTtl: ttl, cacheEverything: true } } : {}) });
    let r = await go();
    // спільні IP Cloudflare часто впираються в ліміт: одна повторна спроба через ~1 с
    if (r.status === 429 && SUB < SUB_MAX - 5) { SUB++; await new Promise((ok) => setTimeout(ok, 900 + Math.random() * 600)); r = await go(); }
    NET[host] = r.status;
    if (!r.ok) { console.log("HTTP", r.status, host); return null; }
    return await r.json();
  } catch (e) { NET[host] = "ERR " + String(e).slice(0, 60); console.log("FETCH", host, String(e).slice(0, 120)); return null; }
}
async function getText(url, ttl = 120) {
  if (++SUB > SUB_MAX) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(T_MAX), headers: UA, cf: { cacheTtl: ttl, cacheEverything: true } });
    return r.ok ? await r.text() : null;
  } catch { return null; }
}
async function kvJSON(env, key, def) {
  try { return (await env.KV.get(key, "json")) ?? def; } catch { return def; }
}
async function cached(env, key, ttl, fn) {
  const hit = await kvJSON(env, "c:" + key, null);
  if (hit) return hit;
  const val = await fn();
  if (val && val.length) await env.KV.put("c:" + key, JSON.stringify(val), { expirationTtl: Math.max(60, ttl) });
  return val || [];
}

// ---------- v3.1: свіжість даних ----------
// вага даних за віком останнього УСПІШНОГО оновлення: до 1 год — повна, 1–3 год — половина, далі — нуль
const freshW = (age) => (!(age >= 0) || age > 3 * 36e5 ? 0 : age <= 36e5 ? 1 : 0.5);
const staleTxt = (age) => (age > 36e5 ? ` (дані ${agoTxt(age)})` : "");
// тренди пошуку CoinGecko; при відмові — останні успішні дані з їхнім віком
async function cgTrending(env, ttl = 300) {
  const L = (await getJSON("https://api.coingecko.com/api/v3/search/trending", {}, ttl))?.coins || [];
  const now = Date.now();
  if (L.length) {
    const slim = L.slice(0, 15).map(({ item: i }) => ({ item: { id: i.id, name: i.name, symbol: i.symbol, market_cap_rank: i.market_cap_rank, data: { price: i.data?.price, price_change_percentage_24h: { usd: i.data?.price_change_percentage_24h?.usd } } } }));
    await env.KV.put("cg:last", JSON.stringify({ ts: now, coins: slim }));
    return { coins: L, age: 0 };
  }
  const o = await kvJSON(env, "cg:last", null);
  return o && now - o.ts <= 3 * 36e5 ? { coins: o.coins, age: now - o.ts } : { coins: [], age: Infinity };
}
// покупки/продажі за ринком (OKX, 4 год); при відмові — останні успішні
async function takerVol(env, sym) {
  const now = Date.now(), j = await getJSON(`https://www.okx.com/api/v5/rubik/stat/taker-volume?ccy=${encodeURIComponent(sym)}&instType=SPOT&period=1H`, {}, 300);
  const C = await kvJSON(env, "okx:tk", {});
  if (j?.data?.length) {
    const d = j.data.slice(0, 4), v = { ts: now, sell: d.reduce((a, r) => a + +r[1], 0), buy: d.reduce((a, r) => a + +r[2], 0) };
    C[sym] = v;
    for (const k of Object.keys(C)) if (now - C[k].ts > 3 * 36e5) delete C[k];
    await env.KV.put("okx:tk", JSON.stringify(C));
    return { ...v, w: 1 };
  }
  const o = C[sym];
  return o ? { ...o, w: freshW(now - o.ts) } : { sell: 0, buy: 0, w: 0 };
}

// ---------- Workers AI ----------
// Безкоштовний ліміт Workers AI — 10 000 «нейронів» на добу. Якщо він вичерпаний (помилка 4006),
// бот до кінця доби (UTC) не звертається до AI і показує оригінальний текст.
let AI_OFF = null;
const aiDay = () => new Date().toISOString().slice(0, 10);
async function aiJSON(env, prompt, maxTokens = 2500, model = AI_MODEL) {
  if (!env.AI) return null;
  if (AI_OFF === null) AI_OFF = (await env.KV.get("ai:off")) === aiDay();
  if (AI_OFF) return null;
  try {
    const r = await env.AI.run(model, {
      messages: [
        { role: "system", content: "You are a precise assistant. Reply with ONLY valid JSON, no comments, no markdown." },
        { role: "user", content: prompt },
      ],
      max_tokens: maxTokens,
      temperature: 0.2,
    });
    const txt = typeof r?.response === "string" ? r.response : JSON.stringify(r?.response ?? "");
    const a = txt.indexOf("["), b = txt.lastIndexOf("]");
    if (a < 0 || b < a) return null;
    return JSON.parse(txt.slice(a, b + 1));
  } catch (e) {
    console.log("AI error", String(e).slice(0, 200));
    if (/4006|daily free allocation/i.test(String(e))) { AI_OFF = true; await env.KV.put("ai:off", aiDay(), { expirationTtl: 2 * 86400 }); }
    return null;
  }
}
// Переклад з кешем: однакові рядки не перекладаються вдруге (кеш на 7 днів), дешевою моделлю
async function translate(env, texts) {
  if (!texts.length) return texts;
  const cache = await kvJSON(env, "tr:cache", {});
  const key = (t) => String(t).slice(0, 300);
  const miss = [...new Set(texts.filter((t) => t && cache[key(t)] == null))];
  if (miss.length) {
    const out = await aiJSON(env,
      "Translate each string to Ukrainian. Keep names, tickers, brands and product names unchanged. " +
      "Be short and natural. Return ONLY a JSON array of strings with the same length and order.\n" + JSON.stringify(miss), 2000, AI_SMALL);
    if (Array.isArray(out) && out.length === miss.length) {
      const now = Date.now();
      miss.forEach((t, i) => { cache[key(t)] = [String(out[i] || t), now]; });
      const ent = Object.entries(cache).filter(([, v]) => now - v[1] < 7 * 864e5).sort((a, b) => b[1][1] - a[1][1]).slice(0, 800);
      await env.KV.put("tr:cache", JSON.stringify(Object.fromEntries(ent)));
    }
  }
  return texts.map((t) => (t && cache[key(t)] ? cache[key(t)][0] : t));
}

// ---------- Google Trends (Trending Now RSS) ----------
function parseTrends(xml) {
  const items = [];
  for (const block of xml.split("<item>").slice(1)) {
    const tag = (t) => { const m = block.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)); return m ? decode(m[1]) : ""; };
    const q = tag("title");
    if (!q) continue;
    const tr = tag("ht:approx_traffic").replace(/[+,]/g, "");
    const traffic = /m$/i.test(tr) ? parseFloat(tr) * 1e6 : /k$/i.test(tr) ? parseFloat(tr) * 1e3 : parseFloat(tr) || 0;
    const news = [];
    for (const nb of block.split("<ht:news_item>").slice(1, 4)) {
      const nt = (t) => { const m = nb.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)); return m ? decode(m[1]) : ""; };
      news.push({ title: nt("ht:news_item_title"), url: nt("ht:news_item_url"), source: nt("ht:news_item_source") });
    }
    items.push({ q, traffic, ts: Date.parse(tag("pubDate")) || Date.now(), news });
  }
  return items;
}
const SPORT_CYR = /(футбол|матч|ліга чемп|лига чемп|чемпіонат|чемпионат|збірн|сборн|динамо|шахтар|шахтер|біатлон|биатлон|бокс|усик|теніс|теннис|хокей|хоккей|баскетбол|олімпі|олимпи)/;
const isSport = (x) => x.cat === "sport";
function kwCat(text) {
  const t = " " + text.toLowerCase() + " ";
  if (SPORT_CYR.test(t)) return "sport";
  for (const [c, re] of KW) if (re.test(t)) return c;
  return "other";
}
async function gTrends(env, geo = "US", fromCron = false) {
  const xml = await getText(`https://trends.google.com/trending/rss?geo=${geo}`, 300);
  if (!xml) return [];
  const items = parseTrends(xml);
  const aiKey = "ai:" + geo;
  const ai = await kvJSON(env, aiKey, {});
  // AI-пояснення: лише під час планового запуску, не частіше ніж раз на 2 год і не більше 8 нових тем
  const aiTsKey = "ai:ts:" + geo;
  const lastAi = fromCron ? +(await env.KV.get(aiTsKey)) || 0 : Infinity;
  const miss = fromCron && Date.now() - lastAi >= 2 * 36e5 ? items.filter((x) => !ai[x.q]).slice(0, 8) : [];
  if (miss.length) {
    await env.KV.put(aiTsKey, String(Date.now()));
    const lang = geo === "UA" ? "Ukrainian/Russian" : "English";
    const res = await aiJSON(env,
      `These are Google search trends (${geo}) with related ${lang} news headlines. For each item return an object: ` +
      `{"i": index, "uk": short Ukrainian title of what this is (translate, keep names), ` +
      `"why": one short Ukrainian sentence explaining why people search it now (based only on the headlines), ` +
      `"cat": one of [finance, goods, people, events, fashion, crypto, tech, auto, toys, food, fun, sport, other] ` +
      `(people = the trend is mainly about a specific person; sport = any sports game, athlete or team), ` +
      `"idea": one short Ukrainian sentence how a small seller or content creator could use this hype ` +
      `(content, merch, resale, related products); never advise buying stocks or crypto; for tragedies suggest only respectful informational content}. ` +
      `Return ONLY a JSON array.\n` +
      JSON.stringify(miss.map((x, i) => ({ i, q: x.q, news: x.news.slice(0, 2).map((n) => n.title) }))), 3000);
    if (Array.isArray(res)) {
      for (const r of res) {
        const x = miss[r?.i];
        if (x && r.uk) ai[x.q] = { uk: String(r.uk).slice(0, 90), why: String(r.why || "").slice(0, 220), cat: CAT[r.cat] || r.cat === "sport" ? r.cat : null, idea: String(r.idea || "").slice(0, 200) };
      }
      const keep = {};
      for (const x of items) if (ai[x.q]) keep[x.q] = ai[x.q];
      await env.KV.put(aiKey, JSON.stringify(keep));
    }
  }
  const snapKey = "snap:" + geo;
  const prev = await kvJSON(env, snapKey, {});
  for (const x of items) {
    const a = ai[x.q] || {};
    x.uk = a.uk || ""; x.why = a.why || ""; x.idea = a.idea || "";
    x.cat = a.cat || kwCat(x.q + " " + x.news.map((n) => n.title).join(" "));
    if (!a.cat && x.cat === "other" && /^[a-z][a-z.'-]+( [a-z.'-]+){1,2}$/i.test(x.q) && !/\d/.test(x.q)) x.cat = "people";
    x.up = prev[x.q] != null && x.traffic > prev[x.q];
    x.fresh = Object.keys(prev).length > 0 && prev[x.q] == null;
  }
  if (fromCron) {
    const snap = {};
    for (const x of items) snap[x.q] = x.traffic;
    await env.KV.put(snapKey, JSON.stringify(snap));
  }
  return items.sort((a, b) => b.traffic - a.traffic || b.ts - a.ts);
}
function fmtTrend(x, geo = "US") {
  const where = geo === "UA" ? "в Україні" : "у США";
  const n = x.news[0];
  const lines = [
    `🔥 <b>${esc(x.uk || x.q)}</b>${x.uk && x.uk.toLowerCase() !== x.q.toLowerCase() ? ` <i>(${esc(x.q)})</i>` : ""}`,
    `${CAT[x.cat] || ""} · 📊 ${num(x.traffic)}+ пошуків ${where}${x.up ? " · 📈 росте" : x.fresh ? " · 🆕 нове" : ""} · ${ago(x.ts)}`,
  ];
  if (x.why) lines.push(`📰 ${esc(x.why)}`);
  else if (n?.title) lines.push(`📰 ${esc(n.title)}`);
  lines.push(`💡 Ідея: ${esc(x.idea || IDEA[x.cat] || IDEA.other)}`);
  if (n?.url) lines.push(`<a href="${esc(n.url)}">Новина${n.source ? ": " + esc(n.source) : ""} →</a>`);
  return lines.join("\n");
}

// ---------- Віральні теми (v2.1) ----------
// Що «гуде» в інтернеті: Google Trends (США, Британія, Канада, Австралія), Google News (скільки видань пише),
// Bluesky. Дешевий AI раз на 2 год оцінює: віральність 0–10 і «мем-потенціал» 0–10 (чи можуть з'явитися токени/хайп).
const VIRAL_GEOS = ["US", "GB", "CA", "AU"];
async function viralCollect(env) {
  const by = new Map();
  const put = (q, f) => {
    const k = q.toLowerCase().trim();
    if (!k) return;
    const c = by.get(k) || { q, traffic: 0, geos: [], news: [], srcCount: 0, posts: 0 };
    f(c); by.set(k, c);
  };
  await Promise.all(VIRAL_GEOS.map(async (geo) => {
    const xml = await getText(`https://trends.google.com/trending/rss?geo=${geo}`, 300);
    if (xml) for (const x of parseTrends(xml)) put(x.q, (c) => { c.traffic += x.traffic; c.geos.push(geo); if (!c.news.length) c.news = x.news.slice(0, 2); c.ts = Math.max(c.ts || 0, x.ts); });
  }));
  const nx = await getText("https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en", 600);
  if (nx) for (const b of nx.split("<item>").slice(1, 25)) {
    const t = decode((b.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "");
    const link = decode((b.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || "");
    const srcs = (decode((b.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || "").match(/<li>/g) || []).length;
    if (t) put(t.replace(/\s+-\s+[^-]+$/, ""), (c) => { c.srcCount = Math.max(c.srcCount, srcs); c.news = c.news.length ? c.news : [{ title: t, url: link, source: "Google News" }]; });
  }
  const bs = await getJSON("https://public.api.bsky.app/xrpc/app.bsky.unspecced.getTrends?limit=15", {}, 300);
  for (const t of bs?.trends || []) put(t.displayName || t.topic, (c) => { c.posts = t.postCount || 0; c.bsky = "https://bsky.app" + (t.link || ""); });
  return [...by.values()];
}
async function viralList(env, fromCron = false) {
  const cands = await viralCollect(env);
  const cache = await kvJSON(env, "viral:ai", {});
  const key = (c) => c.q.toLowerCase().slice(0, 120);
  const lastAi = fromCron ? +(await env.KV.get("viral:ai:ts")) || 0 : Infinity;
  const miss = fromCron && Date.now() - lastAi >= 2 * 36e5 ? cands.filter((c) => !cache[key(c)]).sort((a, b) => b.traffic + b.srcCount * 5000 + b.posts * 10 - (a.traffic + a.srcCount * 5000 + a.posts * 10)).slice(0, 20) : [];
  if (miss.length) {
    await env.KV.put("viral:ai:ts", String(Date.now()));
    const res = await aiJSON(env,
      "Rate each internet topic. Return ONLY a JSON array of objects: " +
      '{"i": index, "v": virality 0-10 (10 = the whole internet talks about it: celebrity or famous animal death, huge scandal, viral video, internet meme; local politics, routine business news, sports results = 0-3), ' +
      '"m": meme potential 0-10 (chance people quickly create memecoins, merch or hype around it: famous animals, memes, absurd or emotional stories, celebrities = high; wars, disasters with many victims, elections = low), ' +
      '"s": true if it is about sports, "kw": 1-2 English words to search crypto tokens named after it, "uk": short Ukrainian title, "why": one short Ukrainian sentence why people talk about it}.\n' +
      JSON.stringify(miss.map((c, i) => ({ i, q: c.q, news: c.news.map((n) => n.title).slice(0, 2), searches: c.traffic, countries: c.geos.length, outlets: c.srcCount, posts: c.posts }))), 2500, AI_SMALL);
    if (Array.isArray(res)) {
      for (const r of res) { const c = miss[r?.i]; if (c) cache[key(c)] = { v: +r.v || 0, m: +r.m || 0, s: !!r.s, kw: String(r.kw || c.q).slice(0, 40), uk: String(r.uk || "").slice(0, 90), why: String(r.why || "").slice(0, 200), t: Date.now() }; }
      const ent = Object.entries(cache).filter(([, v]) => Date.now() - v.t < 3 * 864e5).slice(-300);
      await env.KV.put("viral:ai", JSON.stringify(Object.fromEntries(ent)));
    }
  }
  return cands.map((c) => {
    const a = cache[key(c)];
    // без AI — проста оцінка за масштабом
    const h = c.traffic >= 200000 ? 8 : c.traffic >= 50000 || c.geos.length >= 2 || c.srcCount >= 8 || c.posts >= 5000 ? 6 : 3;
    return { ...c, v: a ? a.v : h, m: a ? a.m : 5, sport: a ? a.s : isSport({ cat: kwCat(c.q + " " + c.news.map((n) => n.title).join(" ")) }), kw: a?.kw || c.q.split(" ").slice(0, 2).join(" "), uk: a?.uk || "", why: a?.why || "", ai: !!a };
  }).filter((c) => !c.sport && c.v >= 6).sort((a, b) => b.v * 10 + b.m - (a.v * 10 + a.m));
}
const fmtViral = (c) => `🔥 <b>${esc(c.uk || c.q)}</b>${c.uk && c.uk.toLowerCase() !== c.q.toLowerCase() ? ` <i>(${esc(c.q)})</i>` : ""}\n` +
  `    віральність ${c.v}/10 · мем-потенціал ${c.m}/10${c.traffic ? ` · ${num(c.traffic)}+ пошуків (${c.geos.join(", ")})` : ""}${c.srcCount ? ` · ${c.srcCount} видань` : ""}${c.posts ? ` · ${num(c.posts)} постів` : ""}\n` +
  (c.why ? `    📰 ${esc(c.why)}\n` : c.news[0]?.title ? `    📰 ${esc(c.news[0].title)}\n` : "") +
  (c.news[0]?.url ? `    <a href="${esc(c.news[0].url)}">новина →</a>` : c.bsky ? `    <a href="${esc(c.bsky)}">Bluesky →</a>` : "");

// ---------- Тема → токен (Jupiter search) ----------
async function themeTokens(env, kw) {
  const L = await getJSON(`https://lite-api.jup.ag/tokens/v2/search?query=${encodeURIComponent(kw)}`, {}, 300);
  const now = Date.now();
  return (Array.isArray(L) ? L : []).map(jupTok).filter((t) => t.ageH <= 72 && t.liq >= 10000 && (t.holders || 0) >= 100)
    .sort((a, b) => b.v1 - a.v1).slice(0, 3);
}

// ---------- Токени Solana з Jupiter (заміна заблокованого GeckoTerminal) ----------
function jupTok(x) {
  const s1 = x.stats1h || {}, s6 = x.stats6h || {}, s24 = x.stats24h || {};
  const created = Date.parse(x.firstPool?.createdAt || x.createdAt || "") || 0;
  const buyers = +s1.numBuys || 0, sellers = +s1.numSells || 0, org = x.organicScore ?? null;
  return {
    addr: x.id, token: x.id, sym: x.symbol || "?", name: x.name || "", price: +x.usdPrice || 0, liq: +x.liquidity || 0, fdv: +x.mcap || +x.fdv || 0,
    ageH: created ? (Date.now() - created) / 36e5 : 1e9, h1: +s1.priceChange, h6: +s6.priceChange, h24: +s24.priceChange,
    vol: (+s24.buyVolume || 0) + (+s24.sellVolume || 0), v1: (+s1.buyVolume || 0) + (+s1.sellVolume || 0), v6: (+s6.buyVolume || 0) + (+s6.sellVolume || 0),
    buyers, sellers, netBuyers: +s1.numNetBuyers || 0, orgBuyers: s1.numOrganicBuyers ?? null, holders: x.holderCount ?? null, holdCh: s1.holderChange ?? null,
    org, orgLabel: x.organicScoreLabel || "", launch: x.launchpad || "", dex: x.launchpad === "pump.fun" ? "pumpswap" : "",
    url: `https://dexscreener.com/solana/${x.id}`,
    fake: buyers >= FAKE_MIN_BUYERS && (sellers < buyers * FAKE_SELL_RATIO || (org != null && org < 15)),
    fakeWhy: buyers >= FAKE_MIN_BUYERS && sellers < buyers * FAKE_SELL_RATIO ? `продавців лише ${Math.round((sellers / Math.max(buyers, 1)) * 100)}% від покупців` : org != null && org < 15 ? `органічність ${Math.round(org)}/100 — торгують переважно боти` : "",
    thin: (+x.mcap || 0) > 0 && (+x.liquidity || 0) > 0 && x.liquidity / x.mcap < 0.05,
  };
}

// ---------- Мемкоїни (GeckoTerminal) ----------
async function memes(env, fresh = false) {
  // v2.1: джерело — Jupiter (GeckoTerminal і DexScreener блокують запити з Cloudflare)
  const load = async () => {
    const seen = new Map();
    for (const u of ["toptrending/5m?limit=50", "toptrending/1h?limit=50", "toptraded/1h?limit=50"]) {
      const L = await getJSON(`https://lite-api.jup.ag/tokens/v2/${u}`, {}, 60);
      for (const x of Array.isArray(L) ? L : []) {
        if (!x?.id || seen.has(x.id)) continue;
        const m = jupTok(x);
        if (m.ageH <= 24 * 30 && !STABLE.test(String(m.sym).toLowerCase())) seen.set(x.id, m);
      }
    }
    return [...seen.values()].sort((a, b) => b.vol - a.vol);
  };
  return fresh ? load() : cached(env, "memes", 180, load);
}
// Ранній сигнал: молода монета, обсяг за годину різко вищий за середній, покупців більше, ніж продавців
function isEarly(m) {
  const avgH = m.ageH >= 2 ? m.v6 / Math.min(6, m.ageH) : 0;
  return m.ageH <= EARLY_MAX_AGE_H && m.liq >= (CFGV.earlyLiq || EARLY_LIQ) && m.v1 >= EARLY_VOL_H1 && m.buyers >= EARLY_BUYERS &&
    m.buyers > m.sellers && !(m.h24 >= MEME_GROWTH) && (avgH === 0 || m.v1 >= 2 * avgH);
}
async function boosts(env) {
  return cached(env, "boosts", 300, async () => {
    const L = (await getJSON("https://api.dexscreener.com/token-boosts/latest/v1", {}, 120)) || [];
    const byChain = {};
    const seen = new Set();
    for (const b of L) {
      if (!b.tokenAddress || seen.has(b.tokenAddress)) continue;
      seen.add(b.tokenAddress);
      (byChain[b.chainId] ||= []).push(b);
    }
    const out = [];
    for (const [chain, arr] of Object.entries(byChain)) {
      const list = arr.slice(0, 30);
      const pairs = (await getJSON(`https://api.dexscreener.com/tokens/v1/${chain}/${list.map((b) => b.tokenAddress).join(",")}`, {}, 120)) || [];
      const best = {};
      for (const p of pairs) {
        const t = p.baseToken?.address;
        if (t && (!best[t] || (p.liquidity?.usd || 0) > (best[t].liquidity?.usd || 0))) best[t] = p;
      }
      for (const b of list) {
        const p = best[b.tokenAddress];
        if (!p) continue;
        out.push({
          token: b.tokenAddress, chain, sym: p.baseToken?.symbol || "?", boost: b.totalAmount || b.amount || 0,
          h1: p.priceChange?.h1, h24: p.priceChange?.h24, vol: p.volume?.h24 || 0, liq: p.liquidity?.usd || 0,
          ageH: p.pairCreatedAt ? (Date.now() - p.pairCreatedAt) / 36e5 : 1e9, url: p.url || b.url,
        });
      }
    }
    return out;
  });
}
function fmtMeme(m, i, boosted) {
  const age = m.ageH < 48 ? `${Math.round(m.ageH)} год` : `${Math.round(m.ageH / 24)} д`;
  const risky = m.liq && m.liq < MEME_LIQ ? " ⚠️ мала ліквідність" : "";
  return `${i != null ? i + 1 + ". " : ""}🐸 <b>${esc(m.sym)}</b> ${pct(m.h24)} за добу · ${pct(m.h1)} за год\n` +
    `    обсяг ${usd(m.vol)} · ліквідність ${m.liq ? usd(m.liq) : "—"} · капа ${usd(m.fdv)} · вік ${age}${m.dex === "pumpswap" ? " · pump.fun" : ""}${risky}\n` +
    (m.buyers ? `    за годину: ${m.buyers} покупок / ${m.sellers} продажів · обсяг ${usd(m.v1)}\n` : "") +
    (m.holders ? `    власників ${num(m.holders)}${m.holdCh != null && isFinite(m.holdCh) ? ` (${pct(m.holdCh)} за год)` : ""}${m.org != null ? ` · органічність ${Math.round(m.org)}/100` : ""} · ціна ${fp(m.price)}\n` : "") +
    (boosted ? "    💰 автори платять за просування на DexScreener\n" : "") +
    (m.fake ? `    ⚠️ схоже на штучні покупки: ${m.fakeWhy || `продавців лише ${Math.round((m.sellers / Math.max(m.buyers, 1)) * 100)}% від покупців`}\n` : "") +
    (m.thin ? "    ⚠️ тонка ліквідність відносно капи: ціну легко обвалити\n" : "") +
    `    <a href="${m.url}">графік →</a>`;
}

// ---------- Інші джерела ----------
async function coins(env) {
  return cached(env, "coins", 600, async () => {
    const j = await cgTrending(env);
    return (j.coins || []).slice(0, 12).map(({ item: it }) => ({
      id: it.id, name: it.name, sym: it.symbol, rank: it.market_cap_rank,
      ch: it.data?.price_change_percentage_24h?.usd, url: `https://www.coingecko.com/en/coins/${it.id}`,
    }));
  });
}
async function movers(env) {
  if (!env.ALPHAVANTAGE_KEY) return [];
  // безкоштовно 25 запитів на добу → кеш 2 год
  return cached(env, "movers", 7200, async () => {
    const j = await getJSON(`https://www.alphavantage.co/query?function=TOP_GAINERS_LOSERS&apikey=${env.ALPHAVANTAGE_KEY}`, {}, 600);
    if (!j?.top_gainers) { console.log("AlphaVantage", JSON.stringify(j || {}).slice(0, 200)); return []; }
    const norm = (L, kind) => (L || []).map((x) => ({ kind, t: x.ticker, price: +x.price, chg: parseFloat(x.change_percentage), vol: +x.volume }))
      .filter((x) => x.price >= 1 && x.vol >= 500000 && /^[A-Z.]{1,5}$/.test(x.t));
    return [...norm(j.top_gainers, "up").slice(0, 6), ...norm(j.top_losers, "down").slice(0, 4), ...norm(j.most_actively_traded, "active").slice(0, 6)];
  });
}
async function fnews(env) {
  if (!env.FINNHUB_KEY) return [];
  return cached(env, "fnews", 3600, async () => {
    const j = await getJSON(`https://finnhub.io/api/v1/news?category=general&token=${env.FINNHUB_KEY}`, {}, 600);
    const L = (Array.isArray(j) ? j : []).slice(0, 6);
    const tt = await translate(env, L.map((n) => n.headline));
    return L.map((n, i) => ({ t: tt[i], src: n.source, url: n.url, ts: (n.datetime || 0) * 1000 }));
  });
}
async function fcal(env) {
  if (!env.FINNHUB_KEY) return [];
  return cached(env, "fcal", 21600, async () => {
    const d0 = new Date().toISOString().slice(0, 10);
    const d7 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
    const d14 = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
    const ipo = await getJSON(`https://finnhub.io/api/v1/calendar/ipo?from=${d0}&to=${d14}&token=${env.FINNHUB_KEY}`, {}, 3600);
    const ern = await getJSON(`https://finnhub.io/api/v1/calendar/earnings?from=${d0}&to=${d7}&token=${env.FINNHUB_KEY}`, {}, 3600);
    const ipos = (ipo?.ipoCalendar || []).filter((x) => x.name).slice(0, 5).map((x) => ({ kind: "ipo", date: x.date, name: x.name, sym: x.symbol || "", price: x.price || "", ex: x.exchange || "" }));
    const earn = (ern?.earningsCalendar || []).filter((x) => x.revenueEstimate).sort((a, b) => b.revenueEstimate - a.revenueEstimate)
      .slice(0, 8).map((x) => ({ kind: "earn", date: x.date, sym: x.symbol, rev: x.revenueEstimate, hour: x.hour }));
    return [...ipos, ...earn, { kind: "stamp" }];
  });
}
async function poly(env) {
  return cached(env, "poly", 3600, async () => {
    const j = await getJSON("https://gamma-api.polymarket.com/markets?order=volume24hr&ascending=false&closed=false&limit=10", {}, 300);
    const L = (j || []).slice(0, 10);
    const qs = await translate(env, L.map((m) => m.question));
    return L.map((m, i) => {
      let yes = null;
      try { yes = parseFloat(JSON.parse(m.outcomePrices)[0]) * 100; } catch {}
      return { q: qs[i], yes, vol: +m.volume24hr || 0, chg: m.oneDayPriceChange != null ? m.oneDayPriceChange * 100 : null,
        url: `https://polymarket.com/event/${m.events?.[0]?.slug || m.slug}` };
    });
  });
}
async function bsky(env) {
  return cached(env, "bsky", 3600, async () => {
    const j = await getJSON("https://public.api.bsky.app/xrpc/app.bsky.unspecced.getTrends?limit=10", {}, 300);
    const L = (j?.trends || []).slice(0, 10);
    const tr = await translate(env, L.flatMap((t) => [t.displayName || t.topic, t.description || ""]));
    return L.map((t, i) => ({ t: tr[2 * i], d: tr[2 * i + 1], posts: t.postCount || 0, cat: t.category || "", url: "https://bsky.app" + (t.link || "") }));
  });
}
async function hn(env) {
  return cached(env, "hn", 3600, async () => {
    const ids = ((await getJSON("https://hacker-news.firebaseio.com/v0/topstories.json", {}, 300)) || []).slice(0, 10);
    const L = (await Promise.all(ids.map((id) => getJSON(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {}, 300)))).filter(Boolean);
    const tt = await translate(env, L.map((s) => s.title));
    return L.map((s, i) => ({ t: tt[i], score: s.score, comments: s.descendants || 0, url: s.url || `https://news.ycombinator.com/item?id=${s.id}`, hn: `https://news.ycombinator.com/item?id=${s.id}` }));
  });
}
async function gh(env) {
  return cached(env, "gh", 3600, async () => {
    const d = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    const j = await getJSON(`https://api.github.com/search/repositories?q=created:>${d}&sort=stars&order=desc&per_page=10`, { Accept: "application/vnd.github+json", ...(env.GITHUB_TOKEN ? { Authorization: "Bearer " + env.GITHUB_TOKEN } : {}) }, 600);
    const L = j?.items || [];
    const ds = await translate(env, L.map((r) => (r.description || "").slice(0, 160)));
    return L.map((r, i) => ({ name: r.full_name, desc: ds[i], stars: r.stargazers_count, url: r.html_url }));
  });
}
async function appleList(kind) {
  const j = await getJSON(`https://itunes.apple.com/us/rss/${kind}/limit=50/json`, {}, 900);
  return (j?.feed?.entry || []).map((x) => ({ id: x.id?.attributes?.["im:id"], name: x["im:name"]?.label, by: x["im:artist"]?.label || "", url: x.id?.label }));
}
async function withNew(env, key, list) {
  const today = new Date().toISOString().slice(0, 10);
  const s = await kvJSON(env, "snap:" + key, {});
  if (s.date !== today && list.length) {
    s.prev = s.cur || []; s.cur = list.map((x) => x.id); s.date = today;
    await env.KV.put("snap:" + key, JSON.stringify(s));
  }
  const prev = new Set(s.prev || []);
  return list.map((x, i) => ({ ...x, pos: i + 1, new: prev.size > 0 && !prev.has(x.id) }));
}
async function apps(env) {
  return cached(env, "apps", 3600, async () => withNew(env, "apps", await appleList("topfreeapplications")));
}
async function music(env) {
  return cached(env, "music", 3600, async () => {
    const dz = await getJSON("https://api.deezer.com/chart/0/tracks?limit=10", {}, 900);
    const ap = await withNew(env, "songs", await appleList("topsongs"));
    return [
      ...(dz?.data || []).map((x, i) => ({ src: "dz", pos: i + 1, name: x.title, by: x.artist?.name, url: x.link })),
      ...ap.slice(0, 10).map((x) => ({ src: "ap", ...x })),
    ];
  });
}

// ---------- Лістинги Coinbase / Kraken ----------
async function listingsCheck(env) {
  const st = await kvJSON(env, "listings", { cb: null, kr: null, log: [] });
  const found = [];
  const cbj = await getJSON("https://api.exchange.coinbase.com/products", {}, 60);
  if (Array.isArray(cbj) && cbj.length > 100) {
    const cur = [...new Set(cbj.filter((p) => !p.trading_disabled && /^(USD|USDC|USDT)$/.test(p.quote_currency)).map((p) => p.base_currency))];
    if (st.cb) for (const c of cur) if (!st.cb.includes(c)) found.push({ ex: "Coinbase", sym: c, url: `https://www.coinbase.com/advanced-trade/spot/${c}-USD` });
    st.cb = cur;
  }
  const krj = await getJSON("https://api.kraken.com/0/public/Assets", {}, 60);
  if (krj?.result && Object.keys(krj.result).length > 100) {
    const cur = Object.values(krj.result).map((a) => a.altname);
    if (st.kr) for (const c of cur) if (!st.kr.includes(c)) found.push({ ex: "Kraken", sym: c, url: `https://pro.kraken.com/app/trade/${c}-USD` });
    st.kr = cur;
  }
  for (const f of found) st.log.unshift({ ...f, ts: Date.now() });
  st.log = st.log.slice(0, 30);
  await env.KV.put("listings", JSON.stringify(st));
  return found;
}
// ---------- Ф'ючерси OKX: відкритий інтерес ----------
// Ф'ючерси: MEXC (стабільно відповідає Cloudflare); якщо недоступний — OKX.
// Формат точки: { "SOL-USDT-SWAP": [OI у $, ціна, обсяг за добу у $, ціна 24 год тому] }
async function okxSnapshot(env, keep = 12) {
  const d = {};
  let src = "mexc";
  const mx = await getJSON("https://contract.mexc.com/api/v1/contract/ticker", {}, 60);
  if (mx?.data?.length) {
    let cs = await kvJSON(env, "mexc:cs", null);
    if (!cs?.tf || Date.now() - (cs.ts || 0) > 3 * 864e5) {
      const det = await getJSON("https://contract.mexc.com/api/v1/contract/detail", {}, 3600);
      if (det?.data?.length) {
        cs = { ts: Date.now(), m: {}, tf: [] };
        for (const c of det.data) if (/_USDT$/.test(c.symbol)) {
          cs.m[c.symbol] = +c.contractSize;
          // ф'ючерси на акції, фонди, індекси, золото — не крипта
          if ((c.conceptPlate || []).some((z) => /tradfi|stock|etf|index|metal|commodit|forex/i.test(z))) cs.tf.push(c.symbol);
        }
        await env.KV.put("mexc:cs", JSON.stringify(cs));
      }
    }
    const tf = new Set(cs?.tf || []);
    for (const t of mx.data) {
      if (!/_USDT$/.test(t.symbol) || !(+t.lastPrice > 0) || tf.has(t.symbol)) continue;
      const px = +t.lastPrice, size = cs?.m?.[t.symbol] || 0;
      d[t.symbol.replace("_USDT", "-USDT-SWAP")] = [Math.round((+t.holdVol || 0) * size * px), px, Math.round(+t.amount24 || 0), +(px / (1 + (+t.riseFallRate || 0))).toPrecision(8)];
    }
  } else {
    src = "okx";
    const [oi, tk] = await Promise.all([
      getJSON("https://www.okx.com/api/v5/public/open-interest?instType=SWAP", {}, 60),
      getJSON("https://www.okx.com/api/v5/market/tickers?instType=SWAP", {}, 60),
    ]);
    if (!oi?.data || !tk?.data) return null;
    const T = {};
    for (const t of tk.data) T[t.instId] = t;
    for (const o of oi.data) {
      const t = T[o.instId];
      if (/-USDT-SWAP$/.test(o.instId) && t && +t.last) d[o.instId] = [Math.round(+o.oiUsd || 0), +t.last, Math.round((+t.volCcy24h || 0) * +t.last), +t.open24h || 0];
    }
  }
  if (!Object.keys(d).length) return null;
  // порівнюємо лише точки з тієї самої біржі (OI на різних біржах різний)
  const hist = (await kvJSON(env, "oi:hist", [])).filter((h) => (h.src || "okx") === src);
  hist.push({ ts: Date.now(), src, d });
  while (hist.length > keep) hist.shift();
  await env.KV.put("oi:hist", JSON.stringify(hist));
  return hist;
}
function oiChanges(hist) {
  if (!hist || hist.length < 2) return [];
  const now = hist[hist.length - 1];
  const old = hist.find((h) => now.ts - h.ts >= 3.5 * 36e5) || hist[0];
  const hours = (now.ts - old.ts) / 36e5;
  const out = [];
  for (const [id, [oiUsd, px]] of Object.entries(now.d)) {
    const o = old.d[id];
    if (!o || !o[0] || !o[1] || oiUsd < OI_MIN_USD) continue;
    out.push({ id, sym: id.replace("-USDT-SWAP", ""), px, oiUsd, oiChg: (oiUsd / o[0] - 1) * 100, pxChg: (px / o[1] - 1) * 100, hours });
  }
  return out.sort((a, b) => b.oiChg - a.oiChg);
}
const fmtOi = (x) => `• <a href="https://futures.mexc.com/exchange/${x.sym}_USDT">${esc(x.sym)}</a> OI ${pct(x.oiChg)} · ціна ${pct(x.pxChg)} · OI ${usd(x.oiUsd)}`;
// ---------- Інтерес CoinGecko: тренд без росту ціни ----------
async function interestCheck(env) {
  const cgR = await cgTrending(env, 60), L = cgR.coins;
  if (!L.length || cgR.age > 0) return []; // v3.1: відмова CoinGecko більше не стирає пам'ять про тренди
  const prev = await kvJSON(env, "cg:prev", { ranks: {}, seen: {} });
  const now = Date.now();
  const out = [];
  L.slice(0, 15).forEach(({ item: it }, i) => {
    const ch = it.data?.price_change_percentage_24h?.usd;
    const was = prev.ranks[it.id];
    const newcomer = !prev.seen[it.id] || now - prev.seen[it.id] > 7 * 864e5;
    const climbed = was != null && was - i >= 5;
    if ((newcomer || climbed) && ch != null && Math.abs(ch) < INTEREST_MAX_CHG && Object.keys(prev.ranks).length)
      out.push({ id: it.id, name: it.name, sym: it.symbol, rank: i + 1, mcap: it.market_cap_rank, ch, newcomer, price: +it.data?.price || 0, url: `https://www.coingecko.com/en/coins/${it.id}` });
  });
  const ranks = {};
  L.slice(0, 15).forEach(({ item: it }, i) => { ranks[it.id] = i; prev.seen[it.id] = prev.seen[it.id] && now - prev.seen[it.id] < 7 * 864e5 ? prev.seen[it.id] : now; });
  for (const k of Object.keys(prev.seen)) if (now - prev.seen[k] > 14 * 864e5) delete prev.seen[k];
  await env.KV.put("cg:prev", JSON.stringify({ ranks, seen: prev.seen }));
  return out;
}
const fmtInterest = (c) => `👀 <b>${esc(c.name)}</b> (${esc(c.sym)}) — ${c.newcomer ? "щойно потрапила в тренд" : "швидко піднімається в тренді"} CoinGecko (#${c.rank}), а ціна за добу лише ${pct(c.ch)}\n    люди вже шукають, росту ще немає · капа #${c.mcap || "—"} · <a href="${c.url}">монета →</a>`;

// ---------- Накопичення: обсяг росте, ціна стоїть (CoinGecko markets) ----------
async function marketsSnapshot(env) {
  const j = await getJSON("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=volume_desc&per_page=250&page=1&price_change_percentage=24h", {}, 300);
  if (!Array.isArray(j) || !j.length) return null;
  const d = {};
  for (const c of j) {
    if (!(c.market_cap >= ACC_MIN_MCAP) || STABLE.test(c.symbol) || /wrapped|bridged|staked|usd|dollar|euro|gold|tokenized|stock/i.test(c.name)) continue;
    d[c.id] = [Math.round(c.total_volume), Math.round(c.market_cap), +(c.price_change_percentage_24h || 0).toFixed(1), String(c.symbol).toUpperCase(), c.name, +c.current_price || 0];
  }
  const hist = await kvJSON(env, "mk:hist", []);
  hist.push({ ts: Date.now(), d });
  while (hist.length > 14) hist.shift();
  await env.KV.put("mk:hist", JSON.stringify(hist));
  return hist;
}
function accChanges(hist) {
  if (!hist || !hist.length) return { list: [], hours: 0 };
  const now = hist[hist.length - 1];
  const old = [...hist].reverse().find((h) => now.ts - h.ts >= 20 * 36e5);
  const list = [];
  for (const [id, [vol, mcap, chg, sym, name, price]] of Object.entries(now.d)) {
    const o = old?.d[id];
    const volX = o && o[0] ? vol / o[0] : null;
    list.push({ id, sym, name, vol, mcap, chg, volX, turn: vol / mcap, price: price || 0 });
  }
  if (old) list.sort((a, b) => (b.volX || 0) - (a.volX || 0));
  else list.sort((a, b) => b.turn - a.turn);
  return { list, hours: old ? Math.round((now.ts - old.ts) / 36e5) : 0 };
}
const fmtAcc = (x) => `• <a href="https://www.coingecko.com/en/coins/${x.id}">${esc(x.name)}</a> (${esc(x.sym)}) — обсяг ${x.volX ? "×" + x.volX.toFixed(1) + " за добу" : usd(x.vol) + " (" + Math.round(x.turn * 100) + "% від капи)"} · ціна ${pct(x.chg)} · капа ${usd(x.mcap)}`;

// ---------- Polymarket: крипто-ставки ----------
async function polyCrypto(env, fresh = false) {
  const load = async () => {
    const j = await getJSON("https://gamma-api.polymarket.com/markets?tag_id=21&closed=false&order=volume24hr&ascending=false&limit=15", {}, 300);
    return (Array.isArray(j) ? j : []).map((m) => {
      let yes = null;
      try { yes = parseFloat(JSON.parse(m.outcomePrices)[0]) * 100; } catch {}
      return { id: m.id, q: m.question, yes, vol: +m.volume24hr || 0, chg: m.oneDayPriceChange != null ? m.oneDayPriceChange * 100 : null,
        url: `https://polymarket.com/event/${m.events?.[0]?.slug || m.slug}` };
    });
  };
  if (fresh) return load();
  return cached(env, "polyc", 3600, async () => {
    const L = await load();
    const qs = await translate(env, L.map((m) => m.q));
    return L.map((m, i) => ({ ...m, q: qs[i] }));
  });
}
const fmtPoly = (m) => `<b>${esc(m.q)}</b>\n📊 «Так» ${m.yes != null ? Math.round(m.yes) + "%" : "—"}${m.chg != null ? ` (${m.chg >= 0 ? "+" : ""}${m.chg.toFixed(1)} п.п. за добу)` : ""} · обсяг за добу ${usd(m.vol)}\n<a href="${m.url}">ринок →</a>`;

// ---------- Розробка: нові релізи великих крипто-проєктів (GitHub) ----------
async function devCheck(env) {
  const st = await kvJSON(env, "gh:rel", { i: 0, r: {} });
  const found = [];
  const h = { Accept: "application/vnd.github+json", ...(env.GITHUB_TOKEN ? { Authorization: "Bearer " + env.GITHUB_TOKEN } : {}) };
  const batch = [];
  for (let k = 0; k < 8; k++) batch.push(DEV_REPOS[(st.i + k) % DEV_REPOS.length]);
  st.i = (st.i + 8) % DEV_REPOS.length;
  await Promise.all(batch.map(async ([coin, repo]) => {
    const j = await getJSON(`https://api.github.com/repos/${repo}/releases?per_page=1`, h, 600);
    const r = Array.isArray(j) ? j[0] : null;
    if (!r?.tag_name) return;
    const prev = st.r[repo];
    const rec = { coin, tag: r.tag_name, pre: !!r.prerelease || /testnet|devnet|rc|alpha|beta/i.test(r.tag_name), ts: Date.parse(r.published_at) || Date.now(), url: r.html_url };
    if (prev && prev.tag !== rec.tag) found.push({ repo, ...rec });
    st.r[repo] = rec;
  }));
  await env.KV.put("gh:rel", JSON.stringify(st));
  return found;
}
const fmtDev = (x) => `🛠 <b>${esc(x.coin)}</b> — реліз <a href="${x.url}">${esc(x.tag)}</a>${x.pre ? " (тестовий)" : ""} · ${ago(x.ts)}`;

// ---------- Статистика сигналів (v1.7) ----------
// Кожен сигнал записується з ціною в момент відправки, ціною BTC/SOL (ринок) і ознаками (ліквідність, вік, буст…).
// Потім бот стежить за ціною 7 днів: точки шляху (1, 2, 4, 6, 12, 24, 48, 72, 168 год), пік, мінімум,
// коли вперше було +20/50/100/200%, «руг». Окремо пишеться контрольна група — випадкові мемкоїни без сигналу.
const SIG_TYPES = {
  early: "🌱 Ранні мемкоїни", meme: "🐸 Мемкоїни, що злетіли", interest: "👀 Шукають, ціна стоїть",
  acc: "🧲 Накопичення", oi: "📊 Ф'ючерси OKX", list: "🏦 Нові лістинги", poly: "🎲 Крипто-ставки",
  ctrl: "🧪 Контроль (випадкові мемкоїни)",
  viral: "🔥 Віральна тема → токен", combo: "👀🛒 Інтерес + купівля",
  scan: "🔎 Дрібні: тихий набір", pump: "⚡ Дрібні: розгін", pumpq: "⚡🔎 Розгін після тихого набору", evm: "🟦 Тренди Base / BSC",
  al_e: "🏆🌱 Рейтинг: зародження", al_a: "🏆🟡 Рейтинг: накопичення", al_m: "🏆🚀 Рейтинг: розгін", al_d: "🏆🔴 Рейтинг: ризик виходу",
  hot: "🔥 Інтерес + гроші: шанс на ікс", xmeme: "🔥 Віральний токен: шанс на ікс", cn_s: "🔻 Крипта: можливий шорт", cn_e: "📅 Лістинг Upbit / Bithumb", ctl: "⚖️ Випадкова монета для порівняння",
  cn_y: "🟡 Крипта: накопичення (1 ознака)", cn_g: "🟢 Крипта: стоїть, але набирають (2+)", cn_r: "🚀 Крипта: почався рух", cn_w: "🟡 Крипта: вже виросла, дивись", cn_n: "🆕 Крипта: новий лістинг",
  hid: "🧪 Приховане накопичення (Solana)", hidf: "🧪 Ф'ючерсне накопичення",
  wl: "📡 Можливість (зі списку спостереження)", btcw: "🟠 Біткоїн-кити накопичують",
  rocket: "🚀 РУХ ЗАРАЗ (підтверджений)", smart: "🐋 Розумні гаманці (3+)", smart2: "🐋 Розумні гаманці (2)", whale: "🐳 Кити Hyperliquid (лонг)",
  pre8: "⚡ Крипта 8–10", pre5: "🔮 Крипта 5–7", pre3: "· Крипта 3–4 (без сповіщень)",
  stk8: "⚡ Акції 8–10", stk5: "🔮 Акції 5–7", stk3: "· Акції 3–4 (без сповіщень)",
};
const SHORT = { scan: "🔎Набір", pump: "⚡Розгін", pumpq: "⚡🔎Набір→", evm: "🟦Base/BSC", al_e: "🏆Зародж", al_a: "🏆Накопич", al_m: "🏆Розгін", al_d: "🏆Ризик", hot: "🔥Ікс", xmeme: "🔥Токен", cn_s: "🔻Шорт", cn_e: "📅Подія", ctl: "⚖️Випадк", cn_y: "🟡Накопич", cn_g: "🟢Набирают", cn_r: "🚀Рух", cn_w: "🟡Виросла", cn_n: "🆕Лістинг", hid: "🧪Прихов", hidf: "🧪Ф'юч", wl: "📡 Можлив", btcw: "BTC-кити", rocket: "🚀 Рух", smart: "Гаманці3", smart2: "Гаманці2", whale: "Кити", pre8: "Кр 8-10", pre5: "Кр 5-7", pre3: "Кр 3-4", stk8: "Ак 8-10", stk5: "Ак 5-7", stk3: "Ак 3-4", viral: "Віральні", combo: "Інт+куп", early: "Ранні", meme: "Злетіли", interest: "Шукають", acc: "Накопич", oi: "Ф'ючерси", list: "Лістинги", poly: "Ставки", ctrl: "Контроль" };
const CPS = [0.25, 0.5, 1, 2, 4, 6, 12, 24, 48, 72, 168];
const LEVELS = [20, 50, 100, 200];
const EXIT_T = [1, 2, 4, 6, 12, 24];
const MIN_N = 20; // менше — висновків не робимо
const median = (a) => { a = a.filter((v) => v != null && isFinite(v)); if (!a.length) return null; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const mean = (a) => { a = a.filter((v) => v != null && isFinite(v)); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
const share = (a, f) => (a.length ? (a.filter(f).length / a.length) * 100 : null);
// зміна: для Polymarket — пункти ймовірності в напрямку сигналу, для решти — відсотки
const chgOf = (g, p) => (p == null || g.p0 == null ? null : g.src === "pm" ? (p - g.p0) * (g.dir || 1) : g.p0 > 0 ? (p / g.p0 - 1) * 100 * (g.dir < 0 ? -1 : 1) : null);
const fmtChg = (g, v) => (v == null ? "—" : g.src === "pm" ? `${v >= 0 ? "+" : ""}${v.toFixed(1)} п.п.` : pct(v));
const mktOf = (g) => (g.src === "gt" ? "sol" : "btc");
// мемкоїни: комісії 1.5% + проковзування угоди на $500 туди й назад залежно від ліквідності пулу (v3.1)
const COST = (g) => (g.src === "gt" || g.src === "be" ? (g.liq > 0 ? Math.min(40, Math.max(3, 1.5 + 2e5 / g.liq)) : 3) : g.src === "stk" ? 0.2 : g.src === "pm" ? 1 : 0.5); // комісії + проковзування, %

async function priceFetch(env, sigs, diag = {}) {
  const out = {};
  // токени Solana: Jupiter (ціна токена по всіх живих пулах); запасний — DexScreener, лише найліквідніша пара від $5000.
  // Ціни «мертвих» пулів (ліквідність ~0) — сміття, тому не беруться.
  const gt = sigs.filter((g) => g.src === "gt");
  const toks = [...new Set(gt.map((g) => g.tok).filter(Boolean))];
  const jp = {};
  for (let i = 0; i < toks.length; i += 50) {
    const j = await getJSON(`https://lite-api.jup.ag/price/v3?ids=${toks.slice(i, i + 50).join(",")}`, {}, 0);
    for (const [k, v] of Object.entries(j || {})) if (v?.usdPrice) jp[k] = { p: +v.usdPrice, liq: v.liquidity ?? null, src: "jup" };
  }
  const missT = toks.filter((t) => !jp[t]).slice(0, 60);
  for (let i = 0; i < missT.length; i += 30) {
    const L = await getJSON(`https://api.dexscreener.com/tokens/v1/solana/${missT.slice(i, i + 30).join(",")}`, {}, 0);
    const best = {};
    for (const p of Array.isArray(L) ? L : []) { const t = p.baseToken?.address, liq = p.liquidity?.usd || 0; if (t && (!best[t] || liq > best[t].liq)) best[t] = { p: +p.priceUsd || null, liq, src: "dex" }; }
    for (const [t, v] of Object.entries(best)) jp[t] = v.liq >= 5000 ? v : { p: null, liq: v.liq, src: "dex" };
  }
  for (const g of gt) if (g.tok && jp[g.tok]) out["gt:" + g.ref] = jp[g.tok];
  diag.gt = [gt.filter((g) => out["gt:" + g.ref]?.p).length, gt.length];
  // звичайні монети + ринок (BTC, SOL): MEXC (усі ціни одним запитом, стабільно з Cloudflare); запасний — CoinGecko
  const cgs = sigs.filter((g) => g.src === "cg");
  const m = {};
  {
    const L = await getJSON("https://api.mexc.com/api/v3/ticker/price", {}, 0);
    for (const x of Array.isArray(L) ? L : []) if (x.symbol.endsWith("USDT")) m[x.symbol.slice(0, -4)] = +x.price;
    if (m.BTC) out["cg:bitcoin"] = { p: m.BTC };
    if (m.SOL) out["cg:solana"] = { p: m.SOL };
    for (const g of cgs) if (m[String(g.sym).toUpperCase()]) out["cg:" + g.ref] = { p: m[String(g.sym).toUpperCase()] };
  }
  const missIds = [...new Set([...(out["cg:bitcoin"] ? [] : ["bitcoin"]), ...(out["cg:solana"] ? [] : ["solana"]), ...cgs.filter((g) => !out["cg:" + g.ref]).map((g) => g.ref)])];
  for (let i = 0; i < missIds.length; i += 100) {
    const j = await getJSON(`https://api.coingecko.com/api/v3/simple/price?ids=${missIds.slice(i, i + 100).join(",")}&vs_currencies=usd`, {}, 0);
    for (const [id, v] of Object.entries(j || {})) if (v?.usd) out["cg:" + id] = { p: +v.usd };
  }
  if (!out["cg:solana"]) {
    const j = await getJSON("https://lite-api.jup.ag/price/v3?ids=So11111111111111111111111111111111111111112", {}, 0);
    const v = j?.So11111111111111111111111111111111111111112?.usdPrice;
    if (v) out["cg:solana"] = { p: +v };
  }
  // v3.4: нормальна крипта — спершу ф'ючерси MEXC (там рахуємо сигнал), інакше спот
  const mxs = sigs.filter((g) => g.src === "mx");
  if (mxs.length) {
    const need = new Set(mxs.map((g) => g.vn || (g.fut ? "mxf" : "mx"))), PX = { mx: m };
    if (need.has("mxf")) { PX.mxf = {}; for (const t of (await getJSON("https://contract.mexc.com/api/v1/contract/ticker", {}, 0))?.data || []) if (/_USDT$/.test(t.symbol)) PX.mxf[t.symbol.slice(0, -5)] = +t.lastPrice; }
if (need.has("ku")) { PX.ku = {}; for (const t of (await getJSON("https://api.kucoin.com/api/v1/market/allTickers", {}, 0))?.data?.ticker || []) if (t.symbol.endsWith("-USDT")) PX.ku[t.symbol.slice(0, -5)] = +t.last; }
    if (need.has("gt")) { PX.gt = {}; const j = await getJSON("https://api.gateio.ws/api/v4/spot/tickers", {}, 0); for (const t of Array.isArray(j) ? j : []) if (t.currency_pair.endsWith("_USDT")) PX.gt[t.currency_pair.slice(0, -5)] = +t.last; }
    for (const g of mxs) { const v = PX[g.vn || (g.fut ? "mxf" : "mx")]?.[g.sym]; if (v > 0) out["mx:" + g.ref] = { p: v }; }
  }
  out.mkt = { btc: out["cg:bitcoin"]?.p || null, sol: out["cg:solana"]?.p || null };
  // поштучні: ф'ючерси OKX, лістинги, Polymarket (не більше 6 кожного за запуск)
  // v3.1: ціни Birdeye — не частіше разу на 2 год, щоб вистачило безкоштовного ліміту
  const bd = new Date();
  if (bd.getUTCHours() % 2 === 1 && bd.getUTCMinutes() < 5 && !apiTight("birdeye")) Object.assign(out, await bePrices(env, sigs.filter((g) => g.src === "be")));
  const cnt = { okx: 0, cb: 0, pm: 0, stk: 0 };
  for (const g of sigs) {
    if (g.src === "okx" && m[g.sym]) { out["okx:" + g.ref] = { p: m[g.sym] }; continue; } // ф'ючерси OKX — ціна з MEXC одним запитом
    if (!(g.src in cnt) || cnt[g.src] >= 6 || out[g.src + ":" + g.ref] !== undefined) continue;
    if (g.src === "stk" && (cnt.stk >= 25 || !env.FINNHUB_KEY)) continue;
    cnt[g.src]++;
    if (g.src === "stk") {
      const q = await getJSON(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(g.ref)}&token=${env.FINNHUB_KEY}`, {}, 0);
      out["stk:" + g.ref] = q?.c > 0 ? { p: +q.c } : null;
    } else if (g.src === "okx") {
      const j = await getJSON(`https://www.okx.com/api/v5/market/ticker?instId=${g.ref}`, {}, 0);
      out["okx:" + g.ref] = j?.data?.[0]?.last ? { p: +j.data[0].last } : null;
    } else if (g.src === "cb") {
      const j = await getJSON(`https://api.exchange.coinbase.com/products/${g.ref}-USD/ticker`, {}, 0);
      let px = +j?.price || null;
      if (!px) {
        const k = await getJSON(`https://api.kraken.com/0/public/Ticker?pair=${g.ref}USD`, {}, 0);
        const r = k?.result && Object.values(k.result)[0];
        px = r ? +r.c?.[0] || null : null;
      }
      out["cb:" + g.ref] = px ? { p: px } : null;
    } else if (g.src === "pm") {
      const j = await getJSON(`https://gamma-api.polymarket.com/markets/${g.ref}`, {}, 0);
      try { out["pm:" + g.ref] = { p: parseFloat(JSON.parse(j.outcomePrices)[0]) * 100 }; } catch { out["pm:" + g.ref] = null; }
    }
  }
  return out;
}

// Оновлення: мемкоїни щоразу (30 хв), решта — раз на 2 год. Повертає сповіщення ×2 / ×5.
async function trackSignals(env, sigs, now) {
  const active = sigs.filter((g) => !g.done && (g.src === "gt" || ["wl", "pumpq", "pump"].includes(g.type) || ((g.sent || g.ctl) && g.E && !g.exitSent) || now - (g.lt || 0) >= 2 * 36e5));
  const diag = {};
  const px = await priceFetch(env, active, diag);
  const follow = [];
  for (const g of active) {
    const v = px[g.src + ":" + g.ref];
    const age = now - g.ts, ageH = age / 36e5;
    // старі сигнали (до v1.7), для яких ціни першої доби не збирались, не беремо в статистику «через добу»
    if (g.lt == null && ageH > 26 && g.p1 == null) g.legacy = true;
    if (v && g.src === "gt" && v.liq != null) { g.lowR = v.liq < 1000 ? (g.lowR || 0) + 1 : 0; if (g.lowR >= 2) g.rug = true; } // v3.4: один збій джерела — ще не руг
    if (!v || v.p == null || (!(v.p > 0) && g.src !== "pm")) continue;
    // захист від сміттєвих стрибків: ×20 за одне оновлення приймаємо лише від Jupiter при ліквідності від $10K
    const prev = g.last ?? g.p0;
    // v2.4: стрибок понад ×5 за одне оновлення приймаємо лише тоді, коли наступне оновлення його підтвердить (±50%)
    if (g.src === "gt" && prev > 0 && v.p / prev > 5) {
      if (!(g.pend > 0) || Math.abs(v.p / g.pend - 1) > 0.5) { g.pend = v.p; g.jumps = (g.jumps || 0) + 1; continue; }
    }
    delete g.pend;
    const p = v.p, val = g.src === "pm" ? (p - g.p0) * (g.dir || 1) : p / g.p0;
    g.last = p; g.lt = now;
    if (g.max == null || p > g.max) { g.max = p; g.tMax = +ageH.toFixed(1); }
    if (g.min == null || p < g.min) g.min = p;
    if (age <= 864e5) { if (g.max1 == null || p > g.max1) { g.max1 = p; g.tMax1 = +ageH.toFixed(1); } if (g.min1 == null || p < g.min1) g.min1 = p; }
    g.path ||= {};
    for (const cp of CPS) if (g.path[cp] == null && ageH >= cp && ageH <= cp * 1.5 + 1) g.path[cp] = +val.toFixed(4);
    if (g.src !== "pm") {
      g.hit ||= {};
      for (const L of LEVELS) if (g.hit[L] == null && p >= g.p0 * (1 + L / 100)) g.hit[L] = +ageH.toFixed(1);
      if (p <= g.p0 * 0.1) g.rug = true;
    }
    const mk = px.mkt[mktOf(g)];
    if (g.p1 == null && ageH >= 24 && ageH <= 30) { g.p1 = p; g.m1 = mk; }
    if (ageH >= TRACK_DAYS * 24) { g.p7 = p; g.m7 = mk; g.done = true; }
    if (g.src !== "pm" && g.p0 > 0 && g.type !== "ctrl") {
      const x = p / g.p0, h = Math.max(1, Math.round(ageH));
      const lvl = x >= 10 && !g.m10 ? 10 : x >= 5 && !g.m5 ? 5 : x >= 2 && !g.m2 ? 2 : 0;
      if (lvl && (g.src !== "gt" || v.src === "jup")) {
        g.m2 = true; if (lvl >= 5) g.m5 = true; if (lvl >= 10) g.m10 = true;
        // повідомлення про ікси — див. trackStep()
      }
    }
  }
  // Якщо джерело цін 3 запуски поспіль не віддало нічого — одне попередження на добу
  const fail = (await kvJSON(env, "track:diag", {})).fail || { gt: 0, cg: 0, warned: "" };
  for (const k of ["gt", "cg"]) fail[k] = diag[k] && diag[k][1] >= 5 && diag[k][0] === 0 ? fail[k] + 1 : 0;
  const bad = ["gt", "cg"].filter((k) => fail[k] >= 3);
  if (bad.length && fail.warned !== aiDay()) {
    fail.warned = aiDay();
    follow.push(`⚠️ <b>Не оновлюються ціни</b>: ${bad.map((k) => (k === "gt" ? "мемкоїни" : "монети")).join(", ")} — джерело не відповідає вже 3 запуски поспіль. Статистика по них тимчасово стоїть.`);
  }
  await env.KV.put("track:diag", JSON.stringify({ ts: now, ...diag, active: active.length, net: { ...NET }, fail }));
  return { follow, mkt: px.mkt, px };
}

// ---- розрахунки ----
const r1 = (g) => chgOf(g, g.p1);
const peak1 = (g) => chgOf(g, g.max1 ?? (g.p1 != null ? Math.max(g.p0, g.p1) : null));
const exc1 = (g) => { const c = r1(g); if (c == null || g.src === "pm" || !g.mk0 || !g.m1) return null; return c - (g.m1 / g.mk0 - 1) * 100; };
const pathAt = (g, T) => (T === 24 && g.p1 != null ? (g.src === "pm" ? (g.p1 - g.p0) * (g.dir || 1) : g.p1 / g.p0) : g.path?.[T]);
// результат правила «фіксувати +L%, інакше вийти через T год» для одного сигналу (у % після витрат)
function ruleRes(g, L, T) {
  const v = pathAt(g, T);
  if (v == null) return null;
  const tp = g.hit?.[L];
  return (tp != null && tp <= T ? L : (v - 1) * 100) - COST(g);
}
function bestRule(list) {
  let best = null;
  for (const L of LEVELS) for (const T of EXIT_T) {
    const rs = list.map((g) => ruleRes(g, L, T)).filter((v) => v != null);
    if (rs.length < 15) continue;
    const m = mean(rs);
    if (!best || m > best.mean) best = { L, T, mean: m, n: rs.length, win: share(rs, (v) => v > 0) };
  }
  return best;
}
function typeStats(sigs, type, filter = () => true) {
  const L = sigs.filter((g) => g.type === type && filter(g));
  const d1 = L.filter((g) => !g.legacy && g.p1 != null), d7 = L.filter((g) => g.p7 != null);
  const pm = L[0]?.src === "pm";
  const st = {
    type, n: L.length, n1: d1.length, n7: d7.length, pm,
    win1: share(d1.map(r1), (v) => v > 0), med1: median(d1.map(r1)), pk1: median(d1.map(peak1)),
    hit50: pm ? share(d1.map(peak1), (v) => v >= 10) : share(d1, (g) => g.hit?.[50] != null && g.hit[50] <= 24),
    rug: pm ? null : share(d1, (g) => g.rug), tPeak: median(d1.map((g) => g.tMax1)),
    exc1: median(d1.map(exc1)), win7: share(d7.map((g) => chgOf(g, g.p7)), (v) => v > 0), med7: median(d7.map((g) => chgOf(g, g.p7))),
    hold: mean(d1.map((g) => r1(g) - COST(g))),
    x2: share(d1, (g) => (g.max1 ?? g.p1) / g.p0 >= 2), x5: share(d1, (g) => (g.max1 ?? g.p1) / g.p0 >= 5), x10: share(d1, (g) => (g.max1 ?? g.p1) / g.p0 >= 10),
  };
  st.rule = pm ? null : bestRule(d1);
  st.best = [...d1].sort((a, b) => peak1(b) - peak1(a))[0];
  st.worst = [...d1].sort((a, b) => r1(a) - r1(b))[0];
  return st;
}
const f1 = (st, v) => (v == null ? "—" : st.pm ? `${v >= 0 ? "+" : ""}${v.toFixed(1)}пп` : pct(v));
function verdict(st, ctrl) {
  if (st.n1 < MIN_N) return { icon: "⏳", word: `мало даних (${st.n1} з ${MIN_N})` };
  if (st.pm) return st.win1 >= 60 ? { icon: "✅", word: "працює" } : st.win1 >= 50 ? { icon: "⚠️", word: "слабко" } : { icon: "❌", word: "не працює" };
  const r = st.rule?.mean ?? st.hold;
  let ctrlSame = null;
  if (ctrl && ctrl.n1 >= 15 && st.rule) ctrlSame = mean(ctrl.list.map((g) => ruleRes(g, st.rule.L, st.rule.T)));
  const beatsCtrl = ctrlSame == null || r - ctrlSame >= 5;
  if (r >= 5 && beatsCtrl) return { icon: "✅", word: "працює", ctrlSame };
  if (r > 0 || (st.exc1 ?? -1) > 0) return { icon: "⚠️", word: "працює лише за умов", ctrlSame };
  return { icon: "❌", word: "не працює", ctrlSame };
}
function explain(st, v) {
  if (st.n1 < MIN_N) return `Сигналів з результатом через добу: ${st.n1}. Висновок буде, коли їх набереться ${MIN_N}.`;
  const t = [];
  if (st.pm) {
    t.push(`У ${Math.round(st.win1)}% випадків ймовірність і далі рухалась у бік сигналу (медіана ${f1(st, st.med1)} за добу).`);
    t.push(st.win1 >= 60 ? "Різкі зміни на Polymarket мають інерцію: рух часто продовжується." : "Інерції немає: після різкої зміни ймовірність часто повертається.");
    return t.join(" ");
  }
  t.push(`Через добу в плюсі ${Math.round(st.win1)}%, типовий результат ${pct(st.med1)}${st.exc1 != null ? ` (з поправкою на ринок ${pct(st.exc1)})` : ""}.`);
  t.push(`Але в першу добу +50% і більше було в ${Math.round(st.hit50)}% сигналів${st.tPeak != null ? `, пік у середньому через ${st.tPeak} год` : ""}.`);
  if (st.x2 != null) t.push(`Ікси за першу добу: ×2+ у ${Math.round(st.x2)}%, ×5+ у ${Math.round(st.x5)}%, ×10+ у ${Math.round(st.x10)}%.`);
  if (st.rug != null && st.rug >= 20) t.push(`«Руг» (−90% або зникла ліквідність): ${Math.round(st.rug)}%.`);
  if (v.ctrlSame != null && st.rule) t.push(`Випадкові монети з тим самим правилом: ${pct(v.ctrlSame)} на угоду — ${st.rule.mean - v.ctrlSame >= 5 ? "сигнал помітно кращий" : "різниці майже немає"}.`);
  if (st.rule) t.push(`💡 Найкраще історично: фіксувати +${st.rule.L}%, інакше виходити через ${st.rule.T} год → ${pct(st.rule.mean)} на угоду в середньому (з витратами), у плюсі ${Math.round(st.rule.win)}% угод.`);
  if (st.hold != null) t.push(`Для порівняння «купити і тримати добу»: ${pct(st.hold)} на угоду.`);
  return t.join(" ");
}

// Рядок «як такі сигнали відпрацьовували раніше» — у нових сповіщеннях, коли є 10+ результатів
function histLine(sigs, type) {
  const st = typeStats(sigs, type);
  if (st.n1 < 10) return "";
  if (st.pm) return `\n📊 Раніше (${st.n1}): у ${Math.round(st.win1)}% випадків рух продовжився, медіана ${f1(st, st.med1)}`;
  return `\n📊 Раніше (${st.n1}): пік +50% за добу у ${Math.round(st.hit50)}%, через добу в плюсі ${Math.round(st.win1)}%` +
    (st.rule ? ` · найкраще: фіксувати +${st.rule.L}% або вихід через ${st.rule.T} год` : "");
}

// ---- що впливає на результат ----
const BUCKETS = [
  ["Штучні покупки", (g) => (g.fake ? "з позначкою ⚠️" : "без позначки")],
  ["Буст на DexScreener", (g) => (g.boosted ? "є буст" : "без бусту")],
  ["Ліквідність", (g) => (g.liq == null ? null : g.liq < 50000 ? "до $50K" : g.liq < 150000 ? "$50–150K" : "понад $150K")],
  ["Вік монети", (g) => (g.ageH == null ? null : g.ageH < 2 ? "до 2 год" : g.ageH < 6 ? "2–6 год" : "понад 6 год")],
  ["Інтерес 🔮", (g) => (g.sI == null ? null : g.sI >= 3 ? "3–4" : g.sI >= 1 ? "1–2" : "0")],
  ["Гроші 🔮", (g) => (g.sM == null ? null : g.sM >= 3 ? "3–4" : g.sM >= 1 ? "1–2" : "0")],
  ["Ціна до сигналу 🔮", (g) => (g.sP == null ? null : g.sP === 2 ? "стояла" : g.sP === 1 ? "трохи рухалась" : "вже рухалась")],
  ["Час сигналу (Нью-Йорк)", (g) => { if (g.hr == null) return null; const h = (g.hr + 19) % 24; return h < 6 ? "ніч 0–6" : h < 12 ? "ранок 6–12" : h < 18 ? "день 12–18" : "вечір 18–24"; }],
];
function factors(sigs, type) {
  const d1 = sigs.filter((g) => g.type === type && !g.legacy && g.p1 != null);
  const res = [];
  for (const [name, fn] of BUCKETS) {
    const groups = {};
    for (const g of d1) { const k = fn(g); if (k) (groups[k] ||= []).push(g); }
    const rows = Object.entries(groups).filter(([, a]) => a.length >= 10).map(([k, a]) => ({
      k, n: a.length, hit50: share(a, (g) => g.hit?.[50] != null && g.hit[50] <= 24), rug: share(a, (g) => g.rug), med: median(a.map(r1)),
    }));
    if (rows.length < 2) continue;
    const hi = Math.max(...rows.map((r) => r.hit50)), lo = Math.min(...rows.map((r) => r.hit50));
    if (hi - lo >= 15) res.push({ name, rows, spread: hi - lo });
  }
  return res;
}

// ---- рекомендації з кнопкою «Застосувати» ----
function makeRecs(sigs, s) {
  const recs = [];
  const done = new Set(s.recsDone || []);
  const f = factors(sigs, "early");
  const liq = f.find((x) => x.name === "Ліквідність");
  if (liq && (s.cfg.earlyLiq || EARLY_LIQ) < 50000) {
    const low = liq.rows.find((r) => r.k === "до $50K"), hi = liq.rows.filter((r) => r.k !== "до $50K");
    const hiHit = mean(hi.map((r) => r.hit50));
    if (low && hiHit != null && hiHit - low.hit50 >= 15)
      recs.push({ id: "earlyLiq50", text: `Ранні мемкоїни з ліквідністю до $50K дають +50% лише в ${Math.round(low.hit50)}% (з ${low.n}), а більші — у ${Math.round(hiHit)}%. Підняти мінімальну ліквідність ранніх сигналів до $50K?` });
  }
  const fk = f.find((x) => x.name === "Штучні покупки");
  if (fk && !s.hideFake) {
    const a = fk.rows.find((r) => r.k === "з позначкою ⚠️"), b = fk.rows.find((r) => r.k === "без позначки");
    if (a && b && (b.hit50 - a.hit50 >= 15 || a.rug - b.rug >= 15))
      recs.push({ id: "hideFake", text: `Монети зі «штучними покупками»: +50% у ${Math.round(a.hit50)}% і «руг» у ${Math.round(a.rug)}% (без позначки: ${Math.round(b.hit50)}% і ${Math.round(b.rug)}%). Не надсилати такі монети?` });
  }
  const ctrl = ctrlStats(sigs);
  for (const [type, key] of [["early", "earlyAlerts"], ["interest", "interestAlerts"], ["acc", "accAlerts"], ["oi", "oiAlerts"]]) {
    const st = typeStats(sigs, type);
    if (!(key in ALERTS)) continue;
    if (st.n1 >= 30 && s[key] && verdict(st, ctrl).icon === "❌") recs.push({ id: "off:" + key, text: `«${SIG_TYPES[type]}» за ${st.n1} сигналами не працює (${explain(st, verdict(st, ctrl)).split(". ")[0]}). Вимкнути ці сповіщення?` });
  }
  return recs.filter((r) => !done.has(r.id));
}
function ctrlStats(sigs) {
  const st = typeStats(sigs, "ctrl");
  st.list = sigs.filter((g) => g.type === "ctrl" && !g.legacy && g.p1 != null);
  return st;
}

// ---- таблиці (моноширинні) ----
const pad = (s, n, right) => { s = String(s); return right ? s.padStart(n) : s.padEnd(n); };
function summaryTable(sigs) {
  const head = pad("Тип", 9) + pad("N", 4, 1) + pad("+1д", 6, 1) + pad("Мед", 7, 1) + pad("Пік", 7, 1);
  const lines = [head, "─".repeat(head.length)];
  for (const t of Object.keys(SIG_TYPES)) {
    const st = typeStats(sigs, t);
    if (!st.n) continue;
    lines.push(pad(SHORT[t], 9) + pad(st.n1, 4, 1) + pad(st.win1 == null ? "—" : Math.round(st.win1) + "%", 6, 1) + pad(f1(st, st.med1), 7, 1) + pad(f1(st, st.pk1), 7, 1));
  }
  return "<pre>" + esc(lines.join("\n")) + "</pre>\nN — сигнали з результатом через добу · +1д — частка в плюсі · Мед — типовий результат · Пік — типовий максимум за добу";
}
function factorTable(f) {
  const lines = [pad("", 14) + pad("N", 4, 1) + pad("+50%", 6, 1) + pad("Руг", 5, 1) + pad("Мед", 7, 1)];
  for (const r of f.rows) lines.push(pad(r.k.slice(0, 14), 14) + pad(r.n, 4, 1) + pad(Math.round(r.hit50) + "%", 6, 1) + pad(Math.round(r.rug) + "%", 5, 1) + pad(pct(r.med), 7, 1));
  return `<b>${f.name}</b>\n<pre>${esc(lines.join("\n"))}</pre>`;
}

// ---- екрани ----
async function statsView(env, s) {
  const sigs = await kvJSON(env, "sig:list", []);
  const diag = await kvJSON(env, "track:diag", null);
  const real = sigs.filter((g) => g.type !== "ctrl");
  if (!real.length) return { text: "📈 <b>Статистика сигналів</b>\n\nЩе немає записаних сигналів." };
  const days = Math.max(1, Math.round((Date.now() - Math.min(...real.map((g) => g.ts))) / 864e5));
  const ctrl = ctrlStats(sigs);
  const P = [gradeText(sigs), `🔬 <b>Аналіз усіх записів</b> (разом із тихими) · ${real.length} за ${days} дн.`, summaryTable(sigs)];
  for (const t of Object.keys(SIG_TYPES)) {
    if (t === "ctrl" || t === "ctl" || t === "cn_s") continue;
    const st = typeStats(sigs, t);
    if (!st.n) continue;
    const v = verdict(st, t === "early" || t === "meme" ? ctrl : null);
    P.push(`${v.icon} <b>${SIG_TYPES[t]}</b> — ${v.word}\n${explain(st, v)}`);
  }
  if (diag) P.push((diag.net ? "" : "") + `🔧 Ціни оновлено ${ago(diag.ts)} · мемкоїни ${diag.gt ? `${diag.gt[0]}/${diag.gt[1]} ${diag.gt[0] >= diag.gt[1] * 0.8 ? "✅" : "⚠️"}` : "—"} · монети ${diag.cg ? `${diag.cg[0]}/${diag.cg[1]} ${diag.cg[0] >= diag.cg[1] * 0.8 ? "✅" : "⚠️"}` : "—"}`);
  P.push("⚠️ Розрахунки на минулих даних, ціна перевіряється раз на 30 хв – 2 год, витрати враховані приблизно. Це не порада купувати.");
  const recs = s ? makeRecs(sigs, s) : [];
  const kb = [];
  if (recs.length) {
    P.push("🛠 <b>Рекомендації</b>\n" + recs.map((r, i) => `${i + 1}. ${esc(r.text)}`).join("\n"));
    recs.slice(0, 3).forEach((r, i) => kb.push([{ text: `✅ Застосувати ${i + 1}`, callback_data: "ra:" + r.id }, { text: `✖️ Ні ${i + 1}`, callback_data: "rn:" + r.id }]));
  }
  return { text: P.join("\n\n").slice(0, 4090), kb };
}
function factorsView(sigs) {
  const P = ["🔬 <b>Що впливає на результат</b>\nПоказую лише різниці від 15 пунктів, де в кожній групі 10+ сигналів. «+50%» — частка сигналів, де в першу добу був момент +50%."];
  for (const t of ["early", "meme"]) {
    const f = factors(sigs, t);
    if (f.length) P.push(`${SIG_TYPES[t]}\n` + f.map(factorTable).join("\n"));
  }
  if (P.length === 1) P.push("Поки замало даних для порівняння груп. Потрібно хоча б по 10 сигналів у кожній групі з результатом через добу.");
  return P.join("\n\n").slice(0, 4090);
}
async function recentView(env) {
  const sigs = (await kvJSON(env, "sig:list", [])).filter((g) => g.sent).slice(-15).reverse();
  if (!sigs.length) return "🧾 <b>Останні сигнали</b>\n\nТут лише надіслані тобі сигнали, облік іде від v3.3. Поки жодного.";
  const m = (g, p) => (g.src === "pm" ? fmtChg(g, chgOf(g, p)).replace(" п.п.", "пп") : fx(p / g.p0));
  const lines = sigs.map((g) => pad(SHORT[g.type] || g.type, 8) + pad(String(g.sym).slice(0, 8), 9) + pad(m(g, g.last), 7, 1) + pad(m(g, g.max), 7, 1) + pad(m(g, g.min), 7, 1));
  return "🧾 <b>Останні сигнали</b> · що з ними зараз (×1 = ціна сигналу)\n<pre>" + esc(pad("Тип", 8) + pad("Монета", 9) + pad("Зараз", 7, 1) + pad("Пік", 7, 1) + pad("Мін", 7, 1) + "\n" + lines.join("\n")) + "</pre>\n" +
    sigs.slice(0, 8).map((g) => `• ${g.url ? `<a href="${esc(g.url)}">${esc(String(g.sym).slice(0, 30))}</a>` : esc(String(g.sym).slice(0, 30))} — ${ago(g.ts)} · ${g.src === "pm" ? "" : fp(g.p0) + " → " + fp(g.last) + " "}${g.fake ? "⚠️" : ""}${g.rug ? "💀" : ""}`).join("\n");
}

// ---- графіки (QuickChart, картинка) ----
async function chartUrl(cfg) {
  try {
    const r = await fetch("https://quickchart.io/chart/create", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: "4", chart: cfg, width: 800, height: 450, backgroundColor: "white", format: "png" }) });
    return (await r.json()).url || null;
  } catch { return null; }
}
async function sendCharts(env, chat) {
  const sigs = await kvJSON(env, "sig:list", []);
  const types = Object.keys(SIG_TYPES).filter((t) => t !== "poly" && typeStats(sigs, t).n1 > 0);
  if (!types.length) return send(env, "📉 Для графіків ще замало даних: потрібні сигнали з результатом через добу.", [[{ text: "⬅️ Меню", callback_data: "m" }]]);
  const sts = types.map((t) => typeStats(sigs, t));
  const u1 = await chartUrl({ type: "bar", data: { labels: types.map((t) => SHORT[t]), datasets: [
    { label: "% у плюсі через добу", data: sts.map((s) => Math.round(s.win1 || 0)), backgroundColor: "#4e79a7" },
    { label: "% з піком +50% за добу", data: sts.map((s) => Math.round(s.hit50 || 0)), backgroundColor: "#f28e2b" },
    { label: "% «ругів»", data: sts.map((s) => Math.round(s.rug || 0)), backgroundColor: "#e15759" } ] },
    options: { plugins: { title: { display: true, text: "Як відпрацьовують сигнали (контроль — випадкові мемкоїни)" } } } });
  const pts = CPS.filter((h) => h <= 72);
  const ds = ["early", "meme", "interest", "ctrl"].filter((t) => types.includes(t)).map((t, i) => ({
    label: SHORT[t], fill: false, borderColor: ["#59a14f", "#4e79a7", "#b07aa1", "#9c9c9c"][i],
    data: pts.map((h) => { const v = median(sigs.filter((g) => g.type === t && g.path?.[h] != null).map((g) => (g.path[h] - 1) * 100)); return v == null ? null : Math.round(v); }),
  }));
  const u2 = await chartUrl({ type: "line", data: { labels: pts.map((h) => h + " год"), datasets: ds },
    options: { plugins: { title: { display: true, text: "Типова зміна ціни після сигналу, %" } }, spanGaps: true } });
  for (const [u, cap] of [[u1, "📊 Результати за типами сигналів"], [u2, "📈 Шлях ціни після сигналу: коли пік і коли спад"]])
    if (u) await tg(env, "sendPhoto", { chat_id: chat, photo: u, caption: cap });
  return send(env, "Повна таблиця з усіма сигналами — кнопка нижче.", await reportKb(env));
}

// ---- повний звіт (сторінка) ----
async function reportKey(env) { return (await secretOf(env.TG_TOKEN + ":report")).slice(0, 24); }
async function reportKb(env) {
  const k = await reportKey(env);
  return [[{ text: "📊 Відкрити повний звіт", web_app: { url: `https://trend-radar-bot.slavyan643.workers.dev/report?k=${k}` } }], [{ text: "⬅️ Меню", callback_data: "m" }]];
}
async function reportPage(env) {
  const sigs = await kvJSON(env, "sig:list", []);
  const ctrl = ctrlStats(sigs);
  const types = Object.keys(SIG_TYPES).map((t) => { const st = typeStats(sigs, t); const v = t === "ctrl" ? { icon: "", word: "контроль" } : verdict(st, t === "early" || t === "meme" ? ctrl : null); return { t, name: SIG_TYPES[t], st, v, ex: t === "ctrl" ? "Випадкові мемкоїни того ж віку без сигналу — для порівняння." : explain(st, v) }; }).filter((x) => x.st.n);
  const rows = sigs.map((g) => ({ type: SHORT[g.type], sym: g.sym, ts: g.ts, now: chgOf(g, g.last), d1: g.legacy ? null : r1(g), pk: chgOf(g, g.max), mn: chgOf(g, g.min), d7: chgOf(g, g.p7), liq: g.liq || null, fake: !!g.fake, rug: !!g.rug, pm: g.src === "pm", url: g.url || "" }));
  const data = JSON.stringify({ types: types.map((x) => ({ name: x.name, icon: x.v.icon, word: x.v.word, ex: x.ex, n: x.st.n, n1: x.st.n1, win1: x.st.win1, med1: x.st.med1, pk1: x.st.pk1, hit50: x.st.hit50, rug: x.st.rug, rule: x.st.rule, pm: x.st.pm })), rows }).replace(/</g, "\\u003c");
  return `<!DOCTYPE html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${VERSION} — звіт</title>
<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js"></script>
<style>body{font:14px system-ui,sans-serif;margin:0;padding:12px;background:#0f1115;color:#e8e8e8}h1{font-size:18px}h2{font-size:15px;margin:18px 0 6px}
table{border-collapse:collapse;width:100%;font-size:12px}th,td{padding:5px 6px;border-bottom:1px solid #2a2e36;text-align:right;white-space:nowrap}th{cursor:pointer;background:#1a1d24;position:sticky;top:0}
td:first-child,th:first-child,td:nth-child(2),th:nth-child(2){text-align:left}.wrap{overflow-x:auto}.card{background:#171a21;border-radius:10px;padding:10px;margin:8px 0}
.pos{color:#5fd38d}.neg{color:#ff7a7a}select{background:#1a1d24;color:#eee;border:1px solid #333;padding:4px;border-radius:6px}a{color:#7ab8ff}small{color:#999}</style></head><body>
<h1>📈 Радар хайпу — статистика сигналів</h1><small>${VERSION} · оновлено ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · не порада купувати</small>
<h2>Висновки</h2><div id="v"></div>
<h2>Зведена таблиця</h2><div class="wrap"><table id="sum"></table></div>
<h2>Графік</h2><canvas id="ch" height="220"></canvas>
<h2>Усі сигнали</h2><select id="f"><option value="">усі типи</option></select>
<div class="wrap"><table id="t"></table></div>
<script>const D=${data};
const p=v=>v==null?'—':(v>=0?'+':'')+Math.round(v)+'%';const c=v=>v==null?'':v>0?'pos':'neg';
document.getElementById('v').innerHTML=D.types.map(x=>'<div class="card"><b>'+x.icon+' '+x.name+'</b> — '+x.word+'<br><small>'+x.ex+'</small></div>').join('');
document.getElementById('sum').innerHTML='<tr><th>Тип</th><th>Сигн.</th><th>З рез.</th><th>+1д</th><th>Медіана</th><th>Пік 1д</th><th>+50%</th><th>Руг</th><th>Правило</th></tr>'+D.types.map(x=>'<tr><td>'+x.icon+' '+x.name+'</td><td>'+x.n+'</td><td>'+x.n1+'</td><td>'+(x.win1==null?'—':Math.round(x.win1)+'%')+'</td><td class="'+c(x.med1)+'">'+(x.pm&&x.med1!=null?x.med1.toFixed(1)+'пп':p(x.med1))+'</td><td>'+(x.pm&&x.pk1!=null?x.pk1.toFixed(1)+'пп':p(x.pk1))+'</td><td>'+(x.hit50==null?'—':Math.round(x.hit50)+'%')+'</td><td>'+(x.rug==null?'—':Math.round(x.rug)+'%')+'</td><td>'+(x.rule?'+'+x.rule.L+'% / '+x.rule.T+'г → '+p(x.rule.mean):'—')+'</td></tr>').join('');
new Chart(document.getElementById('ch'),{type:'bar',data:{labels:D.types.filter(x=>!x.pm).map(x=>x.name.split(' ').slice(1).join(' ')),datasets:[{label:'% у плюсі через добу',data:D.types.filter(x=>!x.pm).map(x=>Math.round(x.win1||0)),backgroundColor:'#4e79a7'},{label:'% з піком +50%',data:D.types.filter(x=>!x.pm).map(x=>Math.round(x.hit50||0)),backgroundColor:'#f28e2b'},{label:'% ругів',data:D.types.filter(x=>!x.pm).map(x=>Math.round(x.rug||0)),backgroundColor:'#e15759'}]},options:{plugins:{legend:{labels:{color:'#ddd'}}},scales:{x:{ticks:{color:'#bbb'}},y:{ticks:{color:'#bbb'}}}}});
const sel=document.getElementById('f');[...new Set(D.rows.map(r=>r.type))].forEach(t=>sel.innerHTML+='<option>'+t+'</option>');
let key='ts',dir=-1;const cols=[['type','Тип'],['sym','Монета'],['ts','Коли'],['now','Зараз'],['d1','Через 1д'],['pk','Пік'],['mn','Мінімум'],['d7','Через 7д'],['liq','Ліквідн.']];
function draw(){const f=sel.value;const R=D.rows.filter(r=>!f||r.type===f).sort((a,b)=>((a[key]??-1e9)>(b[key]??-1e9)?1:-1)*dir);
const fm=(r,k)=>k==='ts'?new Date(r.ts).toISOString().slice(5,16).replace('T',' '):k==='sym'?'<a href="'+r.url+'" target="_blank">'+String(r.sym).slice(0,24)+'</a>'+(r.fake?' ⚠️':'')+(r.rug?' 💀':''):k==='liq'?(r.liq?'$'+Math.round(r.liq/1000)+'K':'—'):k==='type'?r.type:(r.pm&&r[k]!=null?r[k].toFixed(1)+'пп':p(r[k]));
document.getElementById('t').innerHTML='<tr>'+cols.map(([k,n])=>'<th data-k="'+k+'">'+n+(key===k?(dir>0?' ▲':' ▼'):'')+'</th>').join('')+'</tr>'+R.map(r=>'<tr>'+cols.map(([k])=>'<td class="'+(['now','d1','pk','mn','d7'].includes(k)?c(r[k]):'')+'">'+fm(r,k)+'</td>').join('')+'</tr>').join('');
document.querySelectorAll('#t th').forEach(th=>th.onclick=()=>{const k=th.dataset.k;dir=key===k?-dir:-1;key=k;draw();});}
sel.onchange=draw;draw();</script></body></html>`;
}

// ---------- Віртуальний портфель (v1.9) ----------
// Для кожного типу сигналів окремий віртуальний рахунок $1000. Бот «купує» на кожен новий сигнал
// (ціна сигналу + проковзування), продає за правилом: тейк-профіт, стоп-лос або вихід за часом.
// Комісії й проковзування враховані з обох боків. Угоди після «закріплення правил» рахуються окремо —
// це чесна перевірка на нових даних.
const PF_TYPES = ["wl", "pumpq", "scan", "whale", "rocket", "smart", "viral", "early", "evm", "pre8", "stk8", "stk5"];
const PF_START = 1000, PF_MAX_OPEN = 10;
const PF_DEFAULT = {
  viral: { tp: 50, sl: 30, t: 6 }, combo: { tp: 10, sl: 7, t: 48 },
  wl: { tp: 20, sl: 10, t: 72 }, btcw: { tp: 5, sl: 3, t: 48 },
  scan: { tp: 30, sl: 15, t: 72 }, pump: { tp: 20, sl: 10, t: 12 }, pumpq: { tp: 30, sl: 15, t: 24 }, evm: { tp: 50, sl: 30, t: 24 },
  rocket: { tp: 100, sl: 30, t: 24 }, smart: { tp: 100, sl: 30, t: 24 }, smart2: { tp: 100, sl: 30, t: 24 }, whale: { tp: 5, sl: 3, t: 24 },
  pre8: { tp: 10, sl: 6, t: 24 }, pre5: { tp: 10, sl: 6, t: 24 }, stk8: { tp: 6, sl: 4, t: 24 }, stk5: { tp: 6, sl: 4, t: 24 },
  early: { tp: 50, sl: 30, t: 4 }, meme: { tp: 50, sl: 30, t: 4 }, interest: { tp: 10, sl: 7, t: 48 },
  acc: { tp: 10, sl: 7, t: 48 }, oi: { tp: 8, sl: 5, t: 24 }, list: { tp: 20, sl: 10, t: 24 },
};
const PF_SIZE = (t) => (["early", "meme", "viral", "rocket", "smart", "smart2", "evm", "pumpq", "scan"].includes(t) ? 0.05 : 0.1); // частка рахунку на угоду
const PF_SLIP = (src) => (src === "gt" || src === "be" ? 3 : src === "stk" ? 0.1 : 0.3); // % з кожного боку (комісія + проковзування)
const sigId = (g) => `${g.type}:${g.ref}:${g.ts}`;
const pfRule = (s, t) => (s.cfg?.rules || {})[t] || PF_DEFAULT[t];
const ruleTxt = (r) => `${r.tp ? "+" + r.tp + "%" : "—"} / ${r.sl ? "−" + r.sl + "%" : "без стопу"} / ${r.t} год`;
const pfEq = (P) => P.cash + P.open.reduce((a, o) => a + o.size * ((o.mark || o.entry) / o.entry), 0);
function pfNew(now) { return { start: now, types: Object.fromEntries(PF_TYPES.map((t) => [t, { cash: PF_START, open: [], closed: [], hist: [[now, PF_START]], peak: PF_START, maxDD: 0 }])) }; }

async function paperStep(env, s, sigs, px, now) {
  const pf = await kvJSON(env, "pf", null) || pfNew(now);
  const snap0 = JSON.stringify(pf);
  for (const t of PF_TYPES) pf.types[t] ||= pfNew(now).types[t];
  const byId = new Map(sigs.map((g) => [sigId(g), g]));
  // 1) виходи з відкритих позицій
  for (const t of PF_TYPES) {
    const P = pf.types[t], keep = [];
    for (const o of P.open) {
      const g = byId.get(o.id);
      const v = g ? px?.[g.src + ":" + g.ref] : null;
      const p = v?.p > 0 ? v.p : null;
      if (p) o.mark = p;
      const r = o.rule, ageH = (now - o.ts) / 36e5;
      let exit = null, reason = null;
      if (p != null) {
        if (r.tp && p >= o.entry * (1 + r.tp / 100)) { exit = o.entry * (1 + r.tp / 100); reason = "тейк"; }
        else if (r.sl && p <= o.entry * (1 - r.sl / 100)) { exit = p; reason = "стоп"; }
        else if (g?.rug) { exit = p; reason = "руг"; }
        else if (ageH >= r.t) { exit = p; reason = "час"; }
      } else if (!g || ageH >= r.t + 24) { exit = o.mark || o.entry; reason = "немає ціни"; }
      if (exit == null) { keep.push(o); continue; }
      const net = exit * (1 - PF_SLIP(o.src) / 100);
      const pnl = o.size * (net / o.entry - 1);
      P.cash += o.size + pnl;
      P.closed.push({ id: o.id, sym: o.sym, size: Math.round(o.size * 100) / 100, pnl: Math.round(pnl * 100) / 100, pct: +((net / o.entry - 1) * 100).toFixed(1), reason, ts: o.ts, exitTs: now, locked: !!o.locked });
    }
    P.open = keep;
    if (P.closed.length > 400) P.closed = P.closed.slice(-400);
  }
  // 2) входи на нові сигнали (не старші 2 год — тобто ті, що прийшли після запуску портфеля)
  for (const g of sigs) {
    if (!PF_TYPES.includes(g.type) || g.pf || !(g.p0 > 0) || now - g.ts > 2 * 36e5 || g.ts < pf.start) continue;
    const P = pf.types[g.type];
    if (P.open.length >= PF_MAX_OPEN) { g.pf = "skip"; continue; }
    const size = Math.min(P.cash, pfEq(P) * PF_SIZE(g.type));
    if (size < 1) { g.pf = "skip"; continue; }
    P.cash -= size;
    P.open.push({ id: sigId(g), sym: g.sym, src: g.src, entry: g.p0 * (1 + PF_SLIP(g.src) / 100), size, ts: g.ts, mark: g.p0, rule: pfRule(s, g.type), locked: !!(s.cfg?.rulesTs && g.ts >= s.cfg.rulesTs) });
    g.pf = "open";
  }
  // 3) крива балансу (точка раз на 2 год) і максимальна просадка
  for (const t of PF_TYPES) {
    const P = pf.types[t], eq = pfEq(P);
    P.peak = Math.max(P.peak || PF_START, eq);
    P.maxDD = Math.min(P.maxDD || 0, (eq / P.peak - 1) * 100);
    const last = P.hist[P.hist.length - 1];
    if (!last || now - last[0] >= 2 * 36e5) P.hist.push([now, Math.round(eq * 100) / 100]);
    if (P.hist.length > 360) P.hist = P.hist.slice(-360);
  }
  const snap1 = JSON.stringify(pf);
  if (snap1 !== snap0) await env.KV.put("pf", snap1);
  return pf;
}

function pfTable(pf, s) {
  const head = pad("Тип", 9) + pad("Баланс", 7, 1) + pad("Зміна", 7, 1) + pad("Угод", 5, 1) + pad("Плюс", 5, 1) + pad("Просад", 7, 1);
  const L = [head, "─".repeat(head.length)];
  let tot = 0;
  for (const t of PF_TYPES) {
    const P = pf.types[t], eq = pfEq(P); tot += eq;
    const win = P.closed.length ? Math.round((P.closed.filter((c) => c.pnl > 0).length / P.closed.length) * 100) + "%" : "—";
    L.push(pad(SHORT[t], 9) + pad("$" + Math.round(eq), 7, 1) + pad(pct((eq / PF_START - 1) * 100), 7, 1) + pad(P.closed.length, 5, 1) + pad(win, 5, 1) + pad(P.maxDD < -0.5 ? pct(P.maxDD) : "0%", 7, 1));
  }
  L.push("─".repeat(head.length));
  L.push(pad("Разом", 9) + pad("$" + Math.round(tot), 7, 1) + pad(pct((tot / (PF_START * PF_TYPES.length) - 1) * 100), 7, 1));
  return "<pre>" + esc(L.join("\n")) + "</pre>";
}
async function pfView(env, s) {
  const pf = await kvJSON(env, "pf", null);
  if (!pf) return "💼 <b>Віртуальний портфель</b>\n\nПортфель стартує з наступним запуском бота (до 30 хв): по $1000 на кожен тип сигналів. Угоди відкриваються лише на нові сигнали.";
  const days = Math.max(0, (Date.now() - pf.start) / 864e5);
  const P = [`💼 <b>Віртуальний портфель</b> · ${days < 1 ? Math.round(days * 24) + " год" : days.toFixed(1) + " дн."} · по $1000 на тип`, pfTable(pf, s),
    "Зміна — від $1000 з урахуванням відкритих позицій · Плюс — частка прибуткових закритих угод · Просад — найбільше падіння від піку"];
  P.push("📐 <b>Правила</b> (тейк / стоп / вихід за часом)\n" + PF_TYPES.map((t) => `• ${SHORT[t]}: ${ruleTxt(pfRule(s, t))}${s.cfg?.rules?.[t] ? " 📌" : ""} · відкрито ${pf.types[t].open.length}`).join("\n"));
  if (s.cfg?.rulesTs) {
    const L = PF_TYPES.flatMap((t) => pf.types[t].closed.filter((c) => c.locked).map((c) => ({ ...c, t })));
    const sum = L.reduce((a, c) => a + c.pnl, 0);
    P.push(`📌 <b>Після закріплення правил</b> (${ago(s.cfg.rulesTs)}): ${L.length} угод · результат ${sum >= 0 ? "+" : ""}$${sum.toFixed(0)} · у плюсі ${L.length ? Math.round((L.filter((c) => c.pnl > 0).length / L.length) * 100) : 0}%\nСаме ці цифри показують, чи працює правило на нових даних.`);
  }
  const last = PF_TYPES.flatMap((t) => pf.types[t].closed.map((c) => ({ ...c, t }))).sort((a, b) => b.exitTs - a.exitTs).slice(0, 8);
  if (last.length) P.push("🧾 <b>Останні закриті угоди</b>\n<pre>" + esc(last.map((c) => pad(SHORT[c.t], 8) + pad(String(c.sym).slice(0, 8), 9) + pad(pct(c.pct), 6, 1) + pad((c.pnl >= 0 ? "+$" : "−$") + Math.abs(c.pnl).toFixed(0), 6, 1) + " " + c.reason).join("\n")) + "</pre>");
  P.push("⚠️ Віртуальні угоди: вхід за ціною сигналу + проковзування (мемкоїни 3%, решта 0.3% з кожного боку). Реальний результат може бути гіршим. Не порада купувати.");
  return P.join("\n\n").slice(0, 4090);
}
const pfKb = () => [
  [{ text: "📌 Закріпити найкращі правила", callback_data: "pfl" }, { text: "📉 Графік", callback_data: "pfc" }],
  [{ text: "🔄 Почати портфель заново", callback_data: "pfr" }],
  [{ text: "⬅️ Меню", callback_data: "m" }, { text: "🔄 Оновити", callback_data: "s:pf" }],
];
function pfLock(sigs, s) {
  const rules = {}, txt = [];
  for (const t of PF_TYPES) {
    const st = typeStats(sigs, t);
    if (st.rule) { rules[t] = { tp: st.rule.L, sl: null, t: st.rule.T }; txt.push(`• ${SHORT[t]}: ${ruleTxt(rules[t])} (історично ${pct(st.rule.mean)} на угоду, ${st.rule.n} сигналів)`); }
  }
  return { rules, txt };
}
async function pfChart(env, chat) {
  const pf = await kvJSON(env, "pf", null);
  if (!pf) return send(env, "💼 Портфель ще не стартував.", [[{ text: "⬅️ Меню", callback_data: "m" }]]);
  const colors = ["#59a14f", "#4e79a7", "#b07aa1", "#f28e2b", "#e15759", "#76b7b2"];
  const allTs = [...new Set(PF_TYPES.flatMap((t) => pf.types[t].hist.map((h) => h[0])))].sort((a, b) => a - b);
  const labels = allTs.map((ts) => new Date(ts).toISOString().slice(5, 13).replace("T", " ") + "h");
  const ds = PF_TYPES.map((t, i) => {
    const m = new Map(pf.types[t].hist);
    let last = PF_START;
    return { label: SHORT[t], fill: false, borderColor: colors[i], pointRadius: 0, data: allTs.map((ts) => (last = m.get(ts) ?? last)) };
  });
  const u = await chartUrl({ type: "line", data: { labels, datasets: ds }, options: { plugins: { title: { display: true, text: "Віртуальний портфель: баланс кожного типу сигналів, $ (старт $1000)" } } } });
  if (u) await tg(env, "sendPhoto", { chat_id: chat, photo: u, caption: "📉 Крива балансу віртуального портфеля" });
  return send(env, "Таблиця — кнопка «💼 Віртуальний портфель».", [[{ text: "💼 Портфель", callback_data: "s:pf" }, { text: "⬅️ Меню", callback_data: "m" }]]);
}

// ---------- 👀🛒 Інтерес + купівля (v2.1) ----------
// Інтерес: монета в трендах пошуку CoinGecko + згадки у віральних темах. Купівля: на OKX за останні 4 год
// агресивні покупки (за ринковою ціною) переважають продажі. Сила 1–5.
async function comboList(env, viral = []) {
  const L = (await cgTrending(env)).coins;
  const text = viral.map((c) => `${c.q} ${c.kw} ${c.news.map((n) => n.title).join(" ")}`.toLowerCase()).join(" | ");
  const out = [];
  for (const [i, { item: it }] of L.slice(0, 7).entries()) {
    const sym = String(it.symbol).toUpperCase();
    const ch = it.data?.price_change_percentage_24h?.usd;
    let ratio = null;
    const { sell, buy } = await takerVol(env, sym);
    if (sell > 0 && buy > 0) ratio = buy / sell;
    const symRe = new RegExp(`(^|[^a-z0-9])${sym.toLowerCase().replace(/[^a-z0-9]/g, "")}([^a-z0-9]|$)`);
    const mention = !!text && (text.includes(String(it.name).toLowerCase()) || (sym.length >= 3 && symRe.test(text)));
    const score = 1 + (mention ? 1 : 0) + (ratio >= 1.3 ? 1 : 0) + (ratio >= 1.8 ? 1 : 0) + (ch != null && Math.abs(ch) < 10 ? 1 : 0);
    out.push({ id: it.id, name: it.name, sym, rank: i + 1, mcap: it.market_cap_rank, ch, ratio, mention, score, price: +it.data?.price || 0, url: `https://www.coingecko.com/en/coins/${it.id}` });
  }
  return out.sort((a, b) => b.score - a.score || (b.ratio || 0) - (a.ratio || 0));
}
const stars = (n) => "★".repeat(n) + "☆".repeat(5 - n);
const fmtCombo = (x) => `👀🛒 <b>${esc(x.name)}</b> (${esc(x.sym)}) — сила ${stars(x.score)} ${x.score}/5\n` +
  `    у трендах пошуку CoinGecko #${x.rank}${x.mention ? " · згадується у віральних темах" : ""}\n` +
  `    покупки/продажі на OKX за 4 год: ${x.ratio ? fx(x.ratio) + (x.ratio >= 1.3 ? " 🟢 переважають покупки" : x.ratio < 0.8 ? " 🔴 переважають продажі" : "") : "— (немає на OKX)"} · ціна за добу ${pct(x.ch)} · ${fp(x.price)}\n` +
  `    <a href="${x.url}">монета →</a>`;

// ---------- Чистка неправдивих «іксів» (одноразово при переході на v2.1) ----------
async function migrate21(env, sigs, now) {
  if ((await env.KV.get("mig:v21")) === "1") return false;
  for (const g of sigs) {
    if (g.src !== "gt" || !(g.p0 > 0)) continue;
    if (!g.tok) { g.done = true; g.legacyNoTok = true; continue; }
    const bogus = (v) => v != null && v / g.p0 > 50;
    if (bogus(g.max) && !(g.last / g.p0 > 5)) {
      g.max = Math.max(g.p0, g.last || g.p0);
      if (bogus(g.max1)) g.max1 = Math.max(g.p0, g.p1 ?? g.last ?? g.p0);
      for (const L of Object.keys(g.hit || {})) if (g.p0 * (1 + L / 100) > g.max) delete g.hit[L];
      g.m2 = g.max / g.p0 >= 2; g.m5 = g.max / g.p0 >= 5; g.m10 = false;
      g.cleaned = true;
    }
  }
  await env.KV.put("pf", JSON.stringify(pfNew(now))); // портфель стартує заново — у старому були угоди зі сміттєвими цінами
  await env.KV.put("mig:v21", "1");
  return true;
}

// =====================================================================
// 🔮 v2.2 — «Інтерес росте, гроші заходять, ціна ще стоїть»
// Оцінка 1–10 = інтерес (0–4) + гроші (0–4) + ціна ще не виросла (0–2).
// Крипта — усі монети з ф'ючерсами на OKX (~250) + тренди CoinGecko; акції США — ~100 популярних
// + ті, що з'являються в новинах і в топі за обсягом торгів.
// =====================================================================
const PRE_STRONG = 8, PRE_MED = 5, PRE_WEAK = 3;
const STOCKS = [
  ["AAPL", "Apple"], ["MSFT", "Microsoft"], ["NVDA", "Nvidia"], ["AMZN", "Amazon"], ["GOOGL", "Alphabet|Google"], ["META", "Meta Platforms|Facebook"],
  ["TSLA", "Tesla"], ["AVGO", "Broadcom"], ["BRK.B", "Berkshire"], ["JPM", "JPMorgan"], ["V", "Visa Inc"], ["MA", "Mastercard"], ["UNH", "UnitedHealth"],
  ["XOM", "Exxon"], ["LLY", "Eli Lilly"], ["NVO", "Novo Nordisk"], ["WMT", "Walmart"], ["COST", "Costco"], ["HD", "Home Depot"], ["PG", "Procter"],
  ["JNJ", "Johnson & Johnson"], ["ORCL", "Oracle"], ["NFLX", "Netflix"], ["AMD", "AMD"], ["INTC", "Intel"], ["MU", "Micron"], ["QCOM", "Qualcomm"],
  ["CRM", "Salesforce"], ["ADBE", "Adobe"], ["PLTR", "Palantir"], ["SMCI", "Super Micro"], ["ARM", "Arm Holdings"], ["TSM", "TSMC|Taiwan Semiconductor"],
  ["ASML", "ASML"], ["SNOW", "Snowflake"], ["NOW", "ServiceNow"], ["SHOP", "Shopify"], ["UBER", "Uber"], ["LYFT", "Lyft"], ["ABNB", "Airbnb"],
  ["DIS", "Disney"], ["NKE", "Nike"], ["SBUX", "Starbucks"], ["MCD", "McDonald's|McDonalds"], ["KO", "Coca-Cola"], ["PEP", "PepsiCo"], ["BA", "Boeing"],
  ["GE", "General Electric|GE Aerospace"], ["F", "Ford"], ["GM", "General Motors"], ["RIVN", "Rivian"], ["LCID", "Lucid"], ["NIO", "Nio"], ["BABA", "Alibaba"],
  ["PDD", "Temu|PDD Holdings"], ["JD", "JD.com"], ["COIN", "Coinbase"], ["HOOD", "Robinhood"], ["MSTR", "MicroStrategy|Strategy Inc"], ["MARA", "Marathon Digital|MARA Holdings"],
  ["RIOT", "Riot Platforms"], ["SQ", "Block Inc"], ["PYPL", "PayPal"], ["SOFI", "SoFi"], ["AFRM", "Affirm"], ["GME", "GameStop"], ["AMC", "AMC Entertainment"],
  ["RDDT", "Reddit"], ["SNAP", "Snapchat|Snap Inc"], ["PINS", "Pinterest"], ["SPOT", "Spotify"], ["RBLX", "Roblox"], ["U", "Unity Software"], ["DKNG", "DraftKings"],
  ["CRWD", "CrowdStrike"], ["PANW", "Palo Alto Networks"], ["NET", "Cloudflare"], ["DDOG", "Datadog"], ["MDB", "MongoDB"], ["ZS", "Zscaler"], ["IONQ", "IonQ"],
  ["RGTI", "Rigetti"], ["QBTS", "D-Wave"], ["SOUN", "SoundHound"], ["BBAI", "BigBear"], ["AI", "C3.ai"], ["PATH", "UiPath"], ["TTD", "Trade Desk"],
  ["OKLO", "Oklo"], ["SMR", "NuScale"], ["CCJ", "Cameco"], ["VST", "Vistra"], ["CEG", "Constellation Energy"], ["RKLB", "Rocket Lab"], ["ASTS", "AST SpaceMobile"],
  ["LUNR", "Intuitive Machines"], ["ACHR", "Archer Aviation"], ["JOBY", "Joby"], ["HIMS", "Hims & Hers"], ["CVNA", "Carvana"], ["APP", "AppLovin"],
  ["CELH", "Celsius Holdings"], ["DELL", "Dell"], ["HPE", "Hewlett Packard"], ["WBD", "Warner Bros"], ["PFE", "Pfizer"], ["MRNA", "Moderna"], ["CVS", "CVS Health"],
  ["TGT", "Target Corp"], ["LULU", "Lululemon"], ["CMG", "Chipotle"], ["BAC", "Bank of America"], ["GS", "Goldman Sachs"], ["MS", "Morgan Stanley"], ["C", "Citigroup"],
];
const CRYPTO_NAMES = { BTC: "Bitcoin", ETH: "Ethereum|Ether", SOL: "Solana", XRP: "Ripple|XRP", DOGE: "Dogecoin", ADA: "Cardano", AVAX: "Avalanche", LINK: "Chainlink",
  DOT: "Polkadot", TON: "Toncoin", SHIB: "Shiba Inu", LTC: "Litecoin", BNB: "Binance Coin|BNB", TRX: "Tron", SUI: "Sui", HBAR: "Hedera", XLM: "Stellar",
  PEPE: "Pepe", APT: "Aptos", ARB: "Arbitrum", OP: "Optimism", UNI: "Uniswap", AAVE: "Aave", ATOM: "Cosmos", FIL: "Filecoin", ICP: "Internet Computer",
  ETC: "Ethereum Classic", BCH: "Bitcoin Cash", HYPE: "Hyperliquid", ENA: "Ethena", TAO: "Bittensor", WLD: "Worldcoin", ONDO: "Ondo", INJ: "Injective",
  SEI: "Sei", TIA: "Celestia", BONK: "Bonk", WIF: "dogwifhat", JUP: "Jupiter", PENGU: "Pudgy Penguins", ZEC: "Zcash", XMR: "Monero", KAS: "Kaspa" };
// великі слова, які в заголовках не означають монету
const SYM_STOP = new Set("USD USA CEO CFO IPO ETF SEC FED GDP CPI PPI NYSE EPS FBI CIA IRS DOJ FTC NFL NBA NHL MLB IMF OPEC LLC INC NFT DAO API APP NEW TOP ALL WIN BIG HOT ONE THE NOW AND FOR ATH DEX CEX TVL APR APY GAS SUN NEAR TRUMP MAGA PEOPLE FUN MOVE ACT NOT CAT DOG AIR OIL WAR SALE BUY SELL HOLD MORE BEST JUST REAL LIVE OPEN FREE LOVE".split(" "));
const STK_BY = Object.fromEntries(STOCKS.map(([t, n]) => [t, n.split("|")[0]]));
const hashStr = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const etNow = (ts) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour12: false, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(ts)).map((x) => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, wd: p.weekday, min: (+p.hour % 24) * 60 + +p.minute }; };
const usMarket = (ts) => { const e = etNow(ts); return !["Sat", "Sun"].includes(e.wd) && e.min >= 7 * 60 + 30 && e.min <= 16 * 60 + 30; };

// ---- словник активів: що шукати в заголовках ----
async function assetDict(env) {
  const names = new Map(), syms = new Map(); // ім'я (lowercase) → ключ; тікер → ключ
  const addName = (n, k) => { n = n.toLowerCase().trim(); if (n.length >= 3 && !names.has(n)) names.set(n, k); };
  for (const [t, n] of STOCKS) { syms.set("s:" + t, "s:" + t); for (const x of n.split("|")) addName(x, "s:" + t); }
  const mk = (await kvJSON(env, "mk:hist", [])).at(-1)?.d || {};
  const okx = (await kvJSON(env, "oi:hist", [])).at(-1)?.d || {};
  const cs = new Set([...Object.keys(CRYPTO_NAMES), ...Object.keys(okx).map((id) => id.replace("-USDT-SWAP", ""))]);
  for (const [, v] of Object.entries(mk)) cs.add(v[3]);
  for (const s of cs) if (s && !SYM_STOP.has(s)) syms.set("c:" + s, "c:" + s);
  for (const [s, n] of Object.entries(CRYPTO_NAMES)) for (const x of n.split("|")) addName(x, "c:" + s);
  for (const [, v] of Object.entries(mk)) if (v[4] && v[4].length >= 5 && !/\s(token|coin)$/i.test(v[4])) addName(v[4], "c:" + v[3]);
  return { names, syms };
}
// у тексті: $TSLA, (TSLA), NASDAQ: TSLA; монети — тікер великими літерами від 3 знаків; назви — з великої літери
function matchAssets(text, D) {
  const found = new Set();
  for (const m of text.matchAll(/\$([A-Za-z]{1,6})\b|\(([A-Z]{1,5}(?:\.[A-Z])?)\)|(?:NASDAQ|NYSE|Nasdaq|Nyse)\s*:\s*([A-Z]{1,5})/g)) {
    const t = (m[1] || m[2] || m[3]).toUpperCase();
    if (D.syms.has("s:" + t)) found.add("s:" + t); else if (D.syms.has("c:" + t)) found.add("c:" + t);
  }
  const words = text.match(/[A-Za-z][A-Za-z0-9.&'-]*/g) || [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.length >= 3 && w === w.toUpperCase() && D.syms.has("c:" + w)) found.add("c:" + w);
    if (!/^[A-Z]/.test(w)) continue;
    for (let n = 3; n >= 1; n--) {
      const k = D.names.get(words.slice(i, i + n).join(" ").toLowerCase().replace(/[.'’]s$/, ""));
      if (k) { found.add(k); break; }
    }
  }
  return found;
}

// ---- згадки: нові заголовки за кожні 30 хв → погодинні лічильники за 48 год ----
async function mentionsUpdate(env, viral, now) {
  const items = [];
  const rss = async (u) => {
    const x = await getText(u, 300);
    for (const it of (x || "").split("<item>").slice(1, 101)) {
      const t = decode((it.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "").replace(/\s+-\s+[^-]+$/, "");
      const ts = Date.parse((it.match(/<pubDate>([^<]+)/) || [])[1] || "") || now;
      if (t && now - ts < 24 * 36e5) items.push({ t, ts });
    }
  };
  const G = "&hl=en-US&gl=US&ceid=US:en";
  await rss(`https://news.google.com/rss/headlines/section/topic/BUSINESS?${G.slice(1)}`);
  await rss(`https://news.google.com/rss/search?q=crypto+OR+bitcoin+OR+token+when:1d${G}`);
  await rss(`https://news.google.com/rss/search?q=stock+OR+shares+OR+surge+when:1d${G}`);
  if (env.FINNHUB_KEY) for (const c of ["general", "crypto", "merger"]) {
    const L = await getJSON(`https://finnhub.io/api/v1/news?category=${c}&token=${env.FINNHUB_KEY}`, {}, 600);
    for (const n of Array.isArray(L) ? L.slice(0, 100) : []) items.push({ t: n.headline || "", ts: (n.datetime || 0) * 1000 || now, rel: String(n.related || "").split(",").filter(Boolean) });
  }
  for (const c of viral || []) items.push({ t: [c.q, ...c.news.map((n) => n.title)].join(" · "), ts: now });
  const D = await assetDict(env);
  const M = await kvJSON(env, "ment", { seen: [], h: {} });
  const seen = new Set(M.seen), hr = Math.floor(now / 36e5);
  for (const it of items) {
    const id = hashStr(it.t.toLowerCase().slice(0, 140));
    if (seen.has(id)) continue;
    seen.add(id); M.seen.push(id);
    const f = matchAssets(it.t, D);
    for (const r of it.rel || []) if (D.syms.has("s:" + r)) f.add("s:" + r);
    const b = (M.h[Math.min(hr, Math.floor(it.ts / 36e5))] ||= {});
    for (const k of f) b[k] = (b[k] || 0) + 1;
  }
  M.seen = M.seen.slice(-2500);
  for (const k of Object.keys(M.h)) if (hr - k > 48) delete M.h[k];
  M.first ||= now;
  await env.KV.put("ment", JSON.stringify(M));
  return M;
}
// швидкість: згадки за 3 год проти середнього за 3 год у попередню добу
function mentionVel(M, key, now) {
  const hr = Math.floor(now / 36e5);
  let cur = 0, base = 0;
  for (const [h, b] of Object.entries(M?.h || {})) { const d = hr - h; if (d < 3) cur += b[key] || 0; else if (d < 27) base += b[key] || 0; }
  const histH = M?.first ? Math.min(24, (now - M.first) / 36e5 - 3) : 0;
  const avg = histH >= 12 ? (base / histH) * 3 : null;
  return { cur, avg, x: avg != null ? cur / Math.max(avg, 1) : null };
}
function interestPts(v, why) {
  if (v.x != null) {
    if (v.x >= 3 && v.cur >= 3) { why.push(`згадок у новинах ×${v.x.toFixed(1)} (${v.cur} за 3 год)`); return 2; }
    if (v.x >= 2 && v.cur >= 2) { why.push(`згадок у новинах ×${v.x.toFixed(1)} (${v.cur} за 3 год)`); return 1; }
  } else if (v.cur >= 5) { why.push(`${v.cur} згадок у новинах за 3 год`); return 1; }
  return 0;
}
// у яких віральних темах згадується актив (той самий словник, що й для новин)
function viralAssets(viral, D) {
  const m = new Map();
  for (const c of viral || []) for (const k of matchAssets([c.q, ...(c.news || []).map((n) => n.title)].join(" · "), D)) if (!m.has(k)) m.set(k, c);
  return m;
}
const viralHas = (viral, words) => viral.find((c) => { const t = `${c.q} ${c.kw} ${c.news.map((n) => n.title).join(" ")}`; return words.some((w) => w && new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(t)); });

// ---- крипта ----
async function cryptoScores(env, viral, M, now) {
  const hist = await okxSnapshot(env, 12);
  if (!hist) return null; // біржа не відповіла — лишаємо попередній список з його віком
  const cur = hist.at(-1), old = hist.find((h) => cur.ts - h.ts >= 3.5 * 36e5) || hist[0], hrs = (cur.ts - old.ts) / 36e5;
  const cgR = await cgTrending(env), cgT = cgR.coins, cgW = freshW(cgR.age);
  const prevCg = await kvJSON(env, "cg:prev", { ranks: {}, seen: {} });
  const cgBy = {};
  cgT.slice(0, 15).forEach(({ item: it }, i) => { cgBy[String(it.symbol).toUpperCase()] = { i, id: it.id, name: it.name, fresh: !prevCg.seen[it.id] || now - prevCg.seen[it.id] < 6 * 36e5, ch: it.data?.price_change_percentage_24h?.usd }; });
  const VA = viralAssets(viral, await assetDict(env));
  const mk = (await kvJSON(env, "mk:hist", [])).at(-1)?.d || {};
  const idBy = {}; for (const [id, v] of Object.entries(mk)) idBy[v[3]] ||= { id, name: v[4] };
  const out = [];
  for (const [inst, v] of Object.entries(cur.d)) {
    const [oiUsd, px, vol, open] = v, sym = inst.replace("-USDT-SWAP", "");
    if (STABLE.test(sym.toLowerCase()) || !(vol >= 2e6)) continue;
    const o = old.d[inst], why = [], wm = [];
    let I = 0, Mn = 0, P = 0;
    I += interestPts(mentionVel(M, "c:" + sym, now), why);
    const cg = cgBy[sym];
    if (cg) { const pt = Math.floor((cg.fresh ? 2 : 1) * cgW); if (pt) { I += pt; why.push(`${cg.fresh ? "щойно потрапила в тренд" : "у тренді"} пошуку CoinGecko (#${cg.i + 1})${staleTxt(cgR.age)}`); } }
    const vh = VA.get("c:" + sym);
    if (vh) { I += 1; why.push(`згадується у віральній темі «${String(vh.uk || vh.q).slice(0, 40)}»`); }
    const ch24 = open > 0 ? (px / open - 1) * 100 : null, ch4 = o?.[1] ? (px / o[1] - 1) * 100 : null;
    if (o && hrs >= 2) {
      const oiX = o[0] ? (oiUsd / o[0] - 1) * 100 : 0, vX = o[2] ? vol / o[2] : 1;
      if (oiUsd >= OI_MIN_USD && oiX >= 10) { Mn += oiX >= 25 ? 2 : 1; wm.push(`на ф'ючерсах відкрили позицій ${pct(oiX)} за ${Math.round(hrs)} год`); }
      if (vX >= 1.3) { Mn += vX >= 1.8 ? 2 : 1; wm.push(`обсяг торгів за добу ${fx(vX)} за ${Math.round(hrs)} год`); }
    }
    if (ch24 != null && Math.abs(ch24) < 5 && (ch4 == null || Math.abs(ch4) < 3)) P = 2; else if (ch24 != null && Math.abs(ch24) < 10) P = 1;
    out.push({ k: "c:" + sym, kind: "c", sym, inst, name: cg?.name || CRYPTO_NAMES[sym]?.split("|")[0] || idBy[sym]?.name || sym, id: cg?.id || idBy[sym]?.id || sym.toLowerCase(),
      px, ch24, ch4, I: Math.min(4, I), M: Math.min(4, Mn), P, why, wm, url: `https://www.coingecko.com/en/search?query=${encodeURIComponent(sym)}` });
  }
  // покупки/продажі (OKX) — лише для найкращих кандидатів
  const top = out.filter((x) => x.I + x.M + x.P >= 3 && x.I >= 1).sort((a, b) => b.I + b.M + b.P - (a.I + a.M + a.P)).slice(0, 6);
  for (const x of top) {
    const { sell, buy, w } = await takerVol(env, x.sym), pt = sell > 0 && buy / sell >= 1.3 ? Math.floor((buy / sell >= 1.8 ? 2 : 1) * w) : 0;
    if (pt) { x.M = Math.min(4, x.M + pt); x.wm.push(`покупки за ринком переважають продажі ${fx(buy / sell)} за 4 год`); }
  }
  return out.map(finalScore).filter((x) => x.sc >= PRE_WEAK).sort((a, b) => b.sc - a.sc);
}
function finalScore(x) {
  let sc = x.I + x.M + x.P;
  if (x.ch24 != null && x.ch24 > 20) sc = Math.min(sc, 4);              // уже злетіла — не «наперед»
  if (sc >= PRE_STRONG && !(x.I >= 2 && x.M >= 2)) sc = PRE_STRONG - 1;   // сильний = і інтерес, і гроші
  if (sc >= PRE_MED && !(x.I >= 1 && x.M >= 1)) sc = PRE_MED - 1;         // без грошей або без інтересу — максимум «слабкий»
  return { ...x, sc };
}

// ---- акції США (у години торгів, у легких запусках) ----
async function stockScores(env, viral, M, now) {
  if (!env.FINNHUB_KEY) return [];
  const K = env.FINNHUB_KEY;
  const ins = await kvJSON(env, "stk:ins", { i: 0, d: {} });
  // інсайдери (форма 4 SEC через Finnhub): по 20 акцій за запуск → увесь список за ~3 год
  for (let n = 0; n < 20; n++) {
    const [t] = STOCKS[ins.i % STOCKS.length]; ins.i++;
    const j = await getJSON(`https://finnhub.io/api/v1/stock/insider-transactions?symbol=${encodeURIComponent(t)}&token=${K}`, {}, 3600);
    const buys = (j?.data || []).filter((r) => r.transactionCode === "P" && now - Date.parse(r.transactionDate) < 14 * 864e5);
    ins.d[t] = [now, new Set(buys.map((r) => r.name)).size, Math.round(buys.reduce((a, r) => a + Math.abs(r.change || 0) * (r.transactionPrice || 0), 0))];
  }
  await env.KV.put("stk:ins", JSON.stringify(ins));
  const act = (await movers(env)).filter((m) => m.kind === "active");
  const VA = viralAssets(viral, await assetDict(env));
  const cand = new Map();
  const base = (t) => cand.get(t) || { k: "s:" + t, kind: "s", sym: t, name: STK_BY[t] || t, I: 0, M: 0, P: 0, why: [], wm: [], url: `https://finance.yahoo.com/quote/${t}` };
  for (const [t] of STOCKS) {
    const x = base(t);
    x.I += interestPts(mentionVel(M, "s:" + t, now), x.why);
    const vh = VA.get("s:" + t);
    if (vh) { x.I += 1; x.why.push(`згадується у віральній темі «${String(vh.uk || vh.q).slice(0, 40)}»`); }
    const d = ins.d[t];
    if (d && now - d[0] < 2 * 864e5 && d[1] >= 1) { x.M += d[1] >= 2 || d[2] >= 1e6 ? 3 : 2; x.wm.push(`інсайдери купили свої акції: ${d[1]} особ${d[1] > 1 ? "и" : "а"} на ${usd(d[2])} за 14 днів`); }
    if (x.I || x.M) cand.set(t, x);
  }
  for (const a of act) {
    if (Math.abs(a.chg) >= 5) continue;
    const x = base(a.t);
    x.M += 2; x.wm.push(`у топі за обсягом торгів сьогодні (${num(a.vol)} акцій), а ціна ${pct(a.chg)}`);
    cand.set(a.t, x);
  }
  const L = [...cand.values()].sort((a, b) => b.I + b.M - (a.I + a.M)).slice(0, 25);
  for (const x of L) {
    const q = await getJSON(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(x.sym)}&token=${K}`, {}, 120);
    if (!(q?.c > 0)) continue;
    x.px = q.c; x.ch24 = q.dp;
    x.P = Math.abs(q.dp) < 3 ? 2 : Math.abs(q.dp) < 6 ? 1 : 0;
  }
  return L.filter((x) => x.px > 0).map((x) => finalScore({ ...x, I: Math.min(4, x.I), M: Math.min(4, x.M) })).filter((x) => x.sc >= PRE_WEAK).sort((a, b) => b.sc - a.sc);
}

// сповіщення: ⚡ 8–10 — одразу; 🔮 5–7 — у зведення; 3–4 — тихо, лише в статистику (до 3 за запуск)
async function preHandle(env, s, L, kind, now, add, sent, sigs) {
  const st = await kvJSON(env, "pre", { dig: [] });
  st[kind] = L.slice(0, 15); st[kind + "ts"] = now; st.ts = now; st.dig ||= [];
  let weak = 0;
  for (const x of L) {
    // той самий актив — не частіше раз на добу, але якщо оцінка виросла до вищого рівня — сповіщаємо знову
    const lv = x.sc >= PRE_STRONG ? 8 : x.sc >= PRE_MED ? 5 : 3, key = `pre:${x.k}:${lv}`;
    if ([8, 5, 3].some((l) => l >= lv && sent[`pre:${x.k}:${l}`] && now - sent[`pre:${x.k}:${l}`] < 24 * 36e5)) continue;
    delete sent[key];
    if (x.sc >= PRE_STRONG) add(key, preCard(sigs, s, x), preSig(x), !s.preStrong);
    else if (x.sc >= PRE_MED) add(key, null, preSig(x), true);
    else if (weak < 1 && x.sc >= 4 && add(key, null, preSig(x), true)) weak++;
  }
  st.dig = st.dig.slice(-30);
  await env.KV.put("pre", JSON.stringify(st));
}
// ---- v2.3: короткі картки «висновок → чому → план → історія» ----
function shortWhy(t) {
  let m;
  if ((m = t.match(/згадок у новинах (×[\d.]+)/))) return "новини " + m[1];
  if ((m = t.match(/^(\d+) згадок у новинах/))) return `у новинах ${m[1]} раз`;
  if (/щойно потрапила в тренд/.test(t)) return "щойно в тренді CoinGecko";
  if (/у тренді пошуку CoinGecko/.test(t)) return "шукають на CoinGecko";
  if ((m = t.match(/віральній темі «(.+)»/))) return `тема «${m[1].slice(0, 25)}»`;
  if ((m = t.match(/відкрили позицій ([+\-\d%]+)/))) return "позиції " + m[1];
  if ((m = t.match(/обсяг торгів за добу (×[\d.]+)/))) return "обсяг " + m[1];
  if ((m = t.match(/переважають продажі (×[\d.]+)/))) return "покупки " + m[1];
  if ((m = t.match(/інсайдери купили.* на (\S+)/))) return "інсайдери купили на " + m[1];
  if (/у топі за обсягом/.test(t)) return "топ за обсягом торгів";
  return t.slice(0, 30);
}
const preTags = (x) => [...x.why, ...x.wm].map(shortWhy);
function planTxt(s, type, p) {
  const r = pfRule(s, type);
  return `👉 Вхід ${fp(p)} · ціль ${fp(p * (1 + r.tp / 100))} (+${r.tp}%) · стоп ${r.sl ? fp(p * (1 - r.sl / 100)) + ` (−${r.sl}%)` : "—"} · до ${r.t} год`;
}
function histTxt(sigs, type) {
  const st = typeStats(sigs, type);
  if (st.n1 < 10) return `Історія: ще мало даних (${st.n1} з ${MIN_N})`;
  return `Історія: через добу в плюсі ${Math.round(st.win1)}% таких сигналів (${st.n1} шт.)${st.x2 != null && st.x2 >= 5 ? ` · ×2 у ${Math.round(st.x2)}%` : ""}`;
}
// висновок: 🟢 кандидат, 🔴 не входити (підозра або статистика показує, що тип не працює)
function card(sigs, s, o) {
  let red = o.bad ? o.badWhy : null;
  if (!red) { const st = typeStats(sigs, o.type); if (st.n1 >= MIN_N && verdict(st, ctrlStats(sigs)).icon === "❌") red = "такі сигнали за статистикою не працюють"; }
  const name = o.url ? `<a href="${esc(o.url)}">${esc(o.sym)}</a>` : esc(o.sym);
  return (red ? `🟡 <b>${name} — СПОСТЕРІГАЙ</b>${o.sc ? ` (${o.sc}/10)` : ""}` : `🟢 <b>${name} — ${o.title}</b>${o.sc ? ` (${o.sc}/10)` : ""}`) + "\n" +
    `Чому: ${esc(o.why)}\n` + (red ? `👉 Не купувати: ${esc(red)}\n` : planTxt(s, o.type, o.p) + "\n") + histTxt(sigs, o.type);
}
const preCard = (sigs, s, x) => card(sigs, s, { type: preType(x), sym: x.sym, url: x.url, sc: x.sc, p: x.px, title: "крипта/акція: інтерес і гроші",
  why: [...preTags(x).slice(0, 4), x.P === 2 ? "ціна стоїть" : `ціна ${pct(x.ch24)} за добу`].join(", ") + (x.kind === "s" ? " (акція)" : "") });
const memeCard = (sigs, s, m, type, theme) => card(sigs, s, { type, sym: m.sym, url: m.url, p: m.price, bad: !!m.fake, badWhy: m.fakeWhy || "схоже на штучні покупки",
  title: theme ? `токен на хвилі «${esc(String(theme).slice(0, 30))}»` : "ранній мемкоїн, ризик високий",
  why: [`вік ${m.ageH < 1 ? Math.round(m.ageH * 60) + " хв" : Math.round(m.ageH) + " год"}`, m.v1 ? `обсяг за год ${usd(m.v1)}` : null, m.buyers ? `${m.buyers} покупок / ${m.sellers} продажів` : null,
    m.holders ? `${num(m.holders)} власників` : null, m.h1 != null ? `${pct(m.h1)} за год` : null].filter(Boolean).join(", ") });
const preIcon = (sc) => (sc >= PRE_STRONG ? "🟢" : sc >= PRE_MED ? "🟡" : "·");
const fmtPre = (x) => `${preIcon(x.sc)} <b>${esc(x.sym)}</b> · ${esc(String(x.name).slice(0, 30))} — <b>${x.sc}/10</b> ${x.kind === "s" ? "📈 акція" : "🪙 крипта"}\n` +
  `    👀 інтерес ${x.I}/4${x.why.length ? ": " + esc(x.why.join(" · ")) : ""}\n` +
  `    💰 гроші ${x.M}/4${x.wm.length ? ": " + esc(x.wm.join(" · ")) : ""}\n` +
  `    💤 ціна ${x.P}/2: ${pct(x.ch24)} за добу${x.ch4 != null ? `, ${pct(x.ch4)} за 4 год` : ""} · ${fp(x.px)} · <a href="${x.url}">графік →</a>`;
const preLine = (x) => `${x.sc >= PRE_STRONG ? "🟢" : "🟡"} <b>${esc(x.sym)}</b> ${x.sc}/10 ${x.kind === "s" ? "акція" : "крипта"} · ${esc(preTags(x).slice(0, 3).join(", "))}`;
const preType = (x) => (x.kind === "s" ? "stk" : "pre") + (x.sc >= PRE_STRONG ? "8" : x.sc >= PRE_MED ? "5" : "3");
const preSig = (x) => ({ type: preType(x), src: x.kind === "s" ? "stk" : "cg", ref: x.kind === "s" ? x.sym : x.id, sym: x.sym, p0: x.px, sc: x.sc, sI: x.I, sM: x.M, sP: x.P, url: x.url });

async function preView(env) {
  const st = await kvJSON(env, "pre", null);
  if (!st?.ts) return "🔮 Ще немає даних — перший розрахунок через ~30 хв після оновлення бота.";
  const L = [...(st.c || []), ...(st.s || [])].sort((a, b) => b.sc - a.sc).slice(0, 10);
  if (!L.length) return `🔮 Зараз немає активів, де інтерес і гроші ростуть, а ціна стоїть.\nОновлено ${ago(st.ts)}.`;
  return pack(`🔮 <b>Де може бути ріст</b> · інтерес росте, гроші заходять, ціна ще стоїть\nКрипта — ${ago(st.cts || st.ts)}, акції — ${st.sts ? ago(st.sts) : "ще не було торгів"}`, L.map(fmtPre),
    "💡 Оцінка = інтерес (0–4) + гроші (0–4) + ціна ще не виросла (0–2). 🟢 8–10 — кандидат, сповіщення одразу · 🟡 5–7 — спостерігати, зведення о 8:30 і 20:00 · · 3–4 — рано.");
}

const HL_WHALES = [
  ["0x87f9cd15f5050a9283b8896300f7c8cf69ece2cf", 19.3], ["0x7fdafde5cfb5465924316eced2d3715494c517d1", 16.2], ["0xfe7ce058edc7cfcde9ef8262ba51f8d4796ab7ae", 13.3],
  ["0x218a65e21eddeece7a9df38c6bbdd89f692b7da2", 9.8], ["0xc8b527864ef2ad6dc49de7e99943a3a76ad48891", 9.4], ["0x024294c53a69c1e6b39810b3fac87385752fffa1", 9.4],
  ["0x9a80d88c21be60e870d07d852390e92d09223cf2", 8.7], ["0xb695651daa495f59dd2725c6fe98322d8b51a92d", 8.7], ["0x5d2822d7cf7f3aeefa3b92826645b5838b75caca", 8.4],
  ["0xe657c2b5c2c985f40d1dda3bab6b10220cf3f300", 8.0], ["0xecb63caa47c7c4e77f60f1ce858cf28dc2b82b00", 8.0], ["0x45d26f28196d226497130c4bac709d808fed4029", 7.8],
  ["0x659ddde484fd9dc313917d5de92a52b6a74a9d63", 7.4], ["0x856c35038594767646266bc7fd68dc26480e910d", 7.1], ["0xfc667adba8d4837586078f4fdcdc29804337ca06", 6.0],
  ["0x519c721de735f7c9e6146d167852e60d60496a47", 5.9], ["0xdf954bbe619273a56e0cfa90dad8382195dc7d72", 5.9], ["0x6910c590d8503a1f3ef5ea9b64a5d7c7f3b5feda", 5.7],
  ["0xca4903c207a0df58bf37d4bc8bbc5210726f53c8", 5.1], ["0xcf90cfecf74e631feea816d02e757c0c8e895c0e", 4.6], ["0x3a98be4692cae9eee26ecf73b4be7b8961ebf4b8", 4.3],
  ["0xfc27136e42af1732ddc9ce2605ea9bff1b959d9d", 4.2], ["0x4c78a97cef589b01bb91dbf893fffa14243d2444", 4.2], ["0x007d76eec0ba411ce873a8819df50dd443d967a0", 3.8],
  ["0x8cfac7c6f03e00db2f298699df96933a9694b6ab", 3.6], ["0x6df99d59cdada18ade521e05edd5e6a2ec91b734", 3.6], ["0xdf6097a9e585e3d72556d19fa147562ffef5d3c7", 3.5],
  ["0x3dc908374e11623d8eb9f07dfc7a2e5e803a54b0", 3.3], ["0x0b8aa35c28b7c6ab18f11dc168f437a8a69fd4f8", 3.2], ["0xd47587702a91731dc1089b5db0932cf820151a91", 3.2],
  ["0x3f35bbc704ac31f777dbb30a742834cdbeb33fcd", 3.1], ["0x49e96e255ba418d08e66c35b588e2f2f3766e1d0", 3.1], ["0x8e096995c3e4a3f0bc5b3ea1cba94de2aa4d70c9", 3.1],
  ["0x6355f7cf36b24044cd5b089a845113327d0ee58e", 3.1], ["0x6859da14835424957a1e6b397d8026b1d9ff7e1e", 3.1], ["0x113889a5fb399abc6a2ae1d484c08ceabe677a9f", 3.1],
  ["0xda3768e9299e1fd81708ec030dac5ea37125f7b5", 2.9], ["0x77eeda199553e33b246e4b4666849b9ad0972902", 2.7], ["0x5732202b4d905c4b53b608415702a7b004d51801", 2.7],
  ["0x8f3c142fb2126d855ad1ef6c13376c7a687d33a6", 2.6], ["0xd21d931890d27b6e7e2e668f27931e17698e90f1", 2.6], ["0x0ddf9bae2af4b874b96d287a5ad42eb47138a902", 2.6],
];

// =====================================================================
// v2.4 — 🚀 гучні сигнали, 🐋 розумні гаманці (Solana, Helius), 🐳 кити (Hyperliquid)
// =====================================================================
const NOT_TOKENS = new Set(["So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD2GtNhxQwHmoBwrF1Aje5W"]);
const MEME_TYPES = new Set(["early", "viral", "meme", "rocket", "smart", "smart2", "hid", "xmeme"]);
const pathMax = (g, maxH = 24) => Math.max(1, ...Object.entries(g.path || {}).filter(([h]) => +h <= maxH).map(([, x]) => +x || 0), g.last && g.p0 ? Math.min(g.last / g.p0, 1e6) : 0);

// ---- одноразова чистка фальшивих «іксів» (ціни-сміття проскочили захист) ----
async function migrate24(env, sigs) {
  if ((await env.KV.get("mig:v24")) === "1") return;
  for (const g of sigs) {
    if (g.src !== "gt" || !(g.p0 > 0) || !g.max) continue;
    const real = pathMax(g, 1e9);
    if (g.max / g.p0 > Math.max(3, real * 2)) {
      g.max = g.p0 * real;
      const r1 = pathMax(g, 24);
      if (g.max1 && g.max1 / g.p0 > r1 * 2) g.max1 = g.p0 * r1;
      for (const L of Object.keys(g.hit || {})) if (1 + L / 100 > real) delete g.hit[L];
      g.m2 = real >= 2; g.m5 = real >= 5; g.m10 = real >= 10;
      g.cleaned24 = true;
    }
  }
  await env.KV.put("mig:v24", "1");
}

// ---- надсилання: гучні — окремо, зі звуком і закріпленням; звичайні — тихо ----
// v3.8: Telegram не вміє кольоровий текст, тому кожен сигнал — кольорова картинка з графіком (quickchart.io); якщо не вийшло — звичайний текст
const CARD = { "🟢": ["#15803d", "НАБИРАЮТЬ"], "🚀": ["#1d4ed8", "ПОЧАВСЯ РУХ"], "🔥": ["#c2410c", "ШАНС НА ІКС"], "🔻": ["#7e22ce", "ШОРТ"], "🎯": ["#a16207", "ФІКСУЙ"], "🔴": ["#b91c1c", "ВИХОДЬ"], "📅": ["#0e7490", "НОВИЙ ЛІСТИНГ"] };
async function cardPng(text, c) {
  const t = Object.entries(CARD).find(([e]) => text.startsWith(e))?.[1], P = (c?.px || []).filter((x) => x > 0).slice(-48);
  if (!t || P.length < 2) return null;
  try {
    const r = await fetch("https://quickchart.io/chart", { signal: AbortSignal.timeout(T_MAX), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: "2", width: 640, height: 300, devicePixelRatio: 1.5, format: "png", backgroundColor: t[0],
      chart: { type: "line", data: { labels: P.map(() => ""), datasets: [{ data: P, borderColor: "#fff", borderWidth: 4, pointRadius: 0, fill: true, backgroundColor: "rgba(255,255,255,.15)", lineTension: 0.25 }] }, options: { legend: { display: false }, title: { display: true, text: [`${t[1]}  ${String(c.sym).slice(0, 12)}`, c.sub || ""], fontColor: "#fff", fontSize: 34, fontStyle: "bold", padding: 14 }, scales: { xAxes: [{ display: false }], yAxes: [{ display: false }] }, layout: { padding: { left: 10, right: 10, bottom: 12 } } } } }) });
    return r.ok && /png/.test(r.headers.get("content-type") || "") ? await r.blob() : null;
  } catch { return null; }
}
// ліміт Telegram — 1024 видимі символи: зайве прибираємо цілими рядками, щоб не зламати розмітку
function fitCaption(text) {
  const L = text.split("\n"), len = () => L.join("\n").replace(/<[^>]+>/g, "").length;
  while (L.length > 1 && len() > 1000) L.pop();
  return L.join("\n");
}
async function sendCard(env, chat, png, text) {
  try { const f = new FormData(); f.append("chat_id", String(chat)); f.append("caption", fitCaption(text)); f.append("parse_mode", "HTML"); f.append("photo", png, "signal.png");
    const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendPhoto`, { signal: AbortSignal.timeout(20000), method: "POST", body: f }); return await r.json(); } catch { return null; }
}
async function sendLoud(env, text, c) {
  if (c?.g) { const g = c.g, k = g.src === "mx" && !c.px ? await coinKlines(g.vn || (g.fut ? "mxf" : "mx"), g.sym) : null; c = { ...c, sym: g.sym, px: k ? [...k.c, g.last || g.p0] : [g.p0, ...Object.entries(g.path || {}).sort((a, b) => a[0] - b[0]).map(([, v]) => v * g.p0), g.last || g.p0] }; }
  const png = c ? await cardPng(text, c) : null;
  let r = png ? await sendCard(env, env.TG_CHAT, png, text) : null;
  if (!r?.ok) r = await tg(env, "sendMessage", { chat_id: env.TG_CHAT, text: text.slice(0, 4096), parse_mode: "HTML", disable_web_page_preview: true });
  const id = r?.ok && r.result?.message_id;
  if (id && !c?.nopin) {
    const old = await env.KV.get("pin:last"); // закріплене — лише останнє
    await tg(env, old ? "unpinChatMessage" : "unpinAllChatMessages", { chat_id: env.TG_CHAT, ...(old ? { message_id: +old } : {}) });
    await tg(env, "pinChatMessage", { chat_id: env.TG_CHAT, message_id: id, disable_notification: true });
    await env.KV.put("pin:last", String(id));
  }
  await loudUsers(env, text, png);
  return r;
}
const planLoud = (p) => `План: продай половину на ×2 (${fp(p * 2)}) · стоп −30% (${fp(p * 0.7)}) · решту — до сигналу 🔴 ВИХОДЬ`;

// ---- 🚀 РУХ ЗАРАЗ: сигнал підтвердився ростом, ліквідність на місці ----
async function rocketStep(env, s, sigs, now, pxNow, add, loud) {
  const cfg = await kvJSON(env, "rk:cfg", { mom: 1.5, hist: [] });
  const cand = sigs.filter((g) => g.src === "gt" && ["early", "viral", "meme", "smart2"].includes(g.type) && !g.rk && !g.rug && !g.fake && g.last && g.p0 > 0 &&
    now - g.ts <= 6 * 36e5 && g.last / g.p0 >= cfg.mom).sort((a, b) => b.last / b.p0 - a.last / a.p0).slice(0, 3);
  for (const g of cand) {
    g.rk = true;
    const v = pxNow["gt:" + g.ref] || {};
    if (g.liq && v.liq != null && v.liq < g.liq * 0.7) continue; // ліквідність забирають — не входимо
    const L = await getJSON(`https://lite-api.jup.ag/tokens/v2/search?query=${g.tok || g.ref}`, {}, 0);
    const t = Array.isArray(L) && L.find((x) => x.id === (g.tok || g.ref)) ? jupTok(L.find((x) => x.id === (g.tok || g.ref))) : null;
    if (t && g.holders && t.holders < g.holders * 1.03) continue; // власників не додається — рух штучний
    if (t && t.org != null && t.org < 15) continue;
    const p = t?.price || g.last, x = g.last / g.p0, h = Math.max(1, Math.round((now - g.ts) / 36e5));
    cfg.hist.push(now);
    const sig = { type: "rocket", src: "gt", ref: g.ref, tok: g.tok || g.ref, sym: g.sym, p0: p, liq: Math.round(t?.liq || v.liq || g.liq || 0), holders: t?.holders, org: t?.org, url: g.url, from: g.type, ...(s.rocketAlerts ? { gr: "r", sent: true } : {}) };
    if (add("rk:" + g.ref, null, sig, true) && s.rocketAlerts) await loud(`🚀🚀 <b>СИЛЬНИЙ СИГНАЛ: <a href="${esc(g.url || "")}">${esc(g.sym)}</a></b>\n${LINE}\n` +
      `📍 Рух підтверджено: ${fx(x)} за ${h} год і далі росте\n💵 Ціна: ${fp(p)}\n` +
      (t ? `💧 Ліквідність: ${usd(t.liq)}\n👥 Власників: ${num(t.holders)} (було ${num(g.holders || 0)})\n` : "") + `${LINE}\n` +
      `👉 Вхід ${fp(p)} · ціль ×2 (${fp(p * 2)}) · стоп −30% (${fp(p * 0.7)})\n🔔 Напишу 🎯 ФІКСУЙ або 🔴 ВИХОДЬ\n⚠️ Дуже ризиковано: більшість таких монет падає за 1–3 дні.`);
  }
  cfg.hist = cfg.hist.filter((t) => now - t < 864e5);
  await env.KV.put("rk:cfg", JSON.stringify(cfg));
}
// поріг підлаштовується раз на добу: не було жодного 🚀 — знижуємо, забагато — піднімаємо
async function rocketTune(env, now) {
  const cfg = await kvJSON(env, "rk:cfg", { mom: 1.5, hist: [] });
  if (cfg.tuned === aiDay()) return;
  const n = cfg.hist.filter((t) => now - t < 864e5).length;
  cfg.mom = n === 0 ? Math.max(1.25, +(cfg.mom - 0.1).toFixed(2)) : n > 8 ? Math.min(2.5, +(cfg.mom + 0.1).toFixed(2)) : cfg.mom;
  cfg.tuned = aiDay();
  await env.KV.put("rk:cfg", JSON.stringify(cfg));
}
// =====================================================================
// v3.4 — 🎯 нормальна крипта: стоїть, але набирають → почався рух
// =====================================================================
const CN = { vol: 1e6, tot: 2.3e5, big: 1e6, top: 620, deep: 240, max: { y: 6, g: 3, r: 3, w: 4, s: 2 } };
const sumA = (a) => a.reduce((x, y) => x + y, 0);
// k: { c: ціни закриття, a: обсяг у $ } — лише завершені години; p — поточна ціна
function coinCalc({ k, p, ch, oi6, oi2, I, W, D, v2 = null }) {
  const n = k.c.length;
  if (n < 30 || !(p > 0)) return null;
  const base = k.c.slice(-26, -2), hi = Math.max(...base), lo = Math.min(...base), mid = median(base);
  const avg = (a) => (a.length ? sumA(a) / a.length : 0), b3 = avg(k.a.slice(-51, -3)), b6 = avg(k.a.slice(-54, -6)), l3 = avg(k.a.slice(-3)), p3 = avg(k.a.slice(-6, -3));
  if (hi / lo - 1 < 0.004) return null; // стейблкоїн або мертва пара
  const rng = hi / lo - 1, v3 = b3 ? l3 / b3 : 0, v6 = b6 ? avg(k.a.slice(-6)) / b6 : 0, move = p / mid - 1, g = Math.max(ch / 100, move);
  const S = []; // різні джерела: обсяг, позиції, інтерес, кити
  if (v6 >= 1.6 && (v2 == null || v2 >= 1.2)) S.push("V"); /* обсяг має рости й на другій біржі */ if (oi6 != null && oi6 >= 10) S.push("O"); if (I) S.push("I"); if (W === "ЛОНГ") S.push("W"); if (D) S.push("D");
  const grow = l3 >= p3 && (oi2 == null || oi2 >= 0), money = S.includes("V") || S.includes("O");
  let st = null;
  if (g > 0.5) st = null;
  else if (g > 0.3) st = v3 >= 1.5 ? "w" : null;                      // +30–50%: дивись, що за монета
  else if (g > 0.2) st = v3 >= 2 ? (grow ? "r" : "x") : null;          // +20–30%: лише якщо обсяг і позиції ще ростуть
  else if (rng <= 0.1 && p >= hi * 1.01 && v3 >= 2 && move >= 0.02 && (oi2 == null || oi2 > -3) && S.length >= (W === "ШОРТ" ? 2 : 1)) st = "r";
  else if (g <= 0.1 && move >= -0.05 && rng <= 0.15 && money && S.length >= (W === "ШОРТ" ? 3 : 2)) st = "g";
  else if (Math.abs(g) <= 0.05 && Math.abs(move) <= 0.05 && rng <= 0.12 && W !== "ШОРТ" && ((v6 >= 2 && S.includes("V")) || (oi6 != null && oi6 >= 20))) st = "y";
  return { st, S, rng, v3, v6, move, g, grow, late: g > 0.2 };
}
// 🔻 шорт: 3 з 5 ознак слабкості, серед них обов'язково кити або нові позиції на падінні
function shortCalc({ r, ch, oi6, W, bs, fund, M }) {
  if (!r || !(r.move < 0) || ch < -15 || r.move < -0.15 || r.move > 0) return null;
  const S = [];
  if (W === "ШОРТ") S.push("кити ШОРТ");
  if ((bs != null && bs <= -0.04) || r.v6 < 0.6) S.push(bs != null && bs <= -0.04 ? "переважають продажі" : "покупці зникли");
  if (r.move <= -0.01 && oi6 != null && oi6 >= 5) S.push(`позиції ${pct(oi6)} на падінні`);
  if (M && M.up < 0.35 && M.btc < -1) S.push("слабне весь ринок");
  if (fund >= 0.0003) S.push("забагато лонгів");
  return S.length >= 3 && (W === "ШОРТ" || (r.move <= -0.01 && oi6 >= 5)) ? S : null;
}
// 🚦 стан ринку — підказка, сигнали не блокує
function marketNow(U, fr, hl) {
  if (U.length < 30) return null;
  const up = U.filter((u) => u.ch > 0).length / U.length, btc = U.find((u) => u.sym === "BTC")?.ch ?? 0, A = Object.values(hl?.agg || {}), l = sumA(A.map((a) => a.L)), sh = sumA(A.map((a) => a.S)), f = median(Object.values(fr));
  const c = up >= 0.6 && btc > 0 ? "🟢" : up <= 0.35 || btc <= -2 ? "🔴" : "🟡";
  return { c, up: +up.toFixed(2), btc: +btc.toFixed(1), wl: l + sh ? +(l / (l + sh)).toFixed(2) : null, f: +(f * 100).toFixed(4), t: c === "🟢" ? "росте" : c === "🔴" ? "слабкий" : "без напряму" };
}
const mktLine = (M) => (M ? `🚦 Ринок ${M.t}: ростуть ${Math.round(M.up * 100)}% монет, BTC ${pct(M.btc)}` : "");
const VN = { mx: "MEXC", mxf: "MEXC ф'юч", gt: "Gate", gtf: "Gate ф'юч", ku: "KuCoin", kr: "Kraken", hl: "Hyperliquid" };
const KV_SRC = ["mxf", "mx", "gt", "ku"]; // де беремо свічки
async function coinKlines(vn, sym) {
  const cl = (c, a) => (c.length ? { c, a } : null), t = Math.floor(Date.now() / 1e3);
  if (vn === "mxf") { const j = (await getJSON(`https://contract.mexc.com/api/v1/contract/kline/${sym}_USDT?interval=Min60&start=${t - 58 * 3600}&end=${t}`, {}, 0))?.data; return j?.close?.length ? cl(j.close.slice(0, -1).map(Number), (j.amount || []).slice(0, -1).map(Number)) : null; }
  if (vn === "gt") { const j = await getJSON(`https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${sym}_USDT&interval=1h&limit=58`, {}, 0); return Array.isArray(j) ? cl(j.slice(0, -1).map((x) => +x[2]), j.slice(0, -1).map((x) => +x[1])) : null; }
  if (vn === "ku") { const j = (await getJSON(`https://api.kucoin.com/api/v1/market/candles?type=1hour&symbol=${sym}-USDT`, {}, 0))?.data; return Array.isArray(j) ? cl(j.slice(1, 58).reverse().map((x) => +x[2]), j.slice(1, 58).reverse().map((x) => +x[6])) : null; } // найновіші — перші
  const j = await getJSON(`https://api.mexc.com/api/v3/klines?symbol=${sym}USDT&interval=60m&limit=58`, {}, 0);
  return Array.isArray(j) ? cl(j.slice(0, -1).map((x) => +x[4]), j.slice(0, -1).map((x) => +x[7])) : null; // остання свічка ще не завершена
}
const v6Of = (k) => { if (!k || k.a.length < 30) return null; const avg = (a) => sumA(a) / (a.length || 1), b = avg(k.a.slice(-54, -6)); return b ? avg(k.a.slice(-6)) / b : null; };
async function hlCtx() { if (++SUB > SUB_MAX) return null; try { const r = await fetch("https://api.hyperliquid.xyz/info", { signal: AbortSignal.timeout(T_MAX), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "metaAndAssetCtxs" }) }); return r.ok ? await r.json() : null; } catch { return null; } }
// усі біржі: { монета: { біржа: [ціна, обсяг $ за добу, зміна %] } } і відкриті позиції в монетах
async function coinMarkets(env) {
  const [m, mf, g, gf, ku, kr, hl, cs, up1, bt1] = await Promise.all([...["https://api.mexc.com/api/v3/ticker/24hr", "https://contract.mexc.com/api/v1/contract/ticker", "https://api.gateio.ws/api/v4/spot/tickers",
    "https://api.gateio.ws/api/v4/futures/usdt/tickers", "https://api.kucoin.com/api/v1/market/allTickers", "https://api.kraken.com/0/public/Ticker"].map((u) => getJSON(u, {}, 0)), hlCtx(), kvJSON(env, "mexc:cs", {}), getJSON("https://api.upbit.com/v1/market/all", {}, 0), getJSON("https://api.bithumb.com/v1/market/all", {}, 0)]);
  const V = {}, oi = {}, fr = {}, up = [], tf = new Set((cs?.tf || []).map((x) => x.replace("_USDT", ""))), A = (x) => (Array.isArray(x) ? x : []);
  const ok = (x) => /^[A-Z0-9]{1,15}$/.test(x) && !tf.has(x) && !SC_LEV.test(x) && !SC_STABLE.test(x) && !STABLE.test(x.toLowerCase());
  const add = (x, vn, p, q, ch) => { if (p > 0 && q > 0 && ok(x)) (V[x] ||= {})[vn] = [p, q, ch]; };
  const each = (vn, L, f) => { if (L.length > 50) up.push(vn); for (const t of L) f(t); };
  each("mx", A(m), (t) => t.symbol.endsWith("USDT") && add(t.symbol.slice(0, -4), "mx", +t.lastPrice, +t.quoteVolume, +t.priceChangePercent * 100));
  if (cs?.tf) each("mxf", A(mf?.data), (t) => { if (!t.symbol.endsWith("_USDT")) return; const x = t.symbol.slice(0, -5); add(x, "mxf", +t.lastPrice, +t.amount24, +t.riseFallRate * 100); if (ok(x) && +t.holdVol > 0) { (oi[x] ||= {}).mxf = +t.holdVol; fr[x] = +t.fundingRate || 0; } });
  each("gt", A(g), (t) => t.currency_pair.endsWith("_USDT") && add(t.currency_pair.slice(0, -5), "gt", +t.last, +t.quote_volume, +t.change_percentage));
  each("gtf", A(gf), (t) => t.contract.endsWith("_USDT") && add(t.contract.slice(0, -5), "gtf", +t.last, +t.volume_24h_quote, +t.change_percentage));
  each("ku", A(ku?.data?.ticker), (t) => t.symbol.endsWith("-USDT") && add(t.symbol.slice(0, -5), "ku", +t.last, +t.volValue, +t.changeRate * 100));
  each("kr", Object.entries(kr?.result || {}), ([k, t]) => { const q = k.match(/^X(.+)ZUSD$/) || k.match(/^(.+)USD$/); if (q) add({ XBT: "BTC", XDG: "DOGE" }[q[1]] || q[1], "kr", +t.c[0], +t.v[1] * +t.p[1], (+t.c[0] / +t.o - 1) * 100); });
  if (hl?.[0]?.universe) each("hl", hl[0].universe.map((u, i) => [u.name, hl[1][i]]), ([x, c]) => { add(x, "hl", +c.markPx, +c.dayNtlVlm, (+c.markPx / +c.prevDayPx - 1) * 100); if (ok(x) && +c.openInterest * +c.markPx >= 3e5) (oi[x] ||= {}).hl = +c.openInterest; });
  const krw = (L) => A(L).filter((x) => String(x.market).startsWith("KRW-")).map((x) => x.market.slice(4));
  return { V, oi, fr, up, mexc: A(m), kr: { Upbit: krw(up1), Bithumb: krw(bt1) } };
}
// 🔥 «інтерес + гроші» від 5/10 — тип сигналу, який упіймав MAGMA. Раніше писався тихо, тепер іде в чат
async function hotStep(env, cs, now, add, loud, Mk, sigs = []) {
  let n = 0, H = null, hl = null, tk = null;
  for (const x of cs || []) {
    if (n >= 3 || x.kind !== "c" || x.sc < PRE_MED || !(x.px > 0) || x.ch24 > 20 || /^k[A-Z]/.test(x.sym)) continue;
    if (now - (SENT["hot:" + x.sym] || 0) < 3 * 864e5) continue;
    const k = await coinKlines("mxf", x.sym); if (!k) continue;
    SENT["hot:" + x.sym] = now; n++;
    H ||= await holdLoad(env); hl ||= await kvJSON(env, "hl:snap", {}); tk ||= await kvJSON(env, "cn:tk", []);
    const url = cnUrl({ sym: x.sym, vn: "mxf" }), agg = (now - (hl.ts || 0) <= 36e5 && hl.agg?.[x.sym]) || null, side = agg ? hlSide(agg) : null, anti = side === "ШОРТ";
    const D = await coinDays("mxf", x.sym), tp = realTp(D), E = { ...EXP.hot, tp };
    const F = await safeFacts(env, { sym: x.sym, vn: "mxf", p: x.px, ch: x.ch24, h1: [...tk].reverse().find((z) => now - z.ts >= 50 * 6e4)?.d[x.sym]?.[0], agg, D }, H, sigs, now);
    if (!add(`hot:${x.sym}:${now}`, null, { type: "hot", src: "mx", ref: x.sym, sym: x.sym, vn: "mxf", p0: x.px, url, sc: x.sc, why: preTags(x).slice(0, 3).join(" · "), gr: "x", sent: true, mk: Mk?.c, W: side, E }, true)) continue;
    await loud(`🔥 <b><a href="${url}">${esc(x.sym)}</a></b> ${fp(x.px)} — ${anti ? "інтерес росте, але кити проти" : `глянь сюди, ${x.sc}/10`}${anti ? "\n⚠️ <b>Кити в шорті</b> — ризик вищий, краще почекати" : ""}\n\n${preTags(x).slice(0, 4).map((z) => "• " + esc(z)).join("\n")}\n${F}${F ? "\n" : ""}\nЦіль ${fp(x.px * tp)} (${pct((tp - 1) * 100)}) · стоп ${fp(x.px * 0.9)}\nНа цілі продай третину, решту веди далі${D ? `\n<i>Ціль — за рухом самої монети за 60 днів</i>` : ""}${Mk ? "\n" + mktLine(Mk) : ""}`, { sym: x.sym, sub: `${fp(x.px)}   ${pct(x.ch24)}`, px: [...k.c, x.px], nopin: anti });
    const c = (await kvJSON(env, "cn:st", {})), T = tk.at(-1)?.d || {}, Z = Object.entries(T).filter(([y, v]) => v[1] >= CN.big && !c[y] && y !== x.sym);
    if (Z.length) { const [y, v] = Z[Math.floor(Math.random() * Z.length)], pk = await coinKlines("mxf", y); if (pk) ctlAdd([{ sym: y, vn: "mxf", p: v[0] }], "x", add, now, E); }
  }
  if (H?.dirty) await holdSave(env, H);
}

// ---- v3.9: дані про монету на картці — гаманці, кити, капа, рух, минулі сигнали. На вибір сигналів не впливають ----
// мережі GeckoTerminal за назвами CoinGecko
const GTN = { ethereum: "eth", "binance-smart-chain": "bsc", solana: "solana", base: "base", "arbitrum-one": "arbitrum", "optimistic-ethereum": "optimism", avalanche: "avax", "polygon-pos": "polygon_pos", sui: "sui-network", "the-open-network": "ton", aptos: "aptos", mantle: "mantle", linea: "linea", zksync: "zksync", ronin: "ronin", scroll: "scroll", starknet: "starknet-alpha", "sei-network": "sei-network" };
// монети з власною мережею, для яких Coin Metrics справді віддає кількість адрес (перевірено 31.12.2026)
const CMN = { BTC: "btc", ETH: "eth", XRP: "xrp", DOGE: "doge", LTC: "ltc", ADA: "ada", BCH: "bch", ETC: "etc", ALGO: "algo", AVAX: "avaxc", ICP: "icp", ZEC: "zec", DASH: "dash", XLM: "xlm" };
const CT = Object.fromEntries(Object.entries(CONTRACTS).flatMap(([n, t]) => t.split("\n").map((l) => { const i = l.indexOf(" "); return [l.slice(0, i), [n, l.slice(i + 1)]]; })));
const near = (a, b) => a > 0 && b > 0 && Math.abs(a / b - 1) <= 0.07;
// H.c[SYM] = { t, id, n: мережа, a: контракт, cap, t2 } або { t, no: 1 }; H.h[SYM] = [[час, гаманців, топ-10 %]]
async function holdLoad(env) { const o = await kvJSON(env, "hold", {}); return { c: o.c || {}, h: o.h || {}, f: o.f || {}, k: o.k || null, bad: {}, q: {}, dirty: false }; }
async function holdSave(env, H) { H.dirty = false; await env.KV.put("hold", JSON.stringify({ c: H.c, h: H.h, f: H.f, k: H.k })); }
// однакова назва ≠ та сама монета: приймаємо лише якщо ціна CoinGecko збігається з біржею
// CoinGecko часто відмовляє Cloudflare (429), тому адреси — зі списку contracts.js, а капу й звірку ціни дає GeckoTerminal
async function holdFind(env, H, sym, px, now, card) {
  if (CT[sym] || CMN[sym]) {
    const mk = (H.mk ||= (await kvJSON(env, "mk:hist", [])).at(-1)?.d || {}), v = Object.values(mk).find((v) => v[3] === sym && near(v[5], px));
    if (CMN[sym]) return { t: now, n: null, a: null, cap: v?.[1] || null };
    const [n, a] = CT[sym], c = { t: now, n, a, cap: v?.[1] || null };
    if (!card) return c;
    const q = await holdSrc(env, n, a, H, true); if (q) { H.q[sym] = q; if (q.p > 0 && Math.abs(q.p / px - 1) > 0.15) return null; /* назву зайняла інша монета */ if (q.cap > 0) c.cap = q.cap; }
    return c;
  }
  const o = H.c[sym];
  if (o && now - o.t < (o.no ? 7 : 1) * 864e5) return o.no ? null : o;
  if (o?.no) delete H.c[sym];
  let id = o?.id;
  if (!id) {
    const mk = (H.mk ||= (await kvJSON(env, "mk:hist", [])).at(-1)?.d || {});
    id = Object.entries(mk).find(([, v]) => v[3] === sym && near(v[5], px))?.[0];
    if (!id) { const j = await getJSON(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(sym)}`, {}, 3600); if (!j?.coins) return null; id = j.coins.find((c) => String(c.symbol).toUpperCase() === sym)?.id; }
  }
  const j = id ? await getJSON(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false`, {}, 300) : null;
  if (id && !j?.market_data) return o && !o.no ? o : null; // ліміт або збій — спробуємо наступного разу
  H.dirty = true;
  if (!j || !near(j.market_data.current_price?.usd, px)) { H.c[sym] = { t: now, no: 1 }; delete H.h[sym]; return null; }
  const pl = j.platforms || {}, net = GTN[j.asset_platform_id] && pl[j.asset_platform_id] ? j.asset_platform_id : null;
  return (H.c[sym] = { t: now, id, n: net ? GTN[net] : null, a: net ? pl[net] : null, cap: j.market_data.market_cap?.usd || null });
}
// власники токена: Solana — Jupiter, Ethereum і BNB Chain — Ethplorer/Binplorer, TON — TonAPI, решта — GeckoTerminal. s — джерело: приріст рахуємо лише в межах одного
// v3.10: на добу 280 запитів. Фон (n) — до 220, рівномірно впродовж дня; щонайменше 60 лишається карткам (c)
function cgLeft(env, H, card) {
  if (!env.CG_KEY || (H.bad.cg || 0) >= 2) return false;
  const t = new Date(), d = t.toISOString().slice(0, 10); if (H.k?.d !== d) H.k = { d, n: 0, c: 0 };
  const n = H.k.n, c = (H.k.c ||= 0);
  return card ? n + c < 280 : n < 8 + Math.floor((212 * (t.getUTCHours() * 60 + t.getUTCMinutes())) / 1440) && n + c < 280;
}
async function holdSrc(env, n, a, H, card) {
  const host = { solana: "jup", eth: "eth", bsc: "bsc", ton: "ton" }[n];
  // особистий безкоштовний ключ CoinGecko (10 тис. запитів на місяць): не залежить від спільних адрес Cloudflare
  if (host !== "jup" && cgLeft(env, H, card)) {
    H.k[card ? "c" : "n"]++; H.dirty = true;
    const g = (await getJSON(`https://api.coingecko.com/api/v3/onchain/networks/${n}/tokens/${encodeURIComponent(a)}/info`, { "x-cg-demo-api-key": env.CG_KEY }, 0))?.data?.attributes, q = +g?.holders?.count, t = parseFloat(g?.holders?.distribution_percentage?.top_10);
    if (q > 0) return { n: q, top: t > 0 && t <= 100 ? Math.round(t) : null, s: "gt" };
    if (!g) H.bad.cg = (H.bad.cg || 0) + 1;
  }
  if (host && (H.bad[host] || 0) < 2) {
    let q = null;
    if (host === "jup") { const j = await getJSON(`https://lite-api.jup.ag/tokens/v2/search?query=${a}`, {}, 60), t = Array.isArray(j) && j.find((x) => x.id === a); if (t?.holderCount > 0) { const ch = t.stats24h?.holderChange; q = { n: t.holderCount, p: t.usdPrice, cap: t.mcap, top: t.audit?.topHoldersPercentage > 0 ? Math.round(t.audit.topHoldersPercentage) : null, d: ch != null ? Math.round(t.holderCount - t.holderCount / (1 + ch / 100)) : null }; } }
    else if (host === "ton") { const j = await getJSON(`https://tonapi.io/v2/jettons/${a}`, {}, 60); if (j?.holders_count > 0) q = { n: j.holders_count }; }
    else { const j = await getJSON(`https://api.${host === "eth" ? "ethplorer.io" : "binplorer.com"}/getTokenInfo/${a}?apiKey=freekey`, {}, 60); if (j?.holdersCount > 0) q = { n: j.holdersCount, p: +j.price?.rate || 0, cap: +j.price?.marketCapUsd || 0 }; }
    if (q) return { top: null, ...q, s: host };
    H.bad[host] = (H.bad[host] || 0) + 1;
  }
  if ((H.bad.gt || 0) >= 2) return null; // спільна адреса вперлась у ліміт — не наполягаємо
  const g = (await getJSON(`https://api.geckoterminal.com/api/v2/networks/${n}/tokens/${encodeURIComponent(a)}/info`, {}, 300))?.data?.attributes, q = +g?.holders?.count, t = parseFloat(g?.holders?.distribution_percentage?.top_10);
  if (!(q > 0)) { H.bad.gt = (H.bad.gt || 0) + 1; return null; }
  return { n: q, top: t > 0 && t <= 100 ? Math.round(t) : null, s: "gt" };
}
async function holdOf(env, H, sym, px, now, card) {
  const c = await holdFind(env, H, sym, px, now, card), arr = H.h[sym] || [];
  if (CMN[sym] && c && !c.a) {
    const last = arr.at(-1); if (last && now - last[3] < 12 * 36e5) return c;
    const j = await getJSON(`https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=${CMN[sym]}&metrics=AdrBalCnt&frequency=1d&start_time=${new Date(now - 9 * 864e5).toISOString().slice(0, 10)}`, {}, 3600);
    const A = (j?.data || []).map((x) => [Date.parse(x.time.slice(0, 10)), +x.AdrBalCnt, null, now]).filter((x) => x[1] > 0);
    if (A.length) { H.h[sym] = A; H.dirty = true; }
  } else if (c?.a && CT[sym]) {
    const l = arr.at(-1); let q = H.q[sym]; delete H.q[sym];
    if (!q) { if (l && now - l[0] < 5.5 * 36e5) return c; q = await holdSrc(env, c.n, c.a, H, card); }
    if (q && !(q.p > 0 && Math.abs(q.p / px - 1) > 0.15)) { const z = [now, q.n, q.top, 0, q.s, q.d ?? null]; H.h[sym] = l && now - l[0] < 3 * 36e5 && l[4] === q.s ? [...arr.slice(0, -1), z] : [...arr, z].slice(-32); H.dirty = true; }
  } else if (c?.a) {
    if (arr.length && now - arr.at(-1)[0] < 5.5 * 36e5) return c;
    const a = (await getJSON(`https://api.geckoterminal.com/api/v2/networks/${c.n}/tokens/${encodeURIComponent(c.a)}/info`, {}, 300))?.data?.attributes, q = +a?.holders?.count, t = parseFloat(a?.holders?.distribution_percentage?.top_10);
    if (q > 0) { H.h[sym] = [...arr, [now, q, t > 0 && t <= 100 ? Math.round(t) : null]].slice(-32); H.dirty = true; }
  }
  return c;
}
// зміна за ~n діб: [різниця, скільки годин минуло]; без запису відповідного віку — нічого
const holdCh = (A, n) => { const z = A?.at(-1); if (!z) return null; const h = (x) => (z[0] - x[0]) / 36e5, o = A.filter((x) => (x[4] || 0) === (z[4] || 0) && (n === 1 ? h(x) >= 12 && h(x) <= 46 : Math.abs(h(x) / 24 - n) <= n * 0.25)).sort((a, b) => Math.abs(h(a) - n * 24) - Math.abs(h(b) - n * 24))[0]; return o ? [z[1] - o[1], Math.round(h(o))] : null; };
// історію збираємо наперед: щоразу кілька монет, у яких запис старший за 11 год
async function holdStep(env, H, list, now) {
  const seen = new Set(); let n = 0;
  for (const [sym, px] of list) {
    if (n >= 8) break;
    if (seen.has(sym) || !(CT[sym] || CMN[sym])) continue; seen.add(sym);
    const ho = CT[sym] && ({ solana: "jup", eth: "eth", bsc: "bsc", ton: "ton" }[CT[sym][0]] || "gt"); if (ho && (H.bad[ho] || 0) >= 2 && (ho === "jup" || !cgLeft(env, H))) continue;
    const z = H.h[sym]?.at(-1);
    if (z && now - (z[3] || z[0]) < (env.CG_KEY && CT[sym] && CT[sym][0] !== "solana" ? 22 : 11) * 36e5) continue; // за ключем — раз на добу, щоб вистачило на більше монет
    if (now - (H.f[sym] || 0) < 3 * 36e5) continue; // щойно пробували — даємо чергу іншим
    n++; H.f[sym] = now; H.dirty = true;
    await holdOf(env, H, sym, px, now);
  }
  for (const x of Object.keys(H.f)) if (now - H.f[x] > 3 * 36e5) delete H.f[x];
  for (const x of Object.keys(H.h)) if (now - (H.h[x].at(-1)[3] || H.h[x].at(-1)[0]) > 14 * 864e5) { delete H.h[x]; H.dirty = true; }
  if (H.dirty) await holdSave(env, H);
}
// денні свічки (без сьогоднішньої, ще не завершеної)
async function coinDays(vn, sym) {
  const t = Math.floor(Date.now() / 1e3); let L = null;
  if (vn === "mxf") { const j = (await getJSON(`https://contract.mexc.com/api/v1/contract/kline/${sym}_USDT?interval=Day1&start=${t - 62 * 86400}&end=${t}`, {}, 0))?.data; L = (j?.close || []).map((c, i) => [+c, +j.high?.[i]]); }
  else if (vn === "gt") { const j = await getJSON(`https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${sym}_USDT&interval=1d&limit=61`, {}, 0); L = Array.isArray(j) ? j.map((x) => [+x[2], +x[3]]) : null; }
  else if (vn === "ku") { const j = (await getJSON(`https://api.kucoin.com/api/v1/market/candles?type=1day&symbol=${sym}-USDT`, {}, 0))?.data; L = Array.isArray(j) ? j.slice(0, 61).reverse().map((x) => [+x[2], +x[3]]) : null; }
  else { const j = await getJSON(`https://api.mexc.com/api/v3/klines?symbol=${sym}USDT&interval=1d&limit=61`, {}, 0); L = Array.isArray(j) ? j.map((x) => [+x[4], +x[2]]) : null; }
  L = (L || []).slice(0, -1).filter((x) => x[0] > 0 && x[1] > 0);
  return L.length >= 7 ? L : null;
}
// реальна перша ціль: рівень, до якого монета за тиждень доходила приблизно в кожному третьому випадку
function realTp(D) {
  if (!D || D.length < 25) return 1.2;
  const m = D.slice(0, -6).map((d, i) => Math.max(...D.slice(i + 1, i + 7).map((x) => x[1])) / d[0]).sort((a, b) => a - b);
  return +Math.min(1.5, Math.max(1.12, m[Math.floor(m.length * 0.7)])).toFixed(2);
}
// як відпрацювали минулі сигнали по цій монеті (в той самий бік, один на добу, від 3 діб)
function pastOf(sigs, sym, p, dir, now) {
  const L = []; let last = 0;
  for (const g of [...(sigs || [])].sort((a, b) => a.ts - b.ts)) {
    if (g.sym !== sym || g.ctl || g.src === "gt" || g.src === "pm" || !(g.p0 > 0) || !(g.max > 0) || (g.dir < 0) !== (dir < 0) || now - g.ts < 3 * 864e5 || g.ts - last < 864e5) continue;
    if (g.p0 / p > 10 || p / g.p0 > 10) continue; // інша монета з такою самою назвою
    last = g.ts; L.push((dir < 0 ? 1 - g.min / g.p0 : g.max / g.p0 - 1) * 100);
  }
  return L.length ? { n: L.length, hit: L.filter((x) => x >= 20).length, best: Math.max(...L) } : null;
}
const nFull = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} млн` : String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, " "));
const sgn = (n) => (n > 0 ? "+" : n < 0 ? "−" : "") + nFull(Math.abs(n));
async function coinFacts(env, r, H, sigs, now) {
  const [D, c] = await Promise.all([r.D !== undefined ? r.D : coinDays(r.vn, r.sym), holdOf(env, H, r.sym, r.p, now, true)]), A = H.h[r.sym], z = A?.at(-1), out = [];
  if (r.bp > 0) out.push(`🛒 Покупці: ${Math.round(r.bp * 100)}% обсягу за 6 год`);
  if (r.agg && r.agg.nL + r.agg.nS > 0) out.push(`🐳 Кити: ${r.agg.nL} лонг ${usd(r.agg.L)} · ${r.agg.nS} шорт ${usd(r.agg.S)}`);
  if (z && now - (z[3] || z[0]) < 36 * 36e5) { const d = holdCh(A, 1) || (z[5] != null ? [z[5], 24] : null), w = holdCh(A, 7); out.push(`👛 Гаманців: ${nFull(z[1])}${d ? ` · ${sgn(d[0])} за ${d[1] >= 18 && d[1] <= 30 ? "добу" : d[1] + " год"}` : ""}${w ? ` · ${sgn(w[0])} за тиждень` : ""}`); }
  const t = z && now - z[0] < 7 * 864e5 ? z[2] : null;
  if (c?.cap || t) out.push(`💰 ${[c?.cap ? `Капа ${usd(c.cap)}` : null, t ? `топ-10 гаманців ${t}%` : null].filter(Boolean).join(" · ")}`);
  out.push(`⏱ ${[r.h1 > 0 ? `1 год ${pct((r.p / r.h1 - 1) * 100)}` : null, `24 год ${pct(r.ch)}`, D ? `7 днів ${pct((r.p / D.at(-7)[0] - 1) * 100)}` : null].filter(Boolean).join(" · ")}`);
  const P = pastOf(sigs, r.sym, r.p, r.dir, now);
  if (P) out.push(`🧾 Минулі сигнали: ${P.n} · до ${r.dir < 0 ? "−" : "+"}20% дійшли ${P.hit} · найкращий ${r.dir < 0 ? "−" : "+"}${Math.max(0, Math.round(P.best))}%`);
  return out.join("\n");
}
// збій джерела не має зупинити сигнал
const safeFacts = async (...a) => { try { return await coinFacts(...a); } catch (e) { console.log("facts", String(e).slice(0, 160)); return ""; } };
// 🏦 DefiLlama: гроші в протоколах (раз на 3 год; файл великий — читаємо потоком, не тримаючи в пам'яті)
async function tvlStep(env, now) {
  if (++SUB > SUB_MAX) return;
  const r = await fetch("https://api.llama.fi/protocols", { signal: AbortSignal.timeout(40000), headers: UA });
  if (!r.ok || !r.body) return;
  const T = {}, take = (c) => {
    const f = (re) => c.match(re)?.[1], x = f(/"symbol":"([^"]{1,15})"/)?.toUpperCase(), tvl = +f(/"tvl":([\d.e+]+)/), d1 = f(/"change_1d":(-?[\d.e+-]+)/), d7 = f(/"change_7d":(-?[\d.e+-]+)/);
    if (!x || x === "-" || !(tvl >= 1e6) || d1 == null || d7 == null || /"category":"(CEX|Chain|Bridge|Canonical Bridge|Liquid Staking|Liquid Restaking|RWA|Stablecoin Issuer)"/.test(c)) return;
    const o = (T[x] ||= [0, 0, 0]); o[0] += tvl; o[1] += tvl * +d1; o[2] += tvl * +d7;
  };
  const rd = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = "";
  for (;;) { const { done, value } = await rd.read(); if (done) break; buf += value; let i; while ((i = buf.indexOf('{"id":"', 7)) > 0) { take(buf.slice(0, i)); buf = buf.slice(i); } if (buf.length > 3e6) buf = ""; }
  take(buf);
  const L = Object.entries(T).filter(([, o]) => o[0] >= 1e7).map(([x, o]) => [x, Math.round(o[0]), +(o[1] / o[0]).toFixed(1), +(o[2] / o[0]).toFixed(1)]);
  if (L.length < 30) return;
  // зміну рахуємо відносно ринку: якщо виросла ціна ETH, гроші «зростають» у всіх
  const m1 = median(L.map((x) => x[2])), m7 = median(L.map((x) => x[3]));
  await env.KV.put("ll:tvl", JSON.stringify({ ts: now, m1, m7, t: Object.fromEntries(L.map(([x, t, a, b]) => [x, [t, +(a - m1).toFixed(1), +(b - m7).toFixed(1)]])) }));
}
// Coinalyze: відкриті позиції Binance і Bybit для кандидатів (ліміт 40 монет-запитів на хвилину)
async function bigOI(env, syms, now, vol = {}) {
  if (!env.COINALYZE_KEY || !syms.length) return {};
  const h = { api_key: env.COINALYZE_KEY };
  let C = await kvJSON(env, "cz:mk", null);
  if (!C || now - C.ts > 3 * 864e5) {
    const [ex, mk] = await Promise.all([getJSON("https://api.coinalyze.net/v1/exchanges", h, 0), getJSON("https://api.coinalyze.net/v1/future-markets", h, 0)]);
    if (!Array.isArray(ex) || !Array.isArray(mk)) return {};
    const code = (n) => ex.find((e) => String(e.name).toLowerCase().startsWith(n))?.code, bi = code("binance"), by = code("bybit"), M = {};
    for (const x of mk) if (x.is_perpetual !== false && x.quote_asset === "USDT" && (x.exchange === bi || x.exchange === by)) (M[String(x.base_asset).toUpperCase()] ||= {})[x.exchange === bi ? "Binance" : "Bybit"] ||= x.symbol;
    if (Object.keys(M).length < 50) return {};
    C = { ts: now, m: M }; await env.KV.put("cz:mk", JSON.stringify(C));
  }
  // обсяг і покупці на Binance (або Bybit): 1 запит на монету
  const VQ = syms.slice(0, 12).map((x) => [C.m[x]?.Binance || C.m[x]?.Bybit, x]).filter((q) => q[0]), t1 = Math.floor(now / 1e3), av = (a) => sumA(a) / (a.length || 1);
  if (VQ.length) for (const r of await getJSON(`https://api.coinalyze.net/v1/ohlcv-history?symbols=${VQ.map((q) => q[0]).join(",")}&interval=1hour&from=${t1 - 56 * 3600}&to=${t1}`, h, 0) || []) {
    const q = VQ.find((z) => z[0] === r.symbol), H = (r.history || []).slice(0, -1); if (!q || H.length < 30) continue;
    const a = H.map((z) => +z.v || 0), b = H.map((z) => +z.bv || 0), base = av(a.slice(0, -6)), sh = (n, m) => sumA(b.slice(n, m)) / (sumA(a.slice(n, m)) || 1);
    if (base > 0) vol[q[1]] = { v6: av(a.slice(-6)) / base, bp: sumA(b) > 0 ? sh(-6) : null, bs: sumA(b) > 0 ? sh(-6) - sh(0, -6) : null };
  }
  const Q = []; for (const x of syms.slice(0, 12)) for (const [e, y] of Object.entries(C.m[x] || {})) Q.push([y, x, e]);
  const out = {}, t = Math.floor(now / 1e3);
  for (let i = 0; i < Math.min(Q.length, 24); i += 18) {
    const part = Q.slice(i, Math.min(i + 18, 24)), J = await getJSON(`https://api.coinalyze.net/v1/open-interest-history?symbols=${part.map((q) => q[0]).join(",")}&interval=1hour&from=${t - 8 * 3600}&to=${t}`, h, 0);
    for (const r of Array.isArray(J) ? J : []) { const q = part.find((z) => z[0] === r.symbol), H = r.history || []; if (!q || H.length < 6) continue; const c = H.at(-1).c, at = (n) => H[Math.max(0, H.length - 1 - n)].c; if (c > 0 && at(6) > 0) (out[q[1]] ||= {})[q[2]] = [(c / at(6) - 1) * 100, (c / at(2) - 1) * 100]; }
  }
  return out;
}
async function coinStep(env, s, sigs, now, add, loud, out) {
  const [M, pre, hl, mk, known, oh, tvl] = await Promise.all([coinMarkets(env), kvJSON(env, "pre", {}), kvJSON(env, "hl:snap", {}), kvJSON(env, "mk:hist", []), kvJSON(env, "mx:syms", null), kvJSON(env, "cn:oi", []), kvJSON(env, "ll:tvl", null)]);
  const [cz, tk, prevSt, krk] = await Promise.all([kvJSON(env, "cz:mk", null), kvJSON(env, "cn:tk", []), kvJSON(env, "cn:st", {}), kvJSON(env, "kr:syms", null)]);
  const U = [];
  for (const [x, o] of Object.entries(M.V)) {
    // однакова назва ≠ та сама монета: рахуємо лише біржі, де ціна збігається (±3%)
    const E = Object.entries(o).sort((a, b) => b[1][1] - a[1][1]), p0 = E[0][1][0], same = E.filter(([, v]) => Math.abs(v[0] / p0 - 1) <= 0.03), tot = sumA(same.map(([, v]) => v[1]));
    if (tot < CN.tot) continue;
    const ks = same.filter(([n]) => KV_SRC.includes(n)); if (!ks.length) continue;
    const [vn, v] = ks[0];
    U.push({ sym: x, vn, vn2: ks.find(([n, z]) => VN[n].slice(0, 4) !== VN[vn].slice(0, 4) && z[1] >= 1.5e5)?.[0] || null, p: v[0], ch: v[2], vol: tot, ex: same.length, small: tot < CN.big && !cz?.m?.[x], fut: same.some(([n]) => n === "mxf" || n === "hl") });
  }
  const L = U.sort((a, b) => b.vol - a.vol).slice(0, CN.top), inU = new Map(L.map((u) => [u.sym, u]));
  const Mk = marketNow(L.filter((u) => !u.small), M.fr, now - (hl.ts || 0) <= 36e5 ? hl : null);
  // 📅 лістинги за корейські вони: Upbit і Bithumb
  if (M.kr.Upbit.length > 50 || M.kr.Bithumb.length > 50) {
    const K = krk || {};
    for (const [ex, C] of Object.entries(M.kr)) { if (C.length < 50) continue; if (K[ex]) for (const x of C) if (!K[ex].includes(x)) { const u = inU.get(x); if (add(`kr:${ex}:${x}`, null, { type: "cn_e", src: "mx", ref: x, sym: x, vn: u?.vn || "mx", p0: u?.p || 0, url: u ? cnUrl(u) : null }, true)) await loud(`📅 <b>${esc(x)}</b>${u ? " " + fp(u.p) : ""} — новий лістинг на ${ex} (Корея)\nТакі новини часто різко рухають ціну. Це новина, а не сигнал на вхід`, u ? { sym: x, sub: `${ex} · ${fp(u.p)}`, px: (await coinKlines(u.vn, x))?.c } : null); } K[ex] = C; }
    await env.KV.put("kr:syms", JSON.stringify(K));
  }
  // 🆕 нові монети на MEXC
  if (M.mexc.length > 500) {
    const K = known || {};
    for (const t of M.mexc) if (t.symbol.endsWith("USDT")) K[t.symbol.slice(0, -4)] ??= known ? now : 0;
    for (const [x, t0] of Object.entries(K)) if (t0 && now - t0 < 864e5 && inU.has(x)) { const u = inU.get(x); add(`cn:n:${x}`, `🆕 ${x}`, { type: "cn_n", src: "mx", ref: x, sym: x, vn: u.vn, p0: u.p, url: cnUrl(u) }); }
    await env.KV.put("mx:syms", JSON.stringify(K));
  }
  // позиції в монетах: зараз проти ~6 і ~2 год тому на кожній біржі окремо, далі медіана
  const at = (h) => { let b = null; for (const x of oh) if (now - x.ts >= h * 36e5 * 0.85 && (!b || x.ts > b.ts)) b = x; return b; }, o6 = at(6) || (oh[0] && now - oh[0].ts >= 3 * 36e5 ? oh[0] : null), o2 = at(2);
  const oiCh = (x, o) => { const a = M.oi[x], b = o?.d[x]; if (!a || !b) return null; const r = Object.keys(a).filter((k) => b[k] > 0).map((k) => (a[k] / b[k] - 1) * 100); return r.length ? median(r) : null; };
  if (!oh.length || now - oh.at(-1).ts >= 25 * 6e4) { const d = {}; for (const u of L) if (M.oi[u.sym]) d[u.sym] = M.oi[u.sym]; await env.KV.put("cn:oi", JSON.stringify([...oh, { ts: now, d }].slice(-15))); }
  const P = Object.fromEntries((now - (pre.cts || 0) <= 36e5 ? pre.c || [] : []).map((x) => [x.sym, x])), mcap = {};
  for (const v of Object.values(mk.at(-1)?.d || {})) mcap[v[3]] ??= v[1];
  const hf = now - (hl.ts || 0) <= 36e5, opens = {};
  const shorts = {};
  for (const e of hl.ev || []) ((e.s === "ЛОНГ" ? opens : shorts)[e.c] ||= new Set()).add(e.a);
  const calc = (u) => coinCalc({ k: u.k, p: u.p, ch: u.ch, oi6: u.oi6, oi2: u.oi2, I: !!u.news, W: u.W, D: !!u.tvl, v2: u.v2 ?? null });
  const run = async (list, size, pause) => { for (let i = 0; i < list.length; i += size) { const part = list.slice(i, i + size), R = await Promise.all(part.map((u) => coinKlines(u.vn, u.sym))); R.forEach((k, n) => { part[n].k = k; }); if (pause) await new Promise((ok) => setTimeout(ok, pause)); } };
// усі ціни й обсяги — щоразу; свічки: де щось змінилося за годину + третина решти по черзі (повне коло — 30 хв)
  const h1 = [...tk].reverse().find((x) => now - x.ts >= 50 * 6e4) || tk[0], slot = Math.floor(now / 6e5) % 3;
  await env.KV.put("cn:tk", JSON.stringify([...tk, { ts: now, d: Object.fromEntries(L.map((u) => [u.sym, [+u.p.toPrecision(6), Math.round(u.vol)]])) }].slice(-7)));
  const hot = (u) => { const o = h1?.d[u.sym]; return (o && (Math.abs(u.p / o[0] - 1) >= 0.02 || u.vol / o[1] >= 1.06)) || Math.abs(oiCh(u.sym, o2) || 0) >= 5 || P[u.sym]?.I >= 1 || prevSt[u.sym]; };
  const D0 = L.filter(hot), D1 = L.filter((u, i) => !D0.includes(u) && i % 3 === slot), deep = [...D0.slice(0, 160), ...D1].slice(0, CN.deep);
  await Promise.all([run(deep.filter((u) => u.vn === "mx" || u.vn === "mxf"), 6, 700), run(deep.filter((u) => u.vn === "gt"), 4, 900), run(deep.filter((u) => u.vn === "ku"), 5, 500)]);
  for (const u of deep) {
    const x = P[u.sym], agg = hf && hl.agg?.[u.sym], sd = agg ? hlSide(agg) : null, t = tvl && now - tvl.ts < 7 * 36e5 && tvl.t[u.sym];
    u.fund = M.fr[u.sym] ?? null;
    u.W = sd === "ШОРТ" || (shorts[u.sym]?.size || 0) >= 2 ? "ШОРТ" : sd === "ЛОНГ" || (opens[u.sym]?.size || 0) >= 2 ? "ЛОНГ" : null;
    u.news = x?.I >= 1 ? x.why.map(shortWhy).slice(0, 2).join(", ") : null; u.cap = mcap[u.sym] || null;
    u.tvl = t && (t[1] >= 5 || t[2] >= 15) ? (t[1] >= 5 ? t[1] : t[2]) : null;
    u.oi6 = oiCh(u.sym, o6); u.oi2 = oiCh(u.sym, o2);
    u.agg = agg || null; u.h1 = h1?.d[u.sym]?.[0] || null;
    u.r = u.k ? calc(u) : null;
  }
  // кандидати: перевірка обсягу на другій біржі й позицій на Binance/Bybit
  const pow = (u) => u.r.S.length * 10 + Math.min(9, u.r.v6) + ({ r: 9, g: 10 }[u.r.st] || 0) + (u.W === "ШОРТ" && u.r.move < 0 ? 8 : 0) - (u.small ? 6 : 0), cand = deep.filter((u) => u.r && (u.r.st || u.r.S.length || (u.W === "ШОРТ" && u.r.move < 0) || (u.oi6 >= 5 && u.r.move < -0.01)) && u.r.g <= 0.5).sort((a, b) => pow(b) - pow(a)).slice(0, 18);
  const cv = {}, big = await bigOI(env, cand.map((u) => u.sym), now, cv);
  for (let i = 0; i < cand.length; i += 6) await Promise.all(cand.slice(i, i + 6).map(async (u) => { const b = cv[u.sym]; if (b) { u.v2 = b.v6; u.bs = b.bs; u.bp = b.bp; u.vb = true; } else if (u.vn2) u.v2 = v6Of(await coinKlines(u.vn2, u.sym)); }));
  for (const u of cand) { const b = Object.values(big[u.sym] || {}); if (b.length) { u.big = Object.keys(big[u.sym]); u.oi6 = sumA(b.map((x) => x[0])) / b.length; u.oi2 = sumA(b.map((x) => x[1])) / b.length; } u.r = calc(u); }
  for (const u of deep) if (u.r && !u.r.st && !u.small && u.fut) { const S = shortCalc({ r: u.r, ch: u.ch, oi6: u.oi6, W: u.W, bs: u.bs, fund: u.fund, M: Mk }); if (S) { u.r = { ...u.r, st: "s", S, weak: S }; } }
  const res = deep.filter((u) => u.r?.st).map((u) => ({ ...u, ...u.r, px: [...u.k.c, u.p], k: null, r: null, Mk })).sort((a, b) => b.S.length - a.S.length || (b.v6 + (b.oi6 || 0) / 20) - (a.v6 + (a.oi6 || 0) / 20));
// для мініаппу: свіжі висновки + попередні (до 35 хв) по монетах, до яких черга ще не дійшла
  const St = {}, seenNow = new Set(deep.map((u) => u.sym));
  for (const [x, v] of Object.entries(prevSt)) if (!seenNow.has(x) && inU.has(x) && now - v.t <= 35 * 6e4) St[x] = { ...v, p: inU.get(x).p, ch: +inU.get(x).ch.toFixed(1) };
  for (const r of res) St[r.sym] = { sym: r.sym, st: r.st, p: r.p, ch: +r.ch.toFixed(1), v: +(r.st === "r" ? r.v3 : r.v6).toFixed(1), oi: r.oi6 == null ? null : Math.round(r.oi6), W: r.W, n: r.S.length, why: cnWhy(r), url: cnUrl(r), small: r.small, t: now };
  await env.KV.put("cn:st", JSON.stringify(St));
  await env.KV.put("cn:last", JSON.stringify({ ts: now, n: L.length, deep: deep.length, mkt: Mk, ex: [...new Set([...M.up.map((x) => VN[x]).filter((x) => !/ф'юч/.test(x)), ...(Object.keys(big).length || Object.keys(cv).length ? ["Binance", "Bybit"] : [])])], cz: Object.keys(big).length, tvl: tvl ? Object.keys(tvl.t).length : 0, list: Object.values(St).sort((a, b) => (a.small ? 1 : 0) - (b.small ? 1 : 0) || b.n - a.n || b.v - a.v).slice(0, 90) }));
  const H = await holdLoad(env);
  const cnt = { y: 0, g: 0, r: 0, w: 0, s: 0 }, rank = { y: 1, x: 1, g: 2, w: 2, r: 3, s: 4 }, pool = deep.filter((u) => !u.small && u.k && !res.some((r) => r.sym === u.sym));
  for (const r of res) {
    const c = r.st === "x" ? "w" : r.st;
    if (cnt[c] >= CN.max[c]) continue;
    // повтор за добу — лише якщо стадія стала сильнішою
    if (r.small) continue; // мала ліквідність — лише в мініаппі
    if ((r.st === "s" ? [4] : [1, 2, 3]).some((l) => l >= rank[r.st] && now - (SENT[`cn${l}:${r.sym}`] || 0) < 864e5)) continue;
    cnt[c]++;
    const lv = r.st === "g" || r.st === "r" || r.st === "s";
    if (lv) r.F = await safeFacts(env, { ...r, dir: r.st === "s" ? -1 : 1 }, H, sigs, now);
    const txt = cnText(r);
    const sig = { type: "cn_" + c, src: "mx", ref: r.sym, sym: r.sym, vn: r.vn, p0: r.p, url: cnUrl(r), n: r.S.length, S: r.st === "s" ? String(r.S.length) : r.S.join(""), v6: +r.v6.toFixed(2), v3: +r.v3.toFixed(2), v2: r.v2 == null ? null : +r.v2.toFixed(2), oi6: r.oi6 == null ? null : +r.oi6.toFixed(1), big: r.big?.length || 0, tvl: r.tvl, fund: r.fund, bs: r.bs ?? null, mk: Mk?.c, ...(r.st === "s" ? { dir: -1 } : {}), g0: +(r.g * 100).toFixed(1), why: cnWhy(r), ...(lv ? { gr: r.st, sent: true } : {}) };
    if (!add(`cn:${r.st}:${r.sym}:${now}`, lv ? null : txt, sig, lv)) continue;
    SENT[`cn${rank[r.st]}:${r.sym}`] = now;
    if (lv) {
      await loud(txt, { sym: r.sym, sub: `${fp(r.p)}   ${pct(r.ch)}`, px: r.px });
      ctlAdd(pool, r.st, add, now);
    }
  }
  await holdStep(env, H, [...Object.values(St).filter((x) => !x.small).sort((a, b) => b.n - a.n), ...L.filter((u) => P[u.sym]?.I >= 1), ...L.filter((u) => !u.small)].map((u) => [u.sym, u.p]), now);
}
// ⚖️ випадкова монета в той самий момент: без неї не видно, чи сигнал кращий за ринок
function ctlAdd(pool, gr, add, now, E0) {
  if (!pool.length) return;
  const u = pool[Math.floor(Math.random() * pool.length)], E = { g: EXP.cn_g, r: EXP.cn_r, s: EXP.cn_s, x: E0 || EXP.hot }[gr];
  add(`ctl:${gr}:${u.sym}:${now}`, null, { type: "ctl", src: "mx", ref: u.sym, sym: u.sym, vn: u.vn, p0: u.p, ctl: gr, E, ...(gr === "s" ? { dir: -1 } : {}) }, true);
}
const cnUrl = (u) => ({ ku: `https://www.tradingview.com/chart/?symbol=KUCOIN:${u.sym}USDT`, mxf: `https://www.tradingview.com/chart/?symbol=MEXC:${u.sym}USDT.P`, mx: `https://www.tradingview.com/chart/?symbol=MEXC:${u.sym}USDT`, gt: `https://www.tradingview.com/chart/?symbol=GATE:${u.sym}USDT` })[u.vn] || `https://www.mexc.com/exchange/${u.sym}_USDT`;
// одне речення «чому»
function cnWhy(r) {
  if (r.weak) return r.weak.join(" · ");
  const v = r.st === "r" || r.st === "w" || r.st === "x" ? r.v3 : r.v6;
  return [r.S.includes("V") || v >= 1.5 ? `обсяг ×${v.toFixed(1)}${r.v2 >= 1.2 ? (r.vb ? " (і на Binance)" : " на 2 біржах") : ""}` : null, r.oi6 != null && Math.abs(r.oi6) >= 3 ? `позиції ${pct(r.oi6)}${r.big?.length ? ` (${r.big.join(", ")})` : ""}` : null,
    r.tvl ? `гроші в протоколі ${pct(r.tvl)}` : null, r.W ? `кити ${r.W}` : null, r.news].filter(Boolean).join(" · ") || "без явних ознак";
}
// ті самі ознаки, що й у cnWhy, але кожна з нового рядка; кити — окремим рядком у даних про монету
const cnRows = (r) => "\n" + cnWhy(r).split(" · ").filter((x) => !(r.agg && /^кити /.test(x))).map((x) => `${/^обсяг/.test(x) ? "📊" : /^позиції/.test(x) ? "📈" : /^гроші/.test(x) ? "🏦" : /^кити/.test(x) ? "🐳" : "•"} ${esc(x[0].toUpperCase() + x.slice(1))}`).join("\n");
function cnText(r) {
  const nm = `<b><a href="${cnUrl(r)}">${esc(r.sym)}</a></b> ${fp(r.p)}`, plan = `Ціль ${fp(r.p * 1.2)} · стоп ${fp(r.p * 0.9)}${r.fund >= 0.0005 ? "\n💸 Фандинг високий: ф'ючерси перегріті" : ""}${r.Mk ? "\n" + mktLine(r.Mk) : ""}`;
  const why = r.F ? cnRows(r) : esc(cnWhy(r)), F = r.F ? "\n" + r.F + "\n" : "";
  if (r.st === "s") return `🔻 ${nm} — слабне, можливий шорт 🧪\n${why}${F}\nЦіль ${fp(r.p * 0.85)} · стоп ${fp(r.p * 1.1)}${r.Mk ? "\n" + mktLine(r.Mk) : ""}`;
  if (r.st === "g") return `🟢 ${nm} — стоїть, але набирають 🧪\n${why}${F}\n${plan}`;
  if (r.st === "r") return `🚀 ${nm} — ${r.late ? `вже ${pct(r.g * 100)}, рух ще набирає` : `почався рух ${pct(r.g * 100)}`} 🧪\n${why}${F}\n${plan}`;
  if (r.st === "w") return `🟡 ${nm} ${pct(r.g * 100)} — дивись, що за монета\n${esc(cnWhy(r))}`;
  if (r.st === "x") return `🟡 ${nm} ${pct(r.g * 100)} — рух слабшає, не заходити`;
  return `🟡 ${nm} — накопичення, 1 ознака`;
}
async function coinView(env) {
  const o = await kvJSON(env, "cn:last", null);
  if (!o) return "🎯 Монети ще рахуються — з'являться за 10 хв.";
  const A = [["s", "🔻 Слабнуть, можливий шорт"], ["g", "🟢 Ще стоять, але набирають"], ["r", "🚀 Почався рух"], ["y", "🟡 Накопичення, 1 ознака"], ["w", "🟡 Вже +30–50%, дивись сам"]];
  return `🎯 <b>Монети зараз</b> · ${ago(o.ts)}\nПеревірено ${o.n} монет на ${(o.ex || []).length || 1} біржах\n${LINE}\n` + A.map(([k, t]) => { const L = o.list.filter((x) => x.st === k); return `<b>${t}</b>\n` + (L.length ? L.slice(0, 6).map((x) => `• <a href="${esc(x.url)}">${esc(x.sym)}</a> ${pct(x.ch)} · ${esc(x.why || "")}`).join("\n") : "    — зараз немає"); }).join(`\n${LINE}\n`);
}

// ---- v3.3: 🎯 ФІКСУЙ і 🔴 ВИХОДЬ — лише по сигналах 🟢/🚀, які справді надіслано; рахуємо від ціни в тому сигналі ----
const GR = { y: "🟡 Спостерігай", g: "🟢 Стоїть, але набирають", r: "🚀 Почався рух", x: "🔥 Шанс на ікс", s: "🔻 Шорт" };
const LOUD_TYPES = new Set(["hot", "cn_s", "rocket", "smart", "wl", "pumpq", "cn_g", "cn_r"]);
// sl/tp/tr — частки від ціни входу (tr — від піку), h — скільки годин чекаємо першу ціль
const EXP = { hot: { sl: 0.9, tp: 1.5, tr: 0.75, h: 160, part: 0.34 }, xmeme: { sl: 0.7, tp: 1.5, tr: 0.65, h: 48, part: 0.34 }, cn_s: { sl: 0.9, tp: 1.15, tr: 0.92, h: 72 }, cn_g: { sl: 0.9, tp: 1.2, tr: 0.85, h: 160 }, cn_r: { sl: 0.9, tp: 1.2, tr: 0.85, h: 72 }, rocket: { sl: 0.7, tp: 2, tr: 0.6, h: 24 }, smart: { sl: 0.7, tp: 2, tr: 0.6, h: 24 }, hid: { sl: 0.7, tp: 2, tr: 0.6, h: 48 },
  wl: { sl: 0.9, tp: 1.2, tr: 0.85, h: 160 }, pumpq: { sl: 0.85, tp: 1.3, tr: 0.75, h: 72 }, hidf: { sl: 0.9, tp: 1.15, tr: 0.9, h: 72 } };
function expOf(s, type) {
  if (EXP[type]) return EXP[type];
  const r = pfRule(s, type) || { tp: 50, sl: 30, t: 24 }; // той самий план, що й у картці сигналу
  return { sl: 1 - (r.sl || 30) / 100, tp: 1 + r.tp / 100, tr: r.tp >= 40 ? 0.7 : 0.94, h: r.t };
}
// результат угоди у %: частини, продані на 🎯, + решта за ціною виходу, мінус витрати
// для шорту x рахуємо дзеркально: ціна −10% → x = 1.10
const rel = (g, p) => (g.dir < 0 ? 2 - p / g.p0 : p / g.p0);
const tradeRes = (g, x) => { let rem = 1, sum = 0; for (const [f, v] of g.sold || []) { sum += f * v; rem -= f; } return (sum + rem * x - 1) * 100 - COST(g); };
async function trackStep(env, s, sigs, now, pxNow, loud) {
  // на монету — повідомлення лише від найновішого сигналу; старіші дораховуємо тихо, для статистики
  const act = sigs.filter((g) => (g.sent || g.ctl) && g.E && !g.exitSent && g.p0 > 0), top = new Map();
  for (const g of act) { if (!g.sent) continue; const k = coinKey(g), t = top.get(k); if (!t || g.ts > t.ts) top.set(k, g); }
  for (const g of act) {
    if (now - g.ts > (Math.max(g.E.h, 72) + 24) * 36e5) { g.exitSent = true; continue; } // ціни давно немає — закриваємо без результату
    if (!(g.last > 0) || !(g.lt === now || g.rug || g.exitWhy)) continue;
    const E = g.E, v = pxNow[g.src + ":" + g.ref] || {}, x = rel(g, g.last), mx = Math.max(1, rel(g, (g.dir < 0 ? g.min : g.max) || g.p0)), age = (now - g.ts) / 36e5, say = top.get(coinKey(g)) === g;
    const name = `<a href="${esc(g.url || "")}">${esc(g.sym)}</a>`;
    let why = null;
    // ліквідність порівнюємо лише за Jupiter і двічі поспіль: запасне джерело бачить тільки частину пулів
    if (g.src === "gt" && g.liq && v.src === "jup" && v.liq != null) g.lowL = v.liq < g.liq * 0.5 ? (g.lowL || 0) + 1 : 0;
    if (g.src === "gt" && (g.rug || g.lowL >= 2)) why = "зникає ліквідність — схоже на руг";
    else if (g.exitWhy) why = g.exitWhy;
    else if (x <= E.sl) why = `спрацював стоп ${pct((E.sl - 1) * 100)}`;
    else if (g.half && x <= 1) why = "повернувся до ціни входу";
    else if (g.half && x <= mx * E.tr) why = `впав на ${Math.round((1 - x / mx) * 100)}% від піку`;
    else if (age >= (g.half ? Math.max(E.h, 72) : E.h)) why = g.half ? "час вийшов" : `за ${E.h} год не дійшов до цілі`;
    if (why) {
      g.exitSent = true; g.res = +tradeRes(g, x).toFixed(1); g.resT = now;
      if (say) await loud(`🔴 <b>ВИХОДЬ: ${name}</b> — ${why}\n📊 <b>Результат ${pct(g.res)}</b> з витратами${g.half ? " і закритою частиною" : ""}\n${g.dir < 0 ? "Шорт" : "Вхід"} ${fp(g.p0)} → зараз ${fp(g.last)} · сигнал ${agoTxt(now - g.ts)}`, { k: "exit", g, sub: `Результат ${pct(g.res)}` });
      continue;
    }
    const lv = !g.half ? (x >= E.tp ? Math.max(E.tp, ...FW_LV.filter((L) => x >= L)) : 0) : FW_LV.filter((L) => x >= L).pop() || 0;
    if (lv && lv > (g.lvE || 0)) {
      const rem = 1 - (g.sold || []).reduce((a, [f]) => a + f, 0), first = !g.half;
      const fr = first && E.part ? E.part : 0.5; (g.sold ||= []).push([rem * fr, x]); g.half = true; g.lvE = lv;
      const stop = first ? g.p0 : g.dir < 0 ? g.p0 * (2 - Math.max(1, mx * E.tr)) : g.p0 * Math.max(1, mx * E.tr);
      if (say && s.followAlerts) await loud(`🎯 <b>ФІКСУЙ: ${name} ${x >= 1.95 ? fx(x) : pct((x - 1) * 100)}</b>\n${g.dir < 0 ? "Закрий" : "Продай"} ${first ? (E.part ? "третину" : "половину") : "половину того, що лишилось"} · стоп на решту ${fp(stop)}\n${g.dir < 0 ? "Шорт" : "Вхід"} ${fp(g.p0)} → зараз ${fp(g.last)} · сигнал ${agoTxt(now - g.ts)}`, { k: "take", g, sub: x >= 1.95 ? fx(x) : pct((x - 1) * 100) });
    }
  }
}
// статистика лише по надісланих сигналах (від v3.3)
const isMeme = (g) => g.src === "gt" || g.src === "be";
function gradeStats(sigs, memes = false) {
  const S = sigs.filter((g) => g.sent && g.v33 && isMeme(g) === memes);
  const C = sigs.filter((g) => g.ctl && isMeme(g) === memes && g.res != null);
  return ["x", "r", "g", "s", "y"].map((k) => {
    const L = S.filter((g) => g.gr === k), D = (k === "y" ? L.map((g) => chgOf(g, g.p1)) : L.map((g) => g.res)).filter((v) => v != null);
    return { k, t: GR[k], n: L.length, done: D.length, open: L.filter((g) => (k === "y" ? g.p1 == null && Date.now() - g.ts < 30 * 36e5 : !g.exitSent)).length, win: D.length ? Math.round(share(D, (v) => v > 0)) : null, avg: mean(D), med: median(D), rnd: ((a) => (a.length ? mean(a) : null))(C.filter((g) => g.ctl === k).map((g) => g.res)), best: D.length ? Math.max(...D) : null, worst: D.length ? Math.min(...D) : null };
  });
}
// v3.10: нові сигнали (монети з 🟢/🚀/🔥/🔻) рахуємо окремо від старих типів і мемкоїнів
const isNew = (g) => !isMeme(g) && (/^cn_/.test(g.type) || g.type === "hot");
const isAct = (g) => g.sent && g.v33 && ["g", "r", "x", "s"].includes(g.gr);
const nowCh = (g) => g.res ?? (g.last > 0 ? (rel(g, g.last) - 1) * 100 : null);
const newOnly = (sigs) => sigs.filter((g) => !g.sent || isNew(g));
function sumStats(sigs) {
  const A = sigs.filter(isAct), f = (L) => { const D = L.map((g) => g.res).filter((v) => v != null), O = L.filter((g) => !g.exitSent).map(nowCh).filter((v) => v != null); return { sent: L.length, n: D.length, win: D.filter((v) => v > 0).length, avg: D.length ? mean(D) : null, open: O.length, up: O.filter((v) => v > 0).length, oavg: O.length ? mean(O) : null }; };
  const N = A.filter(isNew), all = (L) => { const v = L.map(nowCh).filter((x) => x != null); return v.length ? mean(v) : null; };
  return { new: f(N), old: f(A.filter((g) => !isNew(g))), all: all(N), rnd: all(sigs.filter((g) => g.ctl)) };
}
function dayText(sigs, now) {
  const S = sumStats(sigs), A = sigs.filter(isAct), N = A.filter(isNew), day = (t) => t && now - t < 864e5, sent = N.filter((g) => day(g.ts)), done = N.filter((g) => g.res != null && day(g.resT)).sort((a, b) => b.res - a.res), old = A.filter((g) => !isNew(g) && g.res != null && day(g.resT));
  const open = N.filter((g) => !g.exitSent && g.last > 0).sort((a, b) => nowCh(b) - nowCh(a)), nm = (g) => `${GR[g.gr].split(" ")[0]} <a href="${esc(g.url || "")}">${esc(g.sym)}</a>`, p1 = (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${Math.abs(v) < 10 ? v.toFixed(1) : Math.round(v)}%`), win = done.filter((g) => g.res > 0).length, [y, m, d] = etNow(now).day.split("-");
  if (!sent.length && !done.length && !open.length && !old.length) return null;
  return `📊 <b>Підсумок дня · ${d}.${m}</b>\n${LINE}\nНових сигналів: <b>${sent.length}</b>\nЗавершено: <b>${done.length}</b>${done.length ? ` · ✅ ${win} · ❌ ${done.length - win} · середній <b>${p1(mean(done.map((g) => g.res)))}</b>` : ""}` +
    (done.length ? `\n🏆 ${nm(done[0])} <b>${p1(done[0].res)}</b>` : "") + (done.length > 1 ? `\n📉 ${nm(done.at(-1))} <b>${p1(done.at(-1).res)}</b>` : "") +
    (open.length ? `\n${LINE}\n💼 <b>У роботі ${open.length}</b> · ${S.new.up} у плюсі, ${open.length - S.new.up} ні · середній <b>${p1(S.new.oavg)}</b>\n${open.length > 6 ? "Кращі" : "Зараз"}: ${(open.length > 6 ? open.slice(0, 3) : open).map((g) => `${nm(g)} ${p1(nowCh(g))}`).join(" · ")}` + (open.length > 6 ? `\nГірші: ${open.slice(-3).reverse().map((g) => `${nm(g)} ${p1(nowCh(g))}`).join(" · ")}` : "") : "") +
    (S.rnd != null && S.all != null ? `\n${LINE}\n⚖️ Усі нові сигнали: <b>${p1(S.all)}</b> · випадкові монети: <b>${p1(S.rnd)}</b>` : "") +
    (old.length ? `\n🐸 Старі типи й мемкоїни: ${old.length} завершено, середній ${p1(mean(old.map((g) => g.res)))}` : "") +
    (S.new.n < MIN_N ? `\n⏳ Висновки — від ${MIN_N} завершених, зараз ${S.new.n}` : "");
}
function gradeText(sigs) {
  const line = (r) => `${r.t}: <b>${r.n}</b>` + (r.done ? `\n    у плюсі ${r.win}% · середній ${pct(r.avg)} · типовий ${pct(r.med)}\n    найкращий ${pct(r.best)} · найгірший ${pct(r.worst)}${r.rnd != null ? `\n    випадкова монета тоді ж: ${pct(r.rnd)}` : ""}` : "") + (r.open ? `\n    ще в роботі: ${r.open}` : "");
  const C = gradeStats(newOnly(sigs)), old = sumStats(sigs).old, n = sumA(C.filter((r) => r.k !== "y").map((r) => r.done));
  return `📊 <b>Нові сигнали · крипта</b>\n${LINE}\n` + C.map(line).join("\n") + `\n${LINE}\n` + (old.sent ? `🐸 <b>Старі типи й мемкоїни</b>: ${old.sent}${old.n ? ` · завершено ${old.n}, у плюсі ${old.win}, середній ${pct(old.avg)}` : ""}\n${LINE}\n` : "") +
    `Результат — від сигналу до 🔴, з витратами. 🟡 — зміна ціни за добу.` + (n < MIN_N ? `\n⏳ Для висновків треба від ${MIN_N} завершених, зараз ${n}.` : "");
}
// v3.4: сигнал Max (31.12.2026) закрито помилково через збій джерела — не рахуємо його результат
async function migrate34(env, sigs) {
  if (await env.KV.get("mig:v34")) return;
  for (const g of sigs) if (g.type === "smart" && g.sym === "Max" && g.resT) { g.v33 = 0; g.note = "помилковий вихід"; }
  await env.KV.put("mig:v34", "1");
}
// v3.6: прибрати дублікати 31.12.2026 (та сама монета й тип за добу) і не слати їх знову
async function migrate36(env, sigs, now) {
  if (await env.KV.get("mig:v36")) return;
  const seen = new Set(), rk = { cn_y: 1, cn_w: 2, cn_g: 2, cn_r: 3 };
  for (let i = 0; i < sigs.length; i++) { const g = sigs[i]; if (!rk[g.type]) continue; const k = g.type + g.sym; if (seen.has(k)) sigs.splice(i--, 1); else { seen.add(k); SENT[`cn${rk[g.type]}:${g.sym}`] = g.ts; } }
  await env.KV.put("mig:v36", "1");
}
// перехід на v3.3: гучні сигнали, що вже були надіслані й ще відкриті, супроводжуємо далі
async function migrate33(env, s, sigs, now) {
  if (await env.KV.get("mig:v33")) return;
  for (const g of sigs) if (LOUD_TYPES.has(g.type) && !g.exitSent && now - g.ts <= expOf(s, g.type).h * 36e5) { g.sent = true; g.gr = "r"; g.E = expOf(s, g.type); if (g.half) { g.sold = [[0.5, g.E.tp]]; g.lvE ||= g.E.tp; } }
  await env.KV.put("mig:v33", "1");
}

// ---- 🐋 Розумні гаманці Solana (потрібен ключ HELIUS_KEY) ----
// v2.5: безкоштовний план Helius обмежує запити за секунду — при відмові (429) чекаємо ~1.2 с і пробуємо ще раз
async function rpc(env, method, params) {
  if (!env.HELIUS_KEY || ++SUB > SUB_MAX) return null;
  apiHit("helius");
  try {
    const go = () => fetch(`https://mainnet.helius-rpc.com/?api-key=${env.HELIUS_KEY}`, { signal: AbortSignal.timeout(T_MAX), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    let r = await go();
    for (let i = 0; i < 2 && r.status === 429 && SUB < SUB_MAX - 5; i++) { SUB++; await new Promise((ok) => setTimeout(ok, 1200 + i * 800)); r = await go(); }
    NET["helius"] = r.status;
    if (!r.ok) { console.log("HELIUS", method, r.status); return null; }
    const j = await r.json();
    if (j.error) { console.log("HELIUS", method, JSON.stringify(j.error).slice(0, 120)); return null; }
    return j.result;
  } catch (e) { console.log("HELIUS err", String(e)); return null; }
}
// v2.8: справжній обмін. Покупка = гаманець (підписант) отримав токен І витратив SOL/USDC/USDT від $300;
// продаж — навпаки. Комісія мережі й плата за створення токен-акаунта (рента) не рахуються.
let SOLPX = 150; // оновлюється з ринку в cron
const USD_MINTS = new Set(["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD2GtNhxQwHmoBwrF1Aje5W"]);
const WSOL = "So11111111111111111111111111111111111111112";
const ATA_RENT = 0.00203928;
// v3.1: сума ділиться між купленими токенами; прямі перекази не рахуються; обмін токен → токен видно (usd: null — ціну додає викликач)
const BASIC_PROGS = new Set(["11111111111111111111111111111111", "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", "ComputeBudget111111111111111111111111111111", "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo"]);
function txSwaps(tx, minUsd = 300) {
  if (!tx?.meta || tx.meta.err) return [];
  const msg = tx.transaction?.message || {}, keys = (msg.accountKeys || []).map((k) => (typeof k === "string" ? k : k?.pubkey));
  const payer = keys[0];
  if (!payer) return [];
  const outer = msg.instructions || [], all = [...outer, ...(tx.meta.innerInstructions || []).flatMap((x) => x.instructions || [])];
  // лише системні програми = переказ, а не обмін
  if (all.length && all.every((i) => BASIC_PROGS.has(i.programId))) return [];
  const tok = {}, pre = new Set(), own = new Set([payer]), mintOf = {};
  for (const b of tx.meta.preTokenBalances || []) { mintOf[keys[b.accountIndex]] = b.mint; if (b.owner === payer) { tok[b.mint] = (tok[b.mint] || 0) - (+b.uiTokenAmount?.uiAmount || 0); pre.add(b.accountIndex); own.add(keys[b.accountIndex]); } }
  let newAcc = 0;
  for (const b of tx.meta.postTokenBalances || []) { mintOf[keys[b.accountIndex]] = b.mint; if (b.owner === payer) { tok[b.mint] = (tok[b.mint] || 0) + (+b.uiTokenAmount?.uiAmount || 0); own.add(keys[b.accountIndex]); if (!pre.has(b.accountIndex)) newAcc++; } }
  for (const { parsed: q } of all) {
    const f = q?.info; if (!f) continue;
    if (/^create/.test(q.type) && f.wallet === payer) own.add(f.account);
    if (/^initializeAccount/.test(q.type) && f.owner === payer) own.add(f.account);
    if (q.type === "syncNative") own.add(f.account);
    if (q.type === "closeAccount" && f.owner === payer) own.add(f.account);
  }
  // прямі перекази SOL/USDC комусь — це не оплата обміну
  let sentSol = 0, sentUsd = 0;
  for (const { parsed: q } of outer) {
    const f = q?.info; if (!f || !/^transfer/.test(q.type || "")) continue;
    if (f.lamports != null) { if (f.source === payer && !own.has(f.destination)) sentSol += f.lamports / 1e9; continue; }
    const mint = f.mint || mintOf[f.source], amt = f.tokenAmount ? +f.tokenAmount.uiAmount || 0 : (+f.amount || 0) / (mint === WSOL ? 1e9 : 1e6);
    if (!own.has(f.source) || own.has(f.destination)) continue;
    if (USD_MINTS.has(mint)) sentUsd += amt; else if (mint === WSOL) sentSol += amt;
  }
  // зміна SOL у підписанта без комісії і без ренти нових акаунтів (+ wSOL)
  const sol = ((tx.meta.postBalances?.[0] ?? 0) - (tx.meta.preBalances?.[0] ?? 0) + (tx.meta.fee || 0)) / 1e9 + newAcc * ATA_RENT + (tok[WSOL] || 0) + sentSol;
  const usdc = [...USD_MINTS].reduce((a, m) => a + (tok[m] || 0), 0) + sentUsd;
  const quote = sol * SOLPX + usdc; // < 0 — витратив, > 0 — отримав
  const D = Object.entries(tok).filter(([m, d]) => d && !NOT_TOKENS.has(m) && !USD_MINTS.has(m));
  const up = D.filter(([, d]) => d > 0), dn = D.filter(([, d]) => d < 0), out = [];
  const mk = (mint, d, side, u) => out.push({ w: payer, mint, side, usd: u == null ? null : Math.round(u), amt: Math.abs(d), ts: (tx.blockTime || 0) * 1000, slot: tx.slot });
  if (quote < 0 && -quote / (up.length || 1) >= minUsd) for (const [m, d] of up) mk(m, d, "buy", -quote / up.length);
  else if (quote > 0 && quote / (dn.length || 1) >= minUsd) for (const [m, d] of dn) mk(m, d, "sell", quote / dn.length);
  else if (Math.abs(quote) < minUsd && up.length === 1 && dn.length === 1) { mk(dn[0][0], dn[0][1], "sell", null); mk(up[0][0], up[0][1], "buy", null); }
  return out;
}
const txBuys = (tx) => txSwaps(tx, 100).filter((x) => x.side === "buy" && x.usd != null);
// по одній транзакції з паузою; повертає й ті підписи, які не вдалося отримати (для повтору)
async function getTxs(env, sigs, failed) {
  const out = [];
  for (const s of sigs) {
    const r = await rpc(env, "getTransaction", [s, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }]);
    if (r) out.push(r); else if (failed) failed.push(s);
    await new Promise((ok) => setTimeout(ok, 150));
  }
  return out;
}
// покупці токена перед моментом T (до 40 транзакцій)
async function buyersBefore(env, mint, T, maxPages) {
  let before, page = 0, found = null;
  while (page < maxPages) {
    const L = await rpc(env, "getSignaturesForAddress", [mint, { limit: 1000, ...(before ? { before } : {}) }]);
    if (!Array.isArray(L) || !L.length) break;
    page++;
    const idx = L.findIndex((x) => (x.blockTime || 0) * 1000 <= T);
    if (idx >= 0) { found = L.slice(idx, idx + 60).filter((x) => !x.err).map((x) => x.signature); break; }
    if (L.length < 1000) { found = L.slice(-60).filter((x) => !x.err).map((x) => x.signature); break; }
    before = L.at(-1).signature;
  }
  if (!found) return null;
  const want = found.slice(0, 40), txs = await getTxs(env, want);
  if (want.length && txs.length < want.length * 0.6) return "retry"; // забагато відмов — розберемо пізніше
  return [...new Set(txs.flatMap(txBuys).filter((b) => b.mint === mint).map((b) => b.w))];
}
// крок навчання: беремо 2 токени з нашої історії (переможці й частина невдах) — хто купив їх перед сигналом
async function swLearnStep(env, sigs, now) {
  if (!env.HELIUS_KEY || apiTight("helius")) return;
  const W = await kvJSON(env, "sw:w", { w: {}, done: {}, n: 0 });
  if (!W.v28) { for (const [k, v] of Object.entries(W.done)) if (v === -1) delete W.done[k]; W.tries = {}; W.v28 = 1; } // v2.8: повторити ті, що впали через транзакції v1
  const pool = sigs.filter((g) => g.src === "gt" && MEME_TYPES.has(g.type) && g.tok && now - g.ts >= 24 * 36e5 && W.done[g.tok] == null && g.path && Object.keys(g.path).length >= 3);
  const wins = pool.filter((g) => pathMax(g) >= 2), loss = pool.filter((g) => pathMax(g) < 1.3);
  const nW = Object.values(W.done).filter((x) => x === 1).length, nL = Object.values(W.done).filter((x) => x === 0).length;
  W.tries ||= {};
  for (const g of [(nL < nW && loss.length ? loss : wins)[0] || loss[0], (nL < nW && loss.length ? wins : loss)[0]].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i)) {
    const isWin = pathMax(g) >= 2 ? 1 : 0;
    const buyers = await buyersBefore(env, g.tok, g.ts, 25);
    if (buyers === "retry" || buyers === null) { W.tries[g.tok] = (W.tries[g.tok] || 0) + 1; if (W.tries[g.tok] >= 3) W.done[g.tok] = -1; continue; }
    W.done[g.tok] = isWin;
    for (const w of buyers) { const o = (W.w[w] ||= [0, 0]); o[0] += isWin; o[1]++; }
    W.n++;
  }
  const ks = Object.keys(W.w);
  if (ks.length > 6000) for (const k of ks) if (W.w[k][1] === 1 && W.w[k][0] === 0) delete W.w[k];
  await env.KV.put("sw:w", JSON.stringify(W));
}
function smartList(W) {
  return Object.entries(W.w || {}).filter(([, [win, n]]) => win >= 2 && win / n >= 0.4).sort((a, b) => b[1][0] - a[1][0] || a[1][1] - b[1][1]).slice(0, 40).map(([w, [win, n]]) => ({ w, win, n }));
}
// бал гаманця: середній результат через добу (обмежено ×5), частка +10% і більше, частка −30% і гірше, кількість угод
function walletScores(sigs) {
  const st = {};
  for (const g of sigs) if ((g.type === "smart" || g.type === "smart2") && Array.isArray(g.ws) && g.p0 > 0 && g.path && Object.keys(g.path).length >= 2) {
    const r = Math.min(5, g.path[24] ?? g.path[12] ?? g.path[6] ?? (g.last ? g.last / g.p0 : 1));
    for (const w of g.ws) { const o = (st[w] ||= { n: 0, sum: 0, up: 0, down: 0, age: 0 }); o.n++; o.sum += r; if (r >= 1.1) o.up++; if (r <= 0.7) o.down++; o.age += g.ageH || 0; }
  }
  for (const o of Object.values(st)) { o.avg = o.sum / o.n; o.score = Math.round(((o.avg - 1) * 100) * Math.min(1, o.n / 5)); o.ageAvg = o.age / o.n; }
  return st;
}
// живе відстеження: черга повторів, справжні покупки/продажі, зв'язані гаманці (той самий блок) рахуються як один
async function swTrack(env, s, sigs, now, add, loud) {
  if (!env.HELIUS_KEY) return;
  const ws_ = walletScores(sigs), bad = new Set(Object.entries(ws_).filter(([, o]) => o.n >= 5 && (o.avg < 0.8 || o.up === 0)).map(([k]) => k));
  const mine = (await kvJSON(env, "watch", { sol: [] })).sol || [];
  const seed = new Set([...SW_SEED, ...mine]);
  const SM = [...new Map([...[...seed].map((w) => [w, { w, seed: true }]), ...smartList(await kvJSON(env, "sw:w", { w: {} })).map((x) => [x.w, x])]).values()].filter((x) => !bad.has(x.w)).slice(0, 70);
  if (!SM.length) return;
  const st = await kvJSON(env, "sw:st", { last: {}, buys: {}, sells: {}, net: {}, q: {} });
  st.sells ||= {}; st.net ||= {}; st.q ||= {};
  st.last ||= {}; st.buys ||= {}; st.log ||= {}; st.drop ||= 0; st.hf ||= {}; st.hfDrop ||= 0;
  for (const [k, L] of Object.entries(st.q)) st.q[k] = L.map((x) => (Array.isArray(x) ? x : [x, now])); // старий формат черги (до v3.1)
  const Q_AGE = 4 * 36e5, Q_MAX = 150; // старші за 4 год операції вже не потрібні жодному сигналу
  const bs = [];
  let budget = apiTight("helius") ? 20 : 100;
  const par = Math.floor(now / 3e5) % 2, half = SM.filter((_, i) => i % 2 === par);
  const rot = Math.floor(now / 6e5) % Math.max(1, half.length); // по черзі починаємо з різних гаманців — бюджет ділиться чесно
  const order = [...half.slice(rot), ...half.slice(0, rot)];
  for (let wi = 0; wi < order.length; wi++) {
    const { w } = order[wi];
    const L = await rpc(env, "getSignaturesForAddress", [w, { limit: st.last[w] ? 100 : 15, ...(st.last[w] ? { until: st.last[w] } : {}) }]);
    if (!Array.isArray(L)) continue;
    st.ok = now; // останнє успішне оновлення
    if (!L.length && !st.q[w]) continue;
    const fresh = [];
    for (const x of L) { if (x.signature === st.last[w]) break; if (!x.err) fresh.push([x.signature, (x.blockTime || 0) * 1000 || now]); }
    const first = !st.last[w];
    if (L.length) st.last[w] = L[0].signature; // новіші бачимо; ще не оброблені — лишаються в черзі st.q
    if (first) continue;
    const uniq = new Map([...fresh, ...(st.q[w] || [])].map((x) => [x[0], x]));
    const queue = [...uniq.values()].filter((x) => now - x[1] <= Q_AGE).sort((a, b) => b[1] - a[1]); // спершу найновіші
    // v3.2: торговий робот (60+ транзакцій між перевірками) забиває чергу всім іншим — його угоди не рахуємо
    if (L.length >= 60) st.hf[w] = now; else if (st.hf[w] && now - st.hf[w] > 864e5) delete st.hf[w];
    st.drop += uniq.size - queue.length; // скільки застарілих прибрано — видно в діагностиці
    const cap = st.hf[w] ? 0 : Q_MAX; // v3.4: роботів не розбираємо зовсім
    if (!cap) for (const bag of [st.buys, st.sells, st.net]) for (const m of Object.keys(bag)) delete bag[m][w];
    if (!cap) for (const m of Object.keys(st.log)) st.log[m] = st.log[m].filter((x) => x[0] !== w);
    if (queue.length > cap) { st[st.hf[w] ? "hfDrop" : "drop"] += queue.length - cap; queue.length = cap; }
    if (!queue.length) { delete st.q[w]; continue; }
    st.q[w] = queue;
  }
  // бюджет ділиться по колу: по 5 найновіших на гаманець, поки він не скінчиться (запас неактивних гаманців іде зайнятим)
  let busy = order.map((x) => x.w).filter((w) => st.q[w]?.length);
  while (budget > 0 && busy.length) {
    const next = [];
    for (const w of busy) {
      if (budget <= 0) break;
      const take = st.q[w].splice(0, Math.min(5, budget)), failed = [];
      const txs = await getTxs(env, take.map((x) => x[0]), failed);
      budget -= take.length;
      for (const b of txs.flatMap((t) => txSwaps(t))) if (b.w === w) bs.push(b);
      if (failed.length) st.q[w].unshift(...take.filter((x) => failed.includes(x[0]))); // відмова — повторимо наступного разу
      else if (st.q[w].length) next.push(w);
    }
    busy = next;
  }
  for (const w of Object.keys(st.q)) if (!st.q[w].length) delete st.q[w];
  // обмін токен → токен: вартість за поточною ціною Jupiter (хоча б одного з двох)
  const unp = bs.filter((b) => b.usd == null), pxT = {};
  for (let i = 0, m = [...new Set(unp.map((b) => b.mint))]; i < m.length; i += 50) {
    const j = await getJSON(`https://lite-api.jup.ag/price/v3?ids=${m.slice(i, i + 50).join(",")}`, {}, 0);
    for (const [k, v] of Object.entries(j || {})) if (v?.usdPrice) pxT[k] = +v.usdPrice;
  }
  for (let i = 0; i + 1 < unp.length; i += 2) { const [a, b] = [unp[i], unp[i + 1]], u = pxT[a.mint] ? a.amt * pxT[a.mint] : pxT[b.mint] ? b.amt * pxT[b.mint] : 0; if (u >= 300) a.usd = b.usd = Math.round(u); }
  for (const b of bs) {
    if (!(b.usd > 0)) continue;
    const t = b.ts || now, w = b.w;
    const n = ((st.net[b.mint] ||= {})[w] ||= 0);
    st.net[b.mint][w] = n + (b.side === "buy" ? b.usd : -b.usd);
    const bag = b.side === "buy" ? st.buys : st.sells, was = bag[b.mint]?.[w];
    if (!was || t >= (was.t || 0)) (bag[b.mint] ||= {})[w] = { t, usd: b.usd, slot: b.slot };
    (st.log[b.mint] ||= []).push([w, t, b.side === "buy" ? b.usd : -b.usd, b.slot || 0, b.amt > 0 ? b.usd / b.amt : 0]);
  }
  for (const [m, L] of Object.entries(st.log)) { st.log[m] = L.filter((x) => now - x[1] <= 4 * 36e5).slice(-200); if (!st.log[m].length) delete st.log[m]; }
  const T = (v) => (typeof v === "number" ? v : v?.t || 0);
  for (const bag of [st.buys, st.sells]) for (const [m, o] of Object.entries(bag)) { for (const [w, v] of Object.entries(o)) if (now - T(v) > 6 * 36e5) delete o[w]; if (!Object.keys(o).length) delete bag[m]; }
  for (const m of Object.keys(st.net)) if (!st.buys[m] && !st.sells[m]) delete st.net[m];
  await env.KV.put("sw:st", JSON.stringify(st));
  await hiddenStep(env, s, st, now, add, loud);
  // ---- покупки: 2+ (є перевірений) або 3+ незалежні розумні гаманці за годину, і чиста позиція в плюсі ----
  for (const [mint, o] of Object.entries(st.buys)) {
    const recent = Object.entries(o).filter(([w, v]) => now - T(v) <= 36e5 && (st.net[mint]?.[w] || 0) > 0);
    const slots = new Set(), ws = [];
    for (const [w, v] of recent) { const k = v.slot || w; if (slots.has(k)) continue; slots.add(k); ws.push([w, v]); } // один блок = один «гравець»
    const nSeed = ws.filter(([w]) => seed.has(w)).length, strong = ws.length >= 3;
    if (ws.length < 2 || SENT["swk:" + mint + (strong ? "3" : "2")]) continue;
    const L = await getJSON(`https://lite-api.jup.ag/tokens/v2/search?query=${mint}`, {}, 0);
    const x = Array.isArray(L) && L.find((t) => t.id === mint);
    if (!x) continue;
    const t = jupTok(x);
    if (!(t.price > 0) || t.liq < 5000) continue;
    if (strong && t.liq < 10000) continue;
    const total = ws.reduce((a, [, v]) => a + (v.usd || 0), 0);
    const sig = { type: strong ? "smart" : "smart2", src: "gt", ref: mint, tok: mint, sym: t.sym, p0: t.price, liq: Math.round(t.liq), holders: t.holders, org: t.org, ageH: +t.ageH.toFixed(1), url: t.url, nw: ws.length, ws: ws.map(([w]) => w), usd: total, ...(strong && s.smartAlerts ? { gr: "r", sent: true } : {}) };
    if (!strong) { add("swk:" + mint + "2", null, sig, true); continue; }
    if (!add("swk:" + mint + "3", null, sig, true) || !s.smartAlerts) continue;
    await loud(`🚀🐋 <b>СИЛЬНИЙ СИГНАЛ: <a href="${esc(t.url)}">${esc(t.sym)}</a></b>\n${LINE}\n` +
      `🐋 ${ws.length} незалежні розумні гаманці купили за годину на ${usd(total)}${nSeed ? ` (з них ${nSeed} — з перевіреного списку топ-трейдерів)` : ""}\n💵 Ціна: ${fp(t.price)}\n💧 Ліквідність: ${usd(t.liq)}\n` +
      `👥 Власників: ${num(t.holders)} · вік ${t.ageH < 1 ? Math.round(t.ageH * 60) + " хв" : Math.round(t.ageH) + " год"}${t.fake ? "\n⚠️ схоже на штучні покупки" : ""}\n${LINE}\n` +
      `👉 Вхід ${fp(t.price)} · ціль ×2 (${fp(t.price * 2)}) · стоп −30% (${fp(t.price * 0.7)})\n🔔 Напишу 🎯 ФІКСУЙ або 🔴 ВИХОДЬ\n⚠️ Дуже ризиковано, перевір графік перед входом.`);
  }
  // ---- продажі: 2+ розумні гаманці продають токен, по якому був наш сигнал за 48 год ----
  const live = new Map(sigs.filter((g) => g.src === "gt" && g.tok && g.sent && g.E && !g.exitSent).map((g) => [g.tok, g]));
  for (const [mint, o] of Object.entries(st.sells)) {
    const g = live.get(mint);
    if (!g) continue;
    const ws = Object.entries(o).filter(([, v]) => now - T(v) <= 2 * 36e5);
    if (ws.length < 2 || ws.some(([, v]) => T(v) < g.ts)) continue; // продажі мають бути вже після сигналу
    for (const q of sigs) if (q.tok === mint && q.sent && q.E && !q.exitSent) q.exitWhy = `${ws.length} розумні гаманці продають (${usd(ws.reduce((a, [, v]) => a + (v.usd || 0), 0))} за 2 год)`;
  }
}
// ---- v3.1: 🧪 приховане накопичення — 3+ незалежні успішні гаманці, чисті покупки від $5000 за 4 год, ціна майже стоїть ----
const HID = { n: 3, usd: 5000, up: 1.1, dn: 0.85, liq: 20000 };
function hiddenCalc(L, now, px) {
  const E = (L || []).filter((x) => now - x[1] <= 4 * 36e5).sort((a, b) => a[1] - b[1]);
  if (!E.length) return null;
  const net = {}, cnt = {}, slot = {};
  for (const [w, , u, sl] of E) { net[w] = (net[w] || 0) + u; if (u > 0) { cnt[w] = (cnt[w] || 0) + 1; slot[w] ??= sl || w; } }
  const used = new Set(), ws = [];
  for (const w of Object.keys(net)) if (net[w] > 0) { if (used.has(slot[w])) continue; used.add(slot[w]); ws.push(w); } // один блок = один «гравець»
  const sellers = Object.keys(net).filter((w) => net[w] < 0).length, total = Object.values(net).reduce((a, v) => a + v, 0);
  const bp = E.filter((x) => x[2] > 0 && x[4] > 0).map((x) => x[4]); // типова ціна покупки (медіана): одна крива транзакція її не зіпсує
  const p0 = bp.length ? median(bp) : 0, chg = p0 && px ? px / p0 : null;
  return { ws, n: ws.length, sellers, total, chg, rep: ws.filter((w) => cnt[w] >= 2).length, hrs: (now - E[0][1]) / 36e5,
    ok: ws.length >= HID.n && total >= HID.usd && sellers < ws.length && chg != null && chg <= HID.up && chg >= HID.dn };
}
async function hiddenStep(env, s, st, now, add, loud) {
  for (const [mint, L] of Object.entries(st.log || {})) {
    const h0 = hiddenCalc(L, now, null);
    if (!h0 || h0.n < HID.n || h0.total < HID.usd) continue;
    const lv = h0.n >= 8 ? 8 : h0.n >= 5 ? 5 : 3;
    if ([3, 5, 8].some((l) => l >= lv && SENT[`hid:${mint}:${l}`])) continue; // повтор — лише коли гаманців стало помітно більше
    const J = await getJSON(`https://lite-api.jup.ag/tokens/v2/search?query=${mint}`, {}, 0), x = Array.isArray(J) && J.find((t) => t.id === mint);
    if (!x) continue;
    // стейблкоїни, SOL-стейкінг і обгортки: ціна завжди «стоїть» — це не накопичення
    if (STABLE.test(String(x.symbol).toLowerCase()) || /[a-z]SOL$|^(INF|cbBTC|WBTC|WETH|ETH|zBTC|USD\w*|\w*USD[CTG]?)$/.test(String(x.symbol)) || (x.tags || []).some((g) => /lst|stable/i.test(g))) { SENT[`hid:${mint}:8`] = now; continue; }
    const t = jupTok(x), h = hiddenCalc(L, now, t.price);
    if (!h.ok || !(t.liq >= HID.liq)) continue;
    const sig = { type: "hid", src: "gt", ref: mint, tok: mint, sym: t.sym, p0: t.price, liq: Math.round(t.liq), holders: t.holders, org: t.org, ageH: +t.ageH.toFixed(1), url: t.url, nw: h.n, ws: h.ws, usd: Math.round(h.total), fake: !!t.fake };
    const show = s.smartAlerts && !(s.hideFake && t.fake) && !(SENT["swk:" + mint + "3"] && now - SENT["swk:" + mint + "3"] < 4 * 36e5); // щойно було 🚀 по гаманцях — не дублюємо
    add(`hid:${mint}:${lv}`, `${t.fake ? "🟡" : "🟢"} <b><a href="${esc(t.url)}">${esc(t.sym)}</a> — приховане накопичення</b> 🧪\n🐋 Купують ${h.n} незалежних гаманців${h.rep ? ` (${h.rep} докуповують)` : ""}: +${usd(h.total)} за 4 год · продають ${h.sellers}\n` +
      `💵 ${fp(t.price)} (${pct((h.chg - 1) * 100)} від їхньої покупки) · ліквідність ${usd(t.liq)}\n` + (t.fake ? "👉 Не купувати: схоже на штучні покупки" : `👉 Вхід ${fp(t.price)} · ціль ×2 (${fp(t.price * 2)}) · стоп −30% (${fp(t.price * 0.7)})`) + "\nІсторія: новий сигнал, статистики ще немає", sig, !show);
  }
}
// ---- ⚙️ облік безкоштовних лімітів API ----
const API_LIM = { helius: { m: 950000, d: 30000 }, finnhub: { d: 50000 }, av: { d: 25 }, birdeye: { m: 3000 } };
let APIC = {};
const apiHit = (k, n = 1) => { APIC[k] = (APIC[k] || 0) + n; };
let APIU = null;
function apiTight(k) {
  if (!APIU) return false;
  const L = API_LIM[k] || {};
  if (L.m && (APIU.m?.[k] || 0) > L.m * 0.9) return true;
  if (L.d && (APIU.d?.[k] || 0) > L.d * 0.9) return true;
  return false;
}
async function apiLoad(env, now) {
  const day = new Date(now).toISOString().slice(0, 10), mon = day.slice(0, 7);
  APIU = await kvJSON(env, "api:use", { day, mon, d: {}, m: {} });
  if (APIU.day !== day) { APIU.day = day; APIU.d = {}; }
  if (APIU.mon !== mon) { APIU.mon = mon; APIU.m = {}; }
  APIC = {};
}
async function apiSave(env) {
  if (!APIU) return;
  for (const [k, n] of Object.entries(APIC)) { APIU.d[k] = (APIU.d[k] || 0) + n; APIU.m[k] = (APIU.m[k] || 0) + n; }
  await env.KV.put("api:use", JSON.stringify(APIU));
}

let SENT = {}; // те саме, що «sent» у cron (дедуплікація сповіщень)
async function smartView(env) {
  if (!env.HELIUS_KEY) return "🐋 <b>Розумні гаманці</b>\n\nЩе не підключено: потрібен безкоштовний ключ Helius (секрет HELIUS_KEY у Cloudflare).";
  const W = await kvJSON(env, "sw:w", { w: {}, done: {}, n: 0 });
  const SM = smartList(W), st = await kvJSON(env, "sw:st", { buys: {} });
  const d = Object.values(W.done || {}), wins = d.filter((x) => x === 1).length, loss = d.filter((x) => x === 0).length;
  const hot = Object.entries(st.buys || {}).map(([m, o]) => [m, Object.keys(o).length]).filter(([, n]) => n >= 1).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const sigs = await kvJSON(env, "sig:list", []), wsc = Object.entries(walletScores(sigs)).sort((a, b) => b[1].score - a[1].score).slice(0, 8);
  const mine = (await kvJSON(env, "watch", { sol: [] })).sol || [];
  return `🐋 <b>Розумні гаманці Solana</b>\n${LINE}\n📋 Перевірені топ-трейдери: <b>${SW_SEED.length}</b>\n✍️ Твої (/watch): <b>${mine.length}</b>\n🔎 Знайдені ботом: <b>${SM.length}</b> (розібрано токенів ${wins + loss}: переможців ${wins}, невдах ${loss})\n${LINE}\n` +
    (wsc.length ? `🏆 Бал гаманців (результат через добу, +10%↑ / −30%↓ / угод):\n<pre>${esc(wsc.map(([w, o]) => `${w.slice(0, 4)}…${w.slice(-4)} ${pad(String(o.score), 5, 1)}  ${o.up}↑ ${o.down}↓ /${o.n}`).join("\n"))}</pre>\n` : "") +
    (SM.length ? `<pre>${esc(SM.slice(0, 10).map((x) => `${x.w.slice(0, 4)}…${x.w.slice(-4)}  переможців ${x.win} з ${x.n}`).join("\n"))}</pre>` : "Список наповнюється: бот щохвилини розбирає, хто купував наші минулі ікси перед ростом.\n") +
    (hot.length ? "\nСвіжі покупки (2 год):\n" + hot.map(([m, n]) => `• <code>${m.slice(0, 6)}…</code> — ${n} гаман.`).join("\n") : "");
}

// ---- 🐳 Кити Hyperliquid: 42 найприбутковіші трейдери (місячний прибуток +$2.6M…+$19M) ----
const HL_BIG = new Set(["BTC", "ETH", "SOL", "XRP", "BNB", "DOGE", "HYPE", "ADA", "LINK", "TRX", "AVAX", "LTC", "BCH", "SUI", "ZEC", "XMR"]);
const HL_STALE = 3 * 36e5;
// переважний бік китів по монеті: ЛОНГ / ШОРТ / null (немає переваги)
const hlSide = (o) => { const t = o.L + o.S; if (t < 5e6) return null; const x = o.L / t; return x >= 0.65 ? "ЛОНГ" : x <= 0.35 ? "ШОРТ" : null; };
async function hlOne(a) {
  if (++SUB > SUB_MAX) return null;
  try {
    const x = await fetch("https://api.hyperliquid.xyz/info", { signal: AbortSignal.timeout(T_MAX), method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "clearinghouseState", user: a }) });
    NET["hyperliquid"] = x.status;
    const j = x.ok ? await x.json() : null;
    return Array.isArray(j?.assetPositions) ? j : null;
  } catch { return null; }
}
async function hlStep(env, s, sigs, now, add, loud, out) {
  const snap = await kvJSON(env, "hl:snap", { ts: 0, p: {} });
  const cur = {}, tOk = {}, ALL = await hlAll(env), info = Object.fromEntries(ALL.map((x) => [x.a, x]));
  // v3.1: хто не відповів — повторюємо ще двічі з паузою
  let todo = ALL.map((x) => x.a);
  for (let round = 0; round < 3 && todo.length; round++) {
    if (round) await new Promise((ok) => setTimeout(ok, 1500 * round));
    const bad = [];
    for (let i = 0; i < todo.length; i += 6) {
      const part = todo.slice(i, i + 6), r = await Promise.all(part.map(hlOne));
      r.forEach((j, n) => {
        const a = part[n];
        if (!j) return bad.push(a);
        cur[a] = {}; tOk[a] = now;
        for (const { position: p } of j.assetPositions) { const n = +p.szi * (+p.positionValue / Math.abs(+p.szi || 1)); if (Math.abs(n) >= 1e5) cur[a][p.coin] = [Math.round(n), +p.entryPx, +(+p.positionValue / Math.abs(+p.szi || 1)).toPrecision(8), +p.szi]; }
      });
    }
    todo = bad;
  }
  const okN = Object.keys(cur).length;
  if (!okN) return;
  // не відповів і після повторів — беремо його попередні дані з їхнім віком (до 3 год)
  for (const a of todo) { const t = snap.t?.[a] ?? snap.ts; if (snap.p?.[a] && now - t <= HL_STALE) { cur[a] = snap.p[a]; tOk[a] = t; } }
  const ev = [];
  for (const [a, P] of Object.entries(cur)) {
    if (tOk[a] !== now || !snap.p?.[a] || now - (snap.t?.[a] ?? snap.ts) > HL_STALE) continue;
    for (const c of new Set([...Object.keys(P), ...Object.keys(snap.p[a])])) {
      // зміну рахуємо за КІЛЬКІСТЮ монет × поточна ціна — рух ціни сам по собі не виглядає як дія кита
      const n1 = P[c]?.[0] || 0, n0 = snap.p[a][c]?.[0] || 0, sz1 = P[c]?.[3] ?? 0, sz0 = snap.p[a][c]?.[3];
      const mark = P[c]?.[2] || snap.p[a][c]?.[2] || 0, d = sz0 != null && mark ? (sz1 - sz0) * mark : n1 - n0;
      if (Math.abs(d) < (info[a]?.mm ? 5e6 : HL_BIG.has(c) ? 1e6 : 2.5e5)) continue; // для малих монет помітна й менша сума
      ev.push({ a, c, d, side: n1 > 0 ? "ЛОНГ" : n1 < 0 ? "ШОРТ" : null, n1, px: mark, mm: info[a]?.mm });
    }
  }
  // зведення по монетах
  const agg = {};
  for (const P of Object.values(cur)) for (const [c, v] of Object.entries(P)) { const n = v[0], o = (agg[c] ||= { L: 0, S: 0, nL: 0, nS: 0 }); o.px ||= v[2]; if (n > 0) { o.L += n; o.nL++; } else { o.S -= n; o.nS++; } }
  const hist = (snap.ev || []).filter((e) => now - e.t < 4 * 36e5);
  for (const e of ev) if (e.side && Math.sign(e.d) === Math.sign(e.n1) && !e.mm) hist.push({ t: now, a: e.a, c: e.c, s: e.side, d: Math.round(Math.abs(e.d)), px: e.px });
  // коротко: лише монети, де змінився переважний бік
  const dir = { ...(snap.dir || {}) }, short = [], turn = [];
  for (const [c, o] of Object.entries(agg).sort((x, y) => y[1].L + y[1].S - x[1].L - x[1].S)) {
    const sd = hlSide(o), was = dir[c];
    if (!sd || was?.s === sd) continue;
    dir[c] = { s: sd, t: now };
    if (was && now - was.t < 24 * 36e5) turn.push(`🔄 <b>${esc(c)}</b>: кити розвернулись, був ${was.s}, тепер <b>${sd}</b> (${usd(sd === "ЛОНГ" ? o.L : o.S)})`);
    else short.push(`${esc(c)} ${sd}`);
  }
  for (const c of Object.keys(dir)) if (!agg[c]) delete dir[c];
  await env.KV.put("hl:snap", JSON.stringify({ ts: now, p: cur, t: tOk, ok: okN, all: ALL.length, agg, ev: hist, dir }));
  // 3+ кити по одній монеті: у статистику, а для малих монет — пояснення
  const by = {};
  for (const e of hist) { const o = (by[e.c + "|" + e.s] ||= { a: new Set(), a2: new Set(), usd: 0, px: e.px }); o.a.add(e.a); if (now - e.t < 2 * 36e5) o.a2.add(e.a); o.usd += e.d || 0; }
  const odd = [];
  for (const [k, o] of Object.entries(by)) {
    if (o.a.size < 3) continue;
    const [c, side] = k.split("|"), px = agg[c]?.px || 0, url = `https://app.hyperliquid.xyz/trade/${encodeURIComponent(c)}`;
    if (o.a2.size >= 3 && !(SENT["hl:" + c + ":" + side] && now - SENT["hl:" + c + ":" + side] < 12 * 36e5)) {
      SENT["hl:" + c + ":" + side] = now;
      if (side === "ЛОНГ") add("hlsig:" + c + now, null, { type: "whale", src: "cg", ref: c.toLowerCase(), sym: c, p0: px, url }, true);
      if (side === "ШОРТ" && !HL_BIG.has(c)) odd.push(`🐳 <b>${esc(c)}</b> ШОРТ — ${o.a.size} кити одночасно ставлять на падіння малої монети`);
    }
    if (side !== "ЛОНГ" || HL_BIG.has(c) || /^k[A-Z]|:/.test(c) || !(px > 0)) continue;
    const x = o.px ? px / o.px : 1;
    if (x > HID.up || x < HID.dn || o.usd < 1e6) continue;
    add(`hidf:${c}:${Math.floor(now / 864e5)}`, `🟢 <b><a href="${url}">${esc(c)}</a> — ф'ючерсне накопичення</b> 🧪\n🐳 ${o.a.size} кити набирають ЛОНГ: +${usd(o.usd)} за 4 год, ціна ${pct((x - 1) * 100)}\nℹ️ Це ф'ючерси, а не купівля самої монети\n👉 Вхід ${fp(px)} · ціль +15% (${fp(px * 1.15)}) · стоп −10% (${fp(px * 0.9)})\nІсторія: новий сигнал, статистики ще немає`,
      { type: "hidf", src: "cg", ref: c.toLowerCase(), sym: c, p0: px, url, nw: o.a.size, usd: Math.round(o.usd) }, true); // v3.4: кити — одна з ознак у coinStep
  }
  if (!s.whaleAlerts) return;
  const L = [...odd, ...turn.slice(0, 4), ...(short.length ? [`🐳 Кити: ${short.slice(0, 6).join(" · ")}`] : [])];
  if (L.length) out.push(L.join("\n"));
}
async function whaleView(env) {
  const snap = await kvJSON(env, "hl:snap", null);
  if (!snap?.agg) return "🐳 Даних ще немає — перший знімок позицій китів через ~30 хв.";
  const rows = Object.entries(snap.agg).map(([c, o]) => ({ c, ...o, net: o.L - o.S })).sort((a, b) => b.L + b.S - (a.L + a.S)).slice(0, 15);
  return `🐳 <b>Кити Hyperliquid</b> · ${snap.ok ?? Object.keys(snap.p || {}).length} з ${snap.all || 99} свіжі · ${ago(snap.ts)}\n<pre>${esc(pad("Монета", 8) + pad("Лонг", 9, 1) + pad("Шорт", 9, 1) + pad("Хто", 7, 1) + "\n" +
    rows.map((r) => pad(r.c.slice(0, 8), 8) + pad(usd(r.L), 9, 1) + pad(usd(r.S), 9, 1) + pad(`${r.nL}/${r.nS}`, 7, 1)).join("\n"))}</pre>\n` +
    "«Хто» — скільки китів у лонгу / шорту. 🟢 переважає лонг — кити чекають росту.";
}


// ---- рівні для 🎯 і спільні помічники ----
const FW_LV = [2, 3, 5, 10, 20, 50, 100];
const coinKey = (g) => g.tok || (["cg", "mx", "okx"].includes(g.src) ? "c:" + String(g.sym).toUpperCase() : null) || `${g.src}:${String(g.sym || g.ref).toUpperCase()}`;
const agoTxt = (ms) => { const h = ms / 36e5; return h < 1 ? `${Math.max(1, Math.round(h * 60))} хв тому` : h < 48 ? `${Math.round(h)} год тому` : `${Math.round(h / 24)} дні тому`; };
const LINE = "━━━━━━━━━━━━";

// v2.7: додаткові гаманці (твій список 30.12.2026 + відібрані з рейтингу Hyperliquid і solwalletrank)
const HL_MORE = [["0xe4c6ae25959d7fc66cf2dd5965fb78c5e09c4048", 0.6], ["0x04dbde5c9d1e6a3239c8ff8ee3fca386a4a3c605", 0.1], ["0xeeb56331b6a250fe2dbc123f08bdb87aa9840464", 1.2], ["0xad8be12a452b5b8f9ad9883f6e8e67536627db4b", 0.3], ["0xbeccae9ffcb69e9d42a1d4e744abf8056149562d", 0.6], ["0x8def9f50456c6c4e37fa5d3d57f108ed23992dae", 8.2], ["0x874226b22939904f436ff0434e1fd0ab257c8427", 5.0], ["0xf382f419448b471da26225c4f849bb240be5578c", 4.7], ["0x83ffcfb1f2ad843c474b2e28df86c721cb869d3a", 3.0], ["0x33b7e8a405bfc66107726ed68019d4d10dcbf0af", 2.6], ["0x803d77ff0fc1a2be003e74e04b6bec99dc8178f0", 2.3], ["0x99b807575a97d8bc68e758fea7ae311a828ec23b", 2.1], ["0x0748e296e5a350ec36c8487a1cea406e1b57d4b2", 2.0], ["0xd6478c32d21262416a4b3b992016f8866e110a6b", 1.9], ["0x152e41f0b83e6cad4b5dc730c1d6279b7d67c9dc", 1.7], ["0xe554b76acda9ff3836fb04935bdbbaf59854c270", 1.6], ["0xbcd420d13362532756c968f663f96ba95e240dd2", 1.5], ["0xd1dd6d99c5fb5d31ff52eacce5046c7158859e85", 1.5], ["0x0ed1b80bc091ba567ac06c5cafb0b475f8300b70", 1.4], ["0xeeade075ad49c18774e0aee2443633389226ec4d", 1.4], ["0xead5b7d86c681c036c59cd00a0390541061c69f2", 1.4], ["0xf47237079aeec748370d5ac827747f490e8f5d8b", 1.1], ["0x7a6d5fc57f6906f337c48fe2763c3a501304f79c", 1.1], ["0x2ec32326e420abe736a4ac74bdc95580219a8469", 1.0], ["0x3a7f29e8d0e3f8131670c3849ae37860512b62df", 1.0], ["0xbf5a73e783866d34db7d76f07fda07daf22488ba", 1.0], ["0xd3cb1823da2ff584dec3f49ef6a3eea51471e5bc", 0.9], ["0xdcac85ecae7148886029c20e661d848a4de99ce2", 0.9], ["0xcc76b68ad97dc2516bdbb27d0e04c363037a28a4", 0.9], ["0xccf135ab352d561a15eb7be2a243cc4fcb7f0ab1", 0.9], ["0xcdcd0b8504447d533843a7b4b94d9c6bcf9c4bee", 0.9], ["0xb829fd12a23c88e0f1eb85238799f8fd400a3a81", 0.8], ["0x722811a667a236424f9b74c27890a36f92ec7689", 0.8], ["0x456f1049c0f2ec990091bbd3f30af62aca3fcdf1", 0.8], ["0x92d1c553dd602a9b727eb234762afabd0c27c60e", 0.8], ["0xf220c9b7b4c0e5e785ebe4b40b17576ce24473e0", 0.7], ["0x5f94a51948d2376ad34a6fadfa2544e651b74b96", 0.7], ["0xf780adb6ca4a737d2a8def6dd445b0c0276d70e1", 0.7], ["0xdbe0780a5c5a0e3b345101bbc01ac2218196d6d5", 0.7], ["0x42eadf6fe45b51b729c165c3f636b8ccaa35d705", 0.7], ["0x156115e100141e9330620c253225cc5ee598a31a", 0.7], ["0xad227f63d34e7251c1d0ab65e64eeea07aee4e44", 0.7], ["0x215d41b79d0aa6a8cf5f25377a88b612746af80a", 0.7], ["0xfd7777d5df0f51adb17068e91fa71906cfa345fc", 0.7], ["0xf59acc1f974ef52367497ac89963cd9412d50b3b", 0.7], ["0x94b227df8fe384dfa9273334c72e5efbf934599e", 0.7], ["0xe6df4ed7a6ccb8426cbc87bdcdd3cc6d0e6c0690", 0.6], ["0x28595150c2e47d8291d994883fac8fe501efd3d8", 0.6]];
const HL_MM = [["0x7839e2f2c375dd2935193f2736167514efff9916", 3.6], ["0x399965e15d4e61ec3529cc98b7f7ebb93b733336", 2.2], ["0xc926ddba8b7617dbc65712f20cf8e1b58b8598d3", 3.0], ["0xff4cd3826ecee12acd4329aada4a2d3419fc463c", 6.5], ["0x8c625ff57d8a4374784c7eff585dfdc42ccec974", 0.9], ["0xdf9ea6ec3b7109935ccb4fb267e15ac1fb077ab1", 0.4], ["0xf84d8d3863043d578b17c1f76dded6655d1f05fc", 0.1], ["0xf517639a8872e756ac98d3c65507d2ebc25cc032", 3.1], ["0x7b7f72a28fe109fa703eeed7984f2a8a68fedee2", 0.4]]; // маркет-мейкери: величезний обсяг — сигнал лише від $5M
const SW_SEED = ["4xY9T1Q7foJzJsJ6YZDSsfp9zkzeZsXnxd45SixduMmr", "4vw54BmAogeRV3vPKWyFet5yf8DTLcREzdSzx4rw9Ud9", "ardinRsN1mNYVeoJWTBsWeYeXvuR9UUDGMsCDKpb6AT", "CyaE1VxvBrahnPWkqm5VsdCvyS2QmNht2UFrKJHga54o", "DjM7Tu7whh6P3pGVBfDzwXAx2zaw51GJWrJE3PwtuN7s", "Bi4rd5FH5bYEN8scZ7wevxNZyNmKHdaBcvewdPFxYdLt", "862TYSvRYoiHAK3F3WwTRYAfuGiQaGdxedN9AGvRGWo2", "B32QbbdDAyhvUQzjcaM5j6ZVKwjCxAwGH5Xgvb9SJqnC", "5hAgYC8TJCcEZV7LTXAzkTrm7YL29YXyQQJPCNrG84zM", "78N177fzNJpp8pG49xDv1efYcTMSzo9tPTKEA9mAVkh2", "5ZuV8eqkvzYFVEKbLvGBdexL2tFv7E5BCd2HZpjqbdg", "9iaawVBEsFG35PSwd4PahwT8fYNQe9XYuRdWm872dUqY", "PMJA8UQDyWTFw2Smhyp9jGA6aTaP7jKHR7BPudrgyYN", "4DdrfiDHpmx55i4SPssxVzS9ZaKLb8qr45NKY9Er9nNh", "4fZFcK8ms3bFMpo1ACzEUz8bH741fQW4zhAMGd5yZMHu", "5dzH7gh5FjtrxUwtfBufJyTBA4fyCUGheZsdYQsE9vag", "CkPFGv2Wv1vwdWjtXioEgb8jhZQfs3eVZez3QCetu7xD", "EHg5YkU2SZBTvuT87rUsvxArGp3HLeye1fXaSDfuMyaf", "9cdZg6xR4c9kZiqKSzqjn4QHCXNQuC9HEWBzzMJ3mzqw", "DNsh1UfJdxmze6T6GV9QK5SoFm7HsM5TRNxVuwVgo8Zj", "951wq3qDowjKHaycrNaiRB5WpovYVKXnqhnrcKPh46zt", "DYAn4XpAkN5mhiXkRB7dGq4Jadnx6XYgu8L5b3WGhbrt", "YvEsBWpHK5PJ6Q8m4YrocwKeWys1NG67pbgi73UPnuX", "8MaVa9kdt3NW4Q5HyNAm1X5LbR8PQRVDc1W8NMVK88D5", "5B79fMkcFeRTiwm7ehsZsFiKsC7m7n1Bgv9yLxPp9q2X", "5t9xBNuDdGTGpjaPTx6hKd7sdRJbvtKS8Mhq6qVbo8Qz", "6KR7SorsUQtNH6CB6JpAnWCAKeTysa95iyXeWihdNeGT", "J9TYAsWWidbrcZybmLSfrLzryANf4CgJBLdvwdGuC8MB", "67Nwfi9hgwqhxGoovT2JGLU67uxfomLwQAWncjXXzU6U", "JAunzNqs3bVBcWDjDxfq9rgLzJMCadNXoaCgfzLGMtYs", "4BdKaxN8G6ka4GYtQQWk4G4dZRUTX2vQH9GcXdBREFUk", "GJA1HEbxGnqBhBifH9uQauzXSB53to5rhDrzmKxhSU65", "xyzfhxfy8NhfeNG3Um3WaUvFXzNuHkrhrZMD8dsStB6", "4yo9CUuTBbds9NFhZd4MzPiZZkUvveXdTnAH8qMsE8ku", "FqamE7xrahg7FEWoByrx1o8SeyHt44rpmE6ZQfT7zrve", "AVjEtg2ECYKXYeqdRQXvaaAZBjfTjYuSMTR4WLhKoeQN"];
const BTC_WHALES = ["bc1q5kvqgze3ryd78xw0txfluk8qpk4yklfrzag2wd", "bc1qd4ysezhmypwty5dnw7c8nqy5h5nxg0xqsvaefd0qn5kq32vwnwqqgv4rzr", "bc1q8yj0herd4r4yxszw3nkfvt53433thk0f5qst4g", "bc1qnpzv8j5q0m05s8axksa8z56mgr8h4crgpqz5mc", "bc1qe245yv8y64snrvu0sadvdfet6s496utdqzxe7t", "bc1qy3uw2kk45uj9vsy52rjfhydm2tnd6hreu8vha3", "bc1qthemhrvrfjprg8jgnph2pxvxl2phkznf3t77ph", "1LdRcdxfbSnmCYYNdeYpUnztiYzVfBEQeC", "bc1qjvwl8s36vpd22m7sxjfg7pencmfatspst4tpe5", "1AC4fMwgY8j9onSbXEWeH6Zan8QGMSdmtA", "bc1qhauqjz4wae4tr4f52pjze5fwsfvq44lm4ajr8y", "bc1qukw69mjxwp30adfqddv6gcyva26laxz562rhlk", "bc1q0j55cut9nd2c88tnnsfultdx696c8lt6n4n0su", "1Pzaqw98PeRfyHypfqyEgg5yycJRsENrE7", "bc1q3rmpl50ppalxsd7szg6w3wyu00s6e0c0wme6mz", "bc1qa48crqszqflx93ytzhwwr5lnkkjzaq9qg37mdd", "1LruNZjwamWJXThX2Y8C2d47QqhAkkc5os", "bc1q70wy90qqr4vh5js7mkull8t27uagvdhxvmaejh", "bc1qufj6y9n2l7r738n53gydte9j65qar6ja06m33m", "1EoGpcfUVYtLqptk2C8y31brTGfow3PJFM"];

// ---- v2.7: усі кити Hyperliquid (основні + додаткові + маркет-мейкери + твої /watch) ----
async function hlAll(env) {
  const w = await kvJSON(env, "watch", { hl: [], sol: [], btc: [] });
  const m = new Map();
  for (const [a, p] of [...HL_WHALES, ...HL_MORE]) m.set(a, { a, pnl: p, mm: false });
  for (const [a, p] of HL_MM) m.set(a, { a, pnl: p, mm: true });
  for (const a of w.hl || []) if (!m.has(a)) m.set(a, { a, pnl: null, mm: false, mine: true });
  return [...m.values()];
}
// ---- 🟠 Біткоїн-кити: рух від 500 BTC (mempool.space, без ключа) ----
async function btcStep(env, s, sigs, now, add, out) {
  const w = await kvJSON(env, "watch", { btc: [] });
  const list = [...new Set([...BTC_WHALES, ...(w.btc || [])])];
  const old = await kvJSON(env, "btc:bal", {}), cur = {}, ev = [];
  for (let i = 0; i < list.length; i += 5) {
    const r = await Promise.all(list.slice(i, i + 5).map(async (a) => [a, await getJSON(`https://mempool.space/api/address/${a}`, {}, 0)]));
    if (r.every(([, j]) => !j)) break; // сайт не відповідає — решту не чекаємо
    for (const [a, j] of r) if (j?.chain_stats) {
      const c = j.chain_stats, b = (c.funded_txo_sum - c.spent_txo_sum) / 1e8;
      cur[a] = b;
      if (old[a] != null && Math.abs(b - old[a]) >= 500) ev.push({ a, d: b - old[a], b });
    }
  }
  if (Object.keys(cur).length) await env.KV.put("btc:bal", JSON.stringify({ ...old, ...cur }));
  if (!ev.length || !s.whaleAlerts) return;
  out.push(`🟠 BTC-кити: ` + ev.map((e) => `${e.d > 0 ? "🟢 +" : "🔴 −"}${num(Math.round(Math.abs(e.d)))} BTC`).join(" · "));
  const inflow = ev.filter((e) => e.d > 0).reduce((a, e) => a + e.d, 0);
  if (inflow >= 1000) add("btcw:" + Math.floor(now / 36e5), null, { type: "btcw", src: "cg", ref: "bitcoin", sym: "BTC", p0: 0, needPx: true }, true);
}

// ---- 📡 Список спостереження: звичайні монети й акції з ранніми ознаками — чекаємо, коли рушать ----
const WL_TYPES = { scan: "🔎 тихий набір (обсяг росте, ціна стоїть)", pre8: "🔮 інтерес+гроші 8–10", pre5: "🔮 інтерес+гроші 5–7", pre3: "🔮 інтерес+гроші 3–4", interest: "👀 шукають", acc: "🧲 накопичення", oi: "📊 ф'ючерси: набирають позиції", whale: "🐳 кити відкривають лонг", stk8: "📈 акція 8–10", stk5: "📈 акція 5–7", list: "🏦 новий лістинг", btcw: "🟠 біткоїн-кити накопичують" };
async function wlAdd(env, sig, now) {
  if (!WL_TYPES[sig.type] || !sig.sym) return;
  const wl = await kvJSON(env, "wl", {});
  const k = (sig.src === "stk" ? "s:" : "c:") + String(sig.sym).toUpperCase();
  const o = (wl[k] ||= { sym: String(sig.sym).toUpperCase(), kind: sig.src === "stk" ? "s" : "c", ts: now, p0: sig.p0 || null, why: {}, url: sig.url });
  o.why[sig.type] = now; o.last = now;
  if (!o.p0 && sig.p0) o.p0 = sig.p0;
  await env.KV.put("wl", JSON.stringify(wl));
}
async function wlStep(env, s, sigs, now, add, loud) {
  const wl = await kvJSON(env, "wl", {});
  for (const [k, o] of Object.entries(wl)) if (now - o.last > 7 * 864e5) delete wl[k];
  const items = Object.entries(wl);
  if (!items.length) return;
  const T = await getJSON("https://api.mexc.com/api/v3/ticker/24hr", {}, 0);
  const mx = {};
  for (const t of Array.isArray(T) ? T : []) if (t.symbol.endsWith("USDT")) mx[t.symbol.slice(0, -4)] = t;
  // кити по монеті — для пріоритету
  const hl = (await kvJSON(env, "hl:snap", { agg: {} })).agg || {};
  let stq = 0;
  for (const [k, o] of items) {
    let p = null, ch = null, vol = null;
    if (o.kind === "c" && mx[o.sym]) { p = +mx[o.sym].lastPrice; ch = +mx[o.sym].priceChangePercent * 100; vol = +mx[o.sym].quoteVolume; }
    else if (o.kind === "s" && env.FINNHUB_KEY && usMarket(now) && stq < 15) {
      stq++;
      const q = await getJSON(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(o.sym)}&token=${env.FINNHUB_KEY}`, {}, 0);
      if (q?.c > 0) { p = q.c; ch = q.dp; }
    }
    if (!(p > 0)) continue;
    if (!o.p0) o.p0 = p;
    if (vol != null) { o.vols = [...(o.vols || []), vol].slice(-24); }
    o.px = p; o.ch = ch;
    const x = p / o.p0, volBase = o.vols && o.vols.length >= 3 ? Math.min(...o.vols.slice(0, -1)) : null;
    const volUp = vol != null && volBase ? vol / volBase : null;
    const thr = o.kind === "s" ? { x: 1.08, ch: 5 } : { x: 1.15, ch: 10 };
    if (o.fired || !(x >= thr.x && ch >= thr.ch) || (volUp != null && volUp < 1.3)) continue;
    o.fired = now;
    const reasons = Object.entries(o.why).sort((a, b) => a[1] - b[1]).map(([t, ts]) => `• ${WL_TYPES[t]} (${agoTxt(now - ts)})`);
    const w = hl[o.sym];
    if (w && w.L > w.S * 1.5) reasons.push(`• 🐳 кити Hyperliquid переважно в лонгу (${usd(w.L)} проти ${usd(w.S)})`);
    const sig = { type: "wl", src: o.kind === "s" ? "stk" : "cg", ref: o.kind === "s" ? o.sym : o.sym.toLowerCase(), sym: o.sym, p0: p, url: o.url, nWhy: reasons.length, ...(s.rocketAlerts ? { gr: "r", sent: true } : {}) };
    if (!add("wl:" + k + ":" + Math.floor(now / 864e5), null, sig, true)) continue;
    if (s.rocketAlerts) await loud(`🚀📡 <b>СИЛЬНИЙ СИГНАЛ: ${o.url ? `<a href="${esc(o.url)}">${esc(o.sym)}</a>` : esc(o.sym)}</b> ${o.kind === "s" ? "📈 акція" : "🪙 крипта"}\n${LINE}\n` +
      `📍 Потрапила в список спостереження ${agoTxt(now - o.ts)}\n💵 Тоді: ${fp(o.p0)} → зараз ${fp(p)} (${pct((x - 1) * 100)})\n📊 За добу ${pct(ch)}${volUp ? ` · обсяг ×${volUp.toFixed(1)}` : ""}\n${LINE}\n` +
      `Чому була в списку:\n${reasons.join("\n")}\n${LINE}\n👉 Вхід ${fp(p)} · ціль +20% (${fp(p * 1.2)}) · стоп −10% (${fp(p * 0.9)})\n🔔 Напишу 🎯 ФІКСУЙ або 🔴 ВИХОДЬ`);
  }
  await env.KV.put("wl", JSON.stringify(wl));
}
async function wlView(env) {
  const wl = await kvJSON(env, "wl", {});
  const L = Object.values(wl).sort((a, b) => Object.keys(b.why).length - Object.keys(a.why).length || b.last - a.last).slice(0, 20);
  if (!L.length) return "📡 Список спостереження порожній — монети потрапляють сюди з ранніми ознаками (🔮, кити, накопичення, ф'ючерси).";
  return `📡 <b>Список спостереження</b> · ${Object.keys(wl).length} монет/акцій\nЧекаю, коли рушать: крипта +15% і +10% за добу, акції +8% і +5%\n<pre>${esc(
    pad("Актив", 8) + pad("Ознак", 6, 1) + pad("Від", 7, 1) + pad("Зміна", 8, 1) + "\n" +
    L.map((o) => pad(o.sym.slice(0, 8), 8) + pad(String(Object.keys(o.why).length), 6, 1) + pad(agoTxt(Date.now() - o.ts).replace(" тому", "").replace(" год", "г").replace(" дні", "д").replace(" хв", "хв"), 7, 1) +
      pad(o.px && o.p0 ? pct((o.px / o.p0 - 1) * 100) : "—", 8, 1)).join("\n"))}</pre>\n` +
    L.slice(0, 8).map((o) => `• <b>${esc(o.sym)}</b>: ${Object.keys(o.why).map((t) => WL_TYPES[t]).join(", ")}${o.fired ? " · 📡 вже рушила" : ""}`).join("\n");
}
// ---- /watch: власні гаманці ----
async function watchCmd(env, text) {
  const [cmd, addr] = text.trim().split(/\s+/);
  const w = await kvJSON(env, "watch", { hl: [], sol: [], btc: [] });
  if (!addr) return `✍️ <b>Мої гаманці</b>\n🟣 Hyperliquid: ${w.hl.length} · 🟢 Solana: ${w.sol.length} · 🟠 Bitcoin: ${w.btc.length}\n\nДодати: <code>/watch адреса</code>\nПрибрати: <code>/unwatch адреса</code>`;
  const kind = /^0x[0-9a-fA-F]{40}$/.test(addr) ? "hl" : /^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,62}$/.test(addr) ? "btc" : /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr) ? "sol" : null;
  if (!kind) return "❌ Не впізнав адресу. Підходять: Hyperliquid (0x…), Bitcoin (bc1… / 1… / 3…), Solana.";
  const a = kind === "hl" ? addr.toLowerCase() : addr, name = { hl: "🟣 Hyperliquid", sol: "🟢 Solana", btc: "🟠 Bitcoin" }[kind];
  if (cmd === "/unwatch") { w[kind] = w[kind].filter((x) => x !== a); await env.KV.put("watch", JSON.stringify(w)); return `🗑 Прибрав ${name}: <code>${a}</code>`; }
  if (!w[kind].includes(a)) w[kind].push(a);
  await env.KV.put("watch", JSON.stringify(w));
  return `✅ Стежу: ${name} <code>${a}</code>\n${kind === "hl" ? "Великі зміни позицій — у сповіщеннях 🐳 (кожні 30 хв)." : kind === "sol" ? "Покупки — у сповіщеннях 🐋 (кожні 5 хв)." : "Рух від 500 BTC — у сповіщеннях 🟠 (кожні 30 хв)."}`;
}
// ---- статистика по гаманцях: хто реально приносить ікси ----
function walletStats(sigs) {
  const st = {};
  for (const g of sigs) if ((g.type === "smart" || g.type === "smart2") && Array.isArray(g.ws) && g.path && Object.keys(g.path).length >= 2) {
    const win = pathMax(g) >= 2;
    for (const w of g.ws) { const o = (st[w] ||= [0, 0]); o[1]++; if (win) o[0]++; }
  }
  return st;
}


// ---- 🏆 Рейтинг можливостей (Alpha Engine): одна оцінка 0–100 з усіх джерел ----
// v3.1: кожне джерело — окрема група і дає бали один раз. Для 🌱 і 🟡 потрібні 2+ різні групи (виняток — підтверджене приховане накопичення).
// W 🐋 гаманці Solana (0–30) · H 🐳 кити (−20…+20) · I 🔮 інтерес (0–15) · M 💰 гроші (0–15) · B 🐸 поведінка мемкоїна (0–10)
// 📡 список спостереження балів не дає: він складається з тих самих джерел. Вага залежить від свіжості даних.
const AL_KEYS = ["e", "a", "m", "d"];
const AL_CAT = { e: "🌱 Зародження", a: "🟡 Накопичення", m: "🚀 Розгін", d: "🔴 Ризик виходу" };
const AL_VER = 31;
function alphaCalc({ pre, wl, hl, st, sigs, mx, now }) {
  const items = new Map();
  const get = (k, base) => items.get(k) || (items.set(k, { k, sc: 0, why: [], g: {}, ...base }), items.get(k));
  const pt = (o, grp, v, why) => { if (!v) return; o.sc += v; if (v > 0) o.g[grp] = (o.g[grp] || 0) + v; if (why) o.why.push(why); };
  for (const [L, ts] of [[pre.c || [], pre.cts], [pre.s || [], pre.sts]]) {
    const age = now - (ts || 0), w = freshW(age), old = staleTxt(age);
    if (!w) continue;
    for (const x of L) {
      const o = get((x.kind === "s" ? "s:" : "c:") + x.sym, { sym: x.sym, kind: x.kind === "s" ? "s" : "c", px: x.px, ch: x.ch24, url: x.url });
      if (x.I) pt(o, "I", x.I * 3.75 * w, `🔮 інтерес ${x.I}/4${old}`);
      if (x.M) { pt(o, "M", x.M * 3.75 * w, `💰 гроші ${x.M}/4${old}`); o.M = x.M; }
    }
  }
  // кити Hyperliquid: частка в лонгу + нові позиції = одна група
  const hts = Object.values(hl.t || {}).sort((a, b) => a - b), hAge = now - (hts.length ? hts[hts.length >> 1] : hl.ts || 0), hW = freshW(hAge);
  if (hW) {
    const opens = {};
    for (const e of hl.ev || []) if (now - e.t < 4 * 36e5) (opens[e.c + "|" + e.s] ||= new Set()).add(e.a);
    for (const [c, a] of Object.entries(hl.agg || {})) {
      if (a.L + a.S < 1e6) continue;
      const share = a.L / (a.L + a.S), oL = opens[c + "|ЛОНГ"]?.size || 0, oS = opens[c + "|ШОРТ"]?.size || 0;
      const v = Math.max(-20, Math.min(20, (share - 0.5) * 24 + Math.min(10, oL * 4) - Math.min(10, oS * 4))) * hW;
      if (Math.abs(v) < 5) continue; // немає помітної переваги
      const o = get("c:" + c, { sym: c, kind: "c", px: a.px, url: `https://app.hyperliquid.xyz/trade/${encodeURIComponent(c)}` });
      pt(o, "H", v, `🐳 ${v > 0 ? "ЛОНГ" : "ШОРТ"}${staleTxt(hAge)}`);
      o.whale = v;
    }
  }
  // свіжа ціна й зміна за добу
  for (const o of items.values()) {
    if (o.kind !== "c") continue;
    const t = mx[o.sym];
    if (t) { o.px = +t.lastPrice; o.ch = +t.priceChangePercent * 100; }
    const w = wl["c:" + o.sym];
    if (w?.p0 && o.px) o.x = o.px / w.p0;
  }
  // мемкоїни Solana
  const T = (v) => (typeof v === "number" ? v : v?.t || 0), sW = freshW(now - (st.ok || 0)), sOld = staleTxt(now - (st.ok || 0));
  const memeSig = new Map(), lastBy = new Map(), hid = new Set();
  for (const g of sigs) {
    if (g.src !== "gt" || !g.tok || !MEME_TYPES.has(g.type) || now - g.ts > 72 * 36e5) continue;
    const f = memeSig.get(g.tok); if (!f || g.ts < f.ts) memeSig.set(g.tok, g);
    const l = lastBy.get(g.tok); if (g.last && (!l || (g.lt || 0) > (l.lt || 0))) lastBy.set(g.tok, g);
    if (g.type === "hid" && now - g.ts <= 6 * 36e5) hid.add(g.tok);
  }
  for (const mint of new Set([...Object.keys(st.buys || {}), ...Object.keys(st.sells || {}), ...memeSig.keys()])) {
    const g = memeSig.get(mint), latest = lastBy.get(mint);
    if (!g || !latest || freshW(now - (latest.lt || 0)) === 0) continue; // без свіжої ціни не показуємо
    const x = latest.last / g.p0, pk = pathMax(g, 72), liq = latest.liq || g.liq || 0;
    if (g.rug || latest.rug || x <= 0.2) continue; // мертва монета — користі від неї немає
    const buys = Object.entries(st.buys?.[mint] || {}).filter(([w, v]) => now - T(v) <= 4 * 36e5 && (st.net?.[mint]?.[w] || 0) > 0);
    const sells = Object.entries(st.sells?.[mint] || {}).filter(([, v]) => now - T(v) <= 2 * 36e5);
    const o = get("m:" + mint, { sym: g.sym, kind: "m", url: g.url || `https://dexscreener.com/solana/${mint}`, tok: mint, px: latest.last });
    o.x = x; o.pk = pk; o.ch = (x - 1) * 100; o.hid = hid.has(mint); o.nb = buys.length;
    if (buys.length) pt(o, "W", Math.min(30, buys.length * 10) * sW, sW ? `🐋 ${buys.length} розумн. гаманці купують${sOld}` : null);
    if (sells.length && sW) { pt(o, "W", -sells.length * 10 * sW, `🔻 ${sells.length} розумн. гаманці продають${sOld}`); o.sells = sells.length; }
    const types = new Set(sigs.filter((q) => q.tok === mint && now - q.ts <= 72 * 36e5).map((q) => q.type));
    if (types.has("early") || types.has("rocket") || types.has("meme")) pt(o, "B", 10, `🐸 росте покупців і обсяг`);
    if (types.has("viral")) pt(o, "I", 10, "🔮 віральна тема");
    if (o.hid) o.why.unshift("🧪 приховане накопичення");
    if (liq < 20000) { o.sc -= 15; o.why.push("⚠️ мала ліквідність"); }
    if (g.fake) { o.sc -= 20; o.why.push("⚠️ схоже на накрутку"); }
    if (g.org != null && g.org < 20) o.sc -= 10;
  }
  // Anti-FOMO і стадії
  const L = [];
  for (const o of items.values()) {
    if (!(o.px > 0)) continue; // без ціни не показуємо
    const ch = o.ch ?? 0, G = Object.keys(o.g).filter((k) => o.g[k] > 0), late = (o.x ?? 1) >= 1.5 || (o.pk ?? 1) >= 1.5 || ch >= 50;
    if (ch > 50) { o.sc -= 20; o.why.push("🔥 вже сильно виросла"); } else if (ch > 20) { o.sc -= 10; o.why.push("🔥 вже виросла"); }
    o.sc = Math.max(0, Math.min(100, Math.round(o.sc))); o.n = G.length;
    const two = G.length >= 2 || o.hid;
    if (o.sells >= 2 || (o.pk >= 2 && o.x <= o.pk * 0.6) || (o.whale <= -10 && ch <= -3 && G.some((k) => k !== "H"))) {
      o.cat = "d";
      o.why = o.why.filter((w) => !w.startsWith("🐸")); // у ризику пояснюємо саме ризик
      if (o.pk >= 2 && o.x <= o.pk * 0.6) o.why.unshift(`📉 ${pct((o.x / o.pk - 1) * 100)} від піку`);
    }
    else if ((o.kind === "m" ? ch >= 30 : ch >= 8) && o.sc >= 15 && G.some((k) => k !== "H")) o.cat = "m";
    else if (late || !two || o.sc < 20) continue;
    else o.cat = o.hid || o.nb >= 2 || o.M >= 2 ? "a" : "e";
    L.push(o);
  }
  const out = { ts: now, ver: AL_VER };
  for (const c of AL_KEYS) out[c] = L.filter((o) => o.cat === c).sort((a, b) => (c === "d" ? a.sc - b.sc : b.sc - a.sc)).slice(0, 10);
  return out;
}
async function alphaStep(env, s, sigs, now, add) {
  const [pre, wl, hl, st, T] = await Promise.all([kvJSON(env, "pre", {}), kvJSON(env, "wl", {}), kvJSON(env, "hl:snap", { agg: {}, ev: [] }), kvJSON(env, "sw:st", { buys: {}, sells: {}, net: {} }), getJSON("https://api.mexc.com/api/v3/ticker/24hr", {}, 0)]);
  const mx = {};
  for (const t of Array.isArray(T) ? T : []) if (t.symbol.endsWith("USDT")) mx[t.symbol.slice(0, -4)] = t;
  const out = alphaCalc({ pre, wl, hl, st: s.memes ? st : { buys: {}, sells: {}, net: {} }, sigs: s.memes ? sigs : [], mx, now });
  await env.KV.put("alpha", JSON.stringify(out));
  // перевірка результатів: топ-3 кожного розділу тихо записуємо як сигнали (раз на добу на монету)
  const day = Math.floor(now / 864e5);
  for (const c of AL_KEYS) for (const o of out[c].slice(0, 3)) {
    if (!(o.px > 0)) continue;
    const sig = o.kind === "m" ? { type: "al_" + c, src: "gt", ref: o.tok, tok: o.tok, sym: o.sym, p0: o.px, url: o.url, sc: o.sc, ver: AL_VER }
      : { type: "al_" + c, src: o.kind === "s" ? "stk" : "cg", ref: o.kind === "s" ? o.sym : o.sym.toLowerCase(), sym: o.sym, p0: o.px, url: o.url, sc: o.sc, ver: AL_VER };
    add(`al:${c}:${o.k}:${day}`, null, sig, true);
  }
}
async function alphaView(env) {
  const a = await kvJSON(env, "alpha", null);
  if (!a?.ts || a.ver !== AL_VER) return "🏆 Рейтинг ще рахується — з'явиться після найближчого повного запуску (до 30 хв).";
  const row = (o, i) => `${i + 1}. <a href="${esc(o.url || "")}">${esc(o.sym)}</a> <b>${o.sc}</b>${o.kind === "s" ? " 📈" : o.kind === "m" ? " 🐸" : ""}${o.ch != null ? ` · ${pct(o.ch)}` : ""}\n    ${esc(o.why.slice(0, 3).join(" · "))}`;
  const sigs = await kvJSON(env, "sig:list", []);
  const bt = AL_KEYS.map((c) => {
    const G = sigs.filter((g) => g.type === "al_" + c && g.ver === AL_VER && g.path);
    const med = (h) => { const v = G.map((g) => g.path[h]).filter((x) => x != null).sort((x, y) => x - y); return v.length ? fx(v[Math.floor(v.length / 2)]) : "—"; };
    return pad(AL_CAT[c].split(" ")[0], 4) + pad(String(G.length), 5, 1) + pad(med(1), 7, 1) + pad(med(4), 7, 1) + pad(med(24), 7, 1) + pad(med(168), 7, 1);
  });
  return `🏆 <b>Рейтинг можливостей</b> · ${ago(a.ts)}\n${LINE}\n` +
    (AL_KEYS.slice(0, 3).every((c) => !a[c].length) ? "Сильних сигналів зараз немає. Це нормально: слабкі не показую.\n" + LINE + "\n" : "") + AL_KEYS.map((c) => `<b>${AL_CAT[c]}</b>\n` + (a[c].length ? a[c].slice(0, 5).map(row).join("\n") : "    — поки нічого")).join(`\n${LINE}\n`) +
    `\n${LINE}\n📊 <b>Перевірка</b> (медіана, ×1 = ціна в момент рейтингу)\n<pre>${esc(pad("", 4) + pad("шт", 5, 1) + pad("1 год", 7, 1) + pad("4 год", 7, 1) + pad("доба", 7, 1) + pad("7 дн", 7, 1) + "\n" + bt.join("\n"))}</pre>` +
    "\n💡 Число — сила сигналу, а не ймовірність росту. Не порада купувати.";
}


// =====================================================================
// v2.9 — 📲 Telegram Mini App + доступ для людей, яким ти дозволиш
// =====================================================================
const APP_URL = "https://trend-radar-bot.slavyan643.workers.dev/app";
const appBtn = (text = "📲 Відкрити радар") => ({ text, web_app: { url: APP_URL } });
async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", typeof key === "string" ? new TextEncoder().encode(key) : key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(data)));
}
// перевірка підпису Telegram (initData): лише справжній Telegram-користувач, підпис не старший за 2 доби
async function tgUser(env, initData) {
  try {
    const p = new URLSearchParams(initData || ""), hash = p.get("hash");
    if (!hash) return null;
    p.delete("hash");
    const dcs = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("\n");
    const secret = await hmac("WebAppData", env.TG_TOKEN);
    const calc = [...(await hmac(secret, dcs))].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (calc !== hash) return null;
    if (Date.now() / 1000 - +p.get("auth_date") > 2 * 86400) return null;
    return JSON.parse(p.get("user") || "null");
  } catch { return null; }
}
async function appAccess(env, initData) {
  const u = await tgUser(env, initData);
  if (!u) return null;
  if (String(u.id) === String(env.TG_CHAT)) return { u, owner: true };
  const users = await kvJSON(env, "users", {});
  return users[u.id] ? { u, owner: false } : null;
}
const uName = (u) => [u.first_name, u.last_name].filter(Boolean).join(" ") + (u.username ? ` (@${u.username})` : "");
// гучні — також людям з доступом, у кого ввімкнено
async function loudUsers(env, text, png) {
  const users = await kvJSON(env, "users", {});
  for (const [id, x] of Object.entries(users)) if (x.alerts && !(png && (await sendCard(env, id, png, text))?.ok)) await tg(env, "sendMessage", { chat_id: id, text: text.slice(0, 4096), parse_mode: "HTML", disable_web_page_preview: true, reply_markup: { inline_keyboard: [[appBtn("📲 Відкрити")]] } });
}
async function setMenu(env, chatId) {
  await tg(env, "setChatMenuButton", { chat_id: chatId, menu_button: { type: "web_app", text: "📲 Радар", web_app: { url: APP_URL } } });
}
// /start від інших людей: запит власнику з кнопками ✅ / ❌
async function guestMessage(env, m) {
  const u = m.from || {}, users = await kvJSON(env, "users", {});
  if (users[u.id]) return tg(env, "sendMessage", { chat_id: m.chat.id, text: "📡 <b>Радар хайпу</b>\nНатисни кнопку, щоб відкрити.", parse_mode: "HTML", reply_markup: { inline_keyboard: [[appBtn()]] } });
  const req = await kvJSON(env, "users:req", {});
  if (req[u.id] && Date.now() - (req[u.id].t || req[u.id]) < 864e5) return tg(env, "sendMessage", { chat_id: m.chat.id, text: "⏳ Запит уже надіслано. Чекай підтвердження." });
  req[u.id] = { t: Date.now(), name: uName(u) };
  await env.KV.put("users:req", JSON.stringify(req));
  await tg(env, "sendMessage", { chat_id: m.chat.id, text: "👋 Це приватний радар. Я надіслав запит власнику — коли він дозволить, тут з'явиться кнопка «📲 Радар»." });
  await tg(env, "sendMessage", { chat_id: env.TG_CHAT, text: `🔑 <b>Запит на доступ</b>\n👤 ${esc(uName(u))}\nID: <code>${u.id}</code>`, parse_mode: "HTML",
    reply_markup: { inline_keyboard: [[{ text: "✅ Дозволити", callback_data: `acc:${u.id}` }, { text: "❌ Відмовити", callback_data: `rej:${u.id}` }]] } });
}
async function accessCallback(env, d, chat, mid) {
  const [act, id] = d.split(":");
  const users = await kvJSON(env, "users", {}), req = await kvJSON(env, "users:req", {});
  const nm = req[id]?.name;
  delete req[id];
  await env.KV.put("users:req", JSON.stringify(req));
  if (act === "rej") { await edit(env, chat, mid, `❌ Доступ не надано (ID ${esc(id)}).`); return; }
  if (act === "del") { delete users[id]; await env.KV.put("users", JSON.stringify(users)); await tg(env, "setChatMenuButton", { chat_id: id, menu_button: { type: "default" } }); await edit(env, chat, mid, `🗑 Доступ забрано (ID ${esc(id)}).`); return; }
  users[id] = { name: nm || `ID ${id}`, ts: Date.now(), alerts: true };
  await env.KV.put("users", JSON.stringify(users));
  await setMenu(env, id);
  await tg(env, "sendMessage", { chat_id: id, text: "✅ <b>Доступ відкрито!</b>\nТисни «📲 Радар» внизу або кнопку нижче. Гучні сигнали 🚀 приходитимуть сюди.", parse_mode: "HTML", reply_markup: { inline_keyboard: [[appBtn()]] } });
  await edit(env, chat, mid, `✅ Доступ надано: ${esc(users[id].name)}\nКерувати — у мініаппі ⚙️ або кнопкою нижче.`, [[{ text: "🗑 Забрати доступ", callback_data: `del:${id}` }]]);
}
// ---- дані для мініаппа одним запитом ----
async function appData(env, acc) {
  const now = Date.now();
  const [sigs, alpha, wl, hl, st, sw, pf, users] = await Promise.all([kvJSON(env, "sig:list", []), kvJSON(env, "alpha", {}), kvJSON(env, "wl", {}), kvJSON(env, "hl:snap", { agg: {}, ev: [], p: {} }),
    kvJSON(env, "sw:st", { buys: {}, sells: {} }), kvJSON(env, "sw:w", { w: {}, done: {} }), kvJSON(env, "pf", null), kvJSON(env, "users", {})]);
  const pathOf = (o) => {
    const g = sigs.filter((x) => x.path && (o.kind === "m" ? x.tok === o.tok : String(x.sym).toUpperCase() === o.sym && x.src !== "gt")).sort((a, b) => a.ts - b.ts)[0];
    return g ? [[0, 1], ...Object.entries(g.path).map(([h, v]) => [+h, +v]).sort((a, b) => a[0] - b[0])] : null;
  };
  const AL = {};
  for (const c of AL_KEYS) AL[c] = (alpha[c] || []).map((o) => ({ ...o, cat: c, path: pathOf(o) }));
  const alphaBt = AL_KEYS.map((c) => {
    const G = sigs.filter((g) => g.type === "al_" + c && g.ver === AL_VER && g.path);
    const med = (h) => { const v = G.map((g) => g.path[h]).filter((x) => x != null).sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] : null; };
    return { c: { e: "🌱", a: "🟡", m: "🚀", d: "🔴" }[c], n: G.length, v: [med(1), med(4), med(24), med(168)] };
  });
  const T = (v) => (typeof v === "number" ? v : v?.t || 0);
  const symOf = (mint) => sigs.find((g) => g.tok === mint) || null;
  const buys = Object.entries(st.buys || {}).map(([mint, o]) => {
    const e = Object.values(o), g = symOf(mint);
    return { mint, n: e.length, usd: e.reduce((a, v) => a + (v?.usd || 0), 0), t: Math.max(...e.map(T)), sells: Object.keys(st.sells?.[mint] || {}).length, sym: g?.sym || mint.slice(0, 4) + "…" + mint.slice(-4), url: g?.url || `https://dexscreener.com/solana/${mint}` };
  }).sort((a, b) => b.n - a.n || b.t - a.t).slice(0, 15);
  const scores = Object.entries(walletScores(sigs)).sort((a, b) => b[1].score - a[1].score).slice(0, 12).map(([w, o]) => ({ w, ...o }));
  const stats = Object.keys(SIG_TYPES).filter((t) => t !== "ctrl").map((t) => { const s = typeStats(sigs, t); return { t: SHORT[t] || t, n: s.n, win: s.n1 ? s.win1 : null, med: s.n1 ? s.med1 : null, x2: s.n1 ? s.x2 : null }; }).filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
  const pfRows = pf ? PF_TYPES.filter((t) => pf.types[t]).map((t) => { const P = pf.types[t], eq = pfEq(P); return { t: SHORT[t] || t, chg: (eq / PF_START - 1) * 100, n: P.closed.length, win: P.closed.length ? Math.round((P.closed.filter((c) => c.pnl > 0).length / P.closed.length) * 100) : null }; }) : [];
  const s = acc.owner ? await settings(env) : null;
  return {
    now, version: VERSION, me: { owner: acc.owner, name: acc.u.first_name },
    alpha: AL, alphaBt,
    wl: Object.values(wl).sort((a, b) => Object.keys(b.why).length - Object.keys(a.why).length || b.last - a.last).slice(0, 30).map((o) => ({ sym: o.sym, n: Object.keys(o.why).length, why: Object.keys(o.why).map((t) => WL_TYPES[t]), chg: o.px && o.p0 ? (o.px / o.p0 - 1) * 100 : null, since: agoTxt(now - o.ts), fired: !!o.fired })),
    whales: { n: hl.ok ?? Object.keys(hl.p || {}).length, agg: Object.entries(hl.agg || {}).map(([c, o]) => ({ c, ...o })).sort((a, b) => b.L + b.S - (a.L + a.S)).slice(0, 15), ev: (hl.ev || []).slice(-12).reverse() },
    smart: { seed: SW_SEED.length, mine: ((await kvJSON(env, "watch", { sol: [] })).sol || []).length, found: smartList(sw).length, buys, scores },
    coins: await kvJSON(env, "cn:last", null),
    mine: sigs.filter((g) => g.sent && g.v33 && ["g", "r", "x", "s"].includes(g.gr)).slice(-60).reverse().map((g) => ({ sym: g.sym, gr: g.gr, ts: g.ts, p0: g.p0, p: g.last || g.p0, x: (rel(g, g.last || g.p0) - 1) * 100, dir: g.dir || 1, res: g.res ?? null, done: !!g.exitSent, half: !!g.half, tp: g.E ? g.p0 * (g.dir < 0 ? 2 - g.E.tp : g.E.tp) : null, sl: g.E ? (g.half ? g.p0 : g.p0 * (g.dir < 0 ? 2 - g.E.sl : g.E.sl)) : null, why: g.why || null, url: g.url })),
    fresh: sigs.filter((g) => (g.type === "cn_n" || g.type === "list") && now - g.ts < 3 * 864e5).slice(-8).reverse().map((g) => ({ sym: g.sym, ts: g.ts, p: g.last || g.p0, x: ((g.last || g.p0) / g.p0 - 1) * 100, url: g.url })),
    defi: await kvJSON(env, "ll:tvl", null).then((o) => (o ? Object.entries(o.t).filter(([, v]) => v[1] >= 5 || v[2] >= 15).sort((a, b) => b[1][2] - a[1][2]).slice(0, 12).map(([k, v]) => ({ sym: k, tvl: v[0], d1: v[1], d7: v[2] })) : [])), stats, grades: gradeStats(newOnly(sigs)), sum: sumStats(sigs), pf: pfRows, scan: await kvJSON(env, "sc:last", null),
    settings: s ? Object.entries(ALERTS).map(([k, t]) => ({ k, t, on: !!s[k] })) : null,
    users: acc.owner ? Object.entries(users).map(([id, x]) => ({ id, ...x })) : null,
  };
}
async function appApi(env, req, path) {
  const b = await req.json().catch(() => ({}));
  const acc = await appAccess(env, b.initData);
  if (!acc) return new Response("forbidden", { status: 403 });
  if (path === "/api/data") return new Response(JSON.stringify(await appData(env, acc)), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (!acc.owner) return new Response("forbidden", { status: 403 });
  if (path === "/api/set" && b.k in ALERTS) {
    const raw = await kvJSON(env, "settings", {});
    raw[b.k] = !!b.v;
    await env.KV.put("settings", JSON.stringify(raw));
    return new Response("ok");
  }
  if (path === "/api/user") {
    const users = await kvJSON(env, "users", {});
    if (users[b.id]) { users[b.id].alerts = !!b.alerts; await env.KV.put("users", JSON.stringify(users)); }
    return new Response("ok");
  }
  return new Response("not found", { status: 404 });
}


// =====================================================================
// v3.0 — 🔎 сканер дрібних монет MEXC (тихий набір / розгін) і 🟦 мемкоїни Base та BSC (Birdeye, за ключем)
// =====================================================================
const SC_LEV = /(3L|3S|5L|5S)$/;
const SC_STABLE = /^(USDC|USDT|FDUSD|TUSD|DAI|USDE|PYUSD|USD1|EUR|EURC|BUSD|USDP|XAUT|PAXG)$/;
async function scanStep(env, s, sigs, now, add, loud, out) {
  const T = await getJSON("https://api.mexc.com/api/v3/ticker/24hr", {}, 0);
  if (!Array.isArray(T)) return;
  const cur = {};
  for (const t of T) {
    if (!t.symbol.endsWith("USDT")) continue;
    const sym = t.symbol.slice(0, -4), qv = +t.quoteVolume, p = +t.lastPrice;
    if (!(p > 0) || qv < 5e4 || qv > 5e7 || SC_LEV.test(sym) || SC_STABLE.test(sym)) continue; // лише дрібні: обсяг $50K…$50M за добу
    cur[sym] = [+p.toPrecision(8), Math.round(qv), +(+t.priceChangePercent * 100).toFixed(1)];
  }
  const H = await kvJSON(env, "sc:hist", []);
  H.push({ ts: now, d: cur });
  while (H.length > 40) H.shift();
  await env.KV.put("sc:hist", JSON.stringify(H));
  const at = (ago) => { const t = now - ago; let best = null; for (const h of H) if (h.ts <= t + 4 * 6e4 && (!best || h.ts > best.ts)) best = h; return best && now - best.ts >= ago * 0.8 ? best : null; };
  const h3 = at(3 * 36e5), h30 = at(30 * 6e4);
  const quiet = [], pumps = [];
  const mk = (sym) => `https://www.mexc.com/exchange/${sym}_USDT`;
  for (const [sym, [p, qv, ch24]] of Object.entries(cur)) {
    // 🔎 тихий набір: за 3 год добовий обсяг виріс у 1.6+ раза, а ціна стоїть (±5%), за добу не більше +15%
    const o3 = h3?.d[sym];
    if (o3 && qv >= 2e5 && qv / o3[1] >= 1.6 && Math.abs(p / o3[0] - 1) <= 0.05 && ch24 <= 15 && !(SENT["scq:" + sym] && now - SENT["scq:" + sym] < 864e5)) {
      SENT["scq:" + sym] = now;
      add("scq:" + sym + ":" + Math.floor(now / 864e5), null, { type: "scan", src: "cg", ref: sym.toLowerCase(), sym, p0: p, url: mk(sym), vx: +(qv / o3[1]).toFixed(1), sent: !s.onlyLoud, gr: "y" }, true);
      quiet.push(`🔎 <a href="${mk(sym)}">${esc(sym)}</a> · обсяг ×${(qv / o3[1]).toFixed(1)} за 3 год · ціна ${pct((p / o3[0] - 1) * 100)} · ${usd(qv)}/доба`);
    }
    // ⚡ розгін: +12% за 30 хв і обсяг прискорюється
    const o30 = h30?.d[sym];
    if (o30 && qv >= 1.5e5 && p / o30[0] >= 1.12 && qv / o30[1] >= 1.1 && ch24 < 80 && !(SENT["scp:" + sym] && now - SENT["scp:" + sym] < 12 * 36e5)) {
      SENT["scp:" + sym] = now;
      const before = sigs.find((g) => g.type === "scan" && g.sym === sym && now - g.ts <= 48 * 36e5);
      add("scp:" + sym + ":" + Math.floor(now / 432e5), null, { type: before ? "pumpq" : "pump", src: "cg", ref: sym.toLowerCase(), sym, p0: p, url: mk(sym), sent: !!(before && s.rocketAlerts) || !s.onlyLoud, gr: before && s.rocketAlerts ? "r" : "y" }, true);
      pumps.push({ sym, p, x: p / o30[0], qv, ch24, before });
    }
  }
  for (const x of pumps.sort((a, b) => b.x - a.x).slice(0, 5)) {
    if (x.before && s.rocketAlerts) await loud(`🚀⚡ <b>СИЛЬНИЙ СИГНАЛ: <a href="${mk(x.sym)}">${esc(x.sym)}</a></b>\n${LINE}\n` +
      `🔎 ${agoTxt(now - x.before.ts)} бачив тихий набір (обсяг ×${x.before.vx || "?"}) — тепер ціна пішла\n💵 ${fp(x.before.p0)} → ${fp(x.p)} (${pct((x.p / x.before.p0 - 1) * 100)})\n` +
      `⚡ За 30 хв ${pct((x.x - 1) * 100)} · за добу ${pct(x.ch24)} · обсяг ${usd(x.qv)}\n${LINE}\n👉 Вхід ${fp(x.p)} · ціль +30% (${fp(x.p * 1.3)}) · стоп −15% (${fp(x.p * 0.85)})\n🔔 Напишу 🎯 ФІКСУЙ або 🔴 ВИХОДЬ\n⚠️ Дрібна монета — дуже ризиковано`);
    else quiet.push(`⚡ <a href="${mk(x.sym)}">${esc(x.sym)}</a> розганяють: ${pct((x.x - 1) * 100)} за 30 хв · ${pct(x.ch24)} за добу · ${usd(x.qv)}/доба`);
  }
  await env.KV.put("sc:last", JSON.stringify({ ts: now, n: Object.keys(cur).length, quiet: quiet.slice(0, 20) }));
  if (quiet.length) out.push(`🔎 <b>Дрібні монети MEXC</b> — поки не купувати\n` + quiet.slice(0, 10).join("\n"));
}
// ---- 🟦 Base і BSC через Birdeye (потрібен секрет BIRDEYE_KEY; безкоштовний тариф — тому раз на 3 год) ----
async function birdeye(env, path, chain) {
  if (!env.BIRDEYE_KEY) return null;
  apiHit("birdeye");
  return getJSON(`https://public-api.birdeye.so${path}`, { "X-API-KEY": env.BIRDEYE_KEY, "x-chain": chain, accept: "application/json" }, 0);
}
async function evmStep(env, s, sigs, now, add, out) {
  if (!env.BIRDEYE_KEY || apiTight("birdeye")) return;
  const seen = await kvJSON(env, "be:seen", {}), lines = [], diag = { ts: now };
  for (const chain of ["base", "bsc"]) {
    const j = await birdeye(env, "/defi/token_trending?sort_by=rank&sort_type=asc&offset=0&limit=20", chain);
    const L = j?.data?.tokens || j?.data?.items || [];
    diag[chain] = { http: NET["public-api.birdeye.so"], n: L.length };
    for (const t of L) {
      const a = t.address, liq = +t.liquidity || 0, vol = +(t.volume24hUSD ?? t.volume24h_usd ?? 0), p = +t.price || 0;
      if (!a || seen[chain + a] || liq < 30000 || !(p > 0)) continue;
      seen[chain + a] = now;
      const url = `https://dexscreener.com/${chain}/${a}`, ch = t.price24hChangePercent ?? t.price24h_change_percent;
      add("be:" + chain + a, null, { type: "evm", src: "be", ref: a, chain, sym: t.symbol, p0: p, liq: Math.round(liq), url, sent: !s.onlyLoud, gr: "y" }, true);
      lines.push(`🟦 <a href="${url}">${esc(t.symbol)}</a> · ${chain.toUpperCase()} · #${t.rank} у трендах · ліквідність ${usd(liq)} · ${usd(vol)}/доба${ch != null ? ` · ${pct(+ch)}` : ""}`);
    }
  }
  for (const k of Object.keys(seen)) if (now - seen[k] > 7 * 864e5) delete seen[k];
  await env.KV.put("be:seen", JSON.stringify(seen));
  await env.KV.put("be:last", JSON.stringify(diag));
  if (lines.length) out.push(`🟦 <b>Нові в трендах Base / BSC</b> — поки не купувати\n` + lines.slice(0, 8).join("\n"));
}
async function bePrices(env, sigs) {
  const out = {};
  if (!env.BIRDEYE_KEY) return out;
  for (const chain of ["base", "bsc"]) {
    const ids = [...new Set(sigs.filter((g) => g.src === "be" && g.chain === chain).map((g) => g.ref))].slice(0, 50);
    if (!ids.length) continue;
    const j = await birdeye(env, `/defi/multi_price?list_address=${ids.join(",")}`, chain);
    for (const [a, v] of Object.entries(j?.data || {})) if (v?.value > 0) out["be:" + a] = { p: +v.value, liq: v.liquidity ?? null };
  }
  return out;
}

// ---------- Екрани ----------
async function view(env, key) {
  if (key === "pre") return preView(env);
  if (key === "smart") return smartView(env);
  if (key === "wl") return wlView(env);
  if (key === "coins") return coinView(env);
  if (key === "alpha") return alphaView(env);
  if (key === "whales") return whaleView(env);
  if (key === "viral") {
    const L = (await viralList(env)).slice(0, 8);
    if (!L.length) return "🔥 Зараз немає тем, про які гуде весь інтернет (віральність 6+ з 10).";
    return pack("🔥 <b>Віральні теми</b> · про що гуде інтернет (без спорту й локальної політики)", L.map(fmtViral),
      "💡 Мем-потенціал — наскільки ймовірно, що на хвилі теми з'являться токени чи хайп. Кнопка «🔗 Тема → токен» шукає їх.");
  }
  if (key === "theme") {
    const L = (await viralList(env)).filter((c) => c.m >= 5).slice(0, 5);
    const parts = [];
    for (const c of L) {
      const toks = await themeTokens(env, c.kw);
      parts.push(`🔥 <b>${esc(c.uk || c.q)}</b> · пошук «${esc(c.kw)}»\n` + (toks.length ? toks.map((t, i) => fmtMeme(t, i)).join("\n") : "    свіжих токенів (до 72 год, ліквідність від $10K, 100+ власників) немає"));
    }
    if (!parts.length) return "🔗 Немає віральних тем з мем-потенціалом 5+ — шукати токени поки нема для чого.";
    return pack("🔗 <b>Віральна тема → токен</b> · свіжі токени Solana з назвою теми", parts, "⚠️ Токени на хвилі новин злітають і падають за години. Не порада купувати.");
  }
  if (key === "combo") {
    const L = await comboList(env, await viralList(env));
    if (!L.length) return "👀🛒 CoinGecko зараз не відповідає. Спробуй «🔄 Оновити».";
    return pack("👀🛒 <b>Інтерес + купівля</b> · монети в трендах пошуку і чи заходять у них гроші", L.map(fmtCombo),
      "💡 Сила: +1 у трендах пошуку, +1 згадується у віральних темах, +1/+2 покупки на OKX переважають продажі в 1.3/1.8 раза, +1 ціна ще не виросла (±10% за добу). Сповіщення — від 4/5.");
  }
  if (key === "us" || key === "ua") {
    const geo = key.toUpperCase();
    const L = (await gTrends(env, geo)).filter((x) => !isSport(x)).slice(0, 8);
    return pack(`🔥 <b>Google Тренди ${geo === "UA" ? "🇺🇦 Україна" : "🇺🇸 США"}</b> · що зараз шукають найбільше`, L.map((x) => fmtTrend(x, geo)));
  }
  if (key.startsWith("cat_")) {
    const c = key.slice(4);
    const L = (await gTrends(env, "US")).filter((x) => x.cat === c).slice(0, 6);
    if (!L.length) return `${CAT[c]}: зараз у Google-трендах США нічого з цієї категорії.\nСпробуй «🌅 Огляд» або інші джерела.`;
    return pack(`${CAT[c]} · що зараз шукають у США`, L.map((x) => fmtTrend(x)));
  }
  if (key === "memes") {
    const all = await memes(env);
    const bset = new Set((await boosts(env)).map((b) => b.token));
    const early = all.filter(isEarly).slice(0, 3);
    const L = all.filter((m) => m.ageH <= 24 * 30 && !isEarly(m)).slice(0, 8);
    const items = [...early.map((m) => "🌱 <b>РАННІЙ СИГНАЛ</b>\n" + fmtMeme(m, null, bset.has(m.token))), ...L.map((m, i) => fmtMeme(m, i, bset.has(m.token)))];
    return pack("🐸 <b>Мемкоїни Solana / pump.fun</b> · у тренді за 1 год і добу", items,
      "⚠️ Це не торговий сигнал. Більшість мемкоїнів падає до нуля, часто бувають «руги» (автори забирають гроші).");
  }
  if (key === "dex") {
    const L = (await boosts(env)).sort((a, b) => b.boost - a.boost).slice(0, 10);
    if (!L.length) return "🚀 DexScreener зараз не відповідає. Спробуй «🔄 Оновити».";
    return pack("🚀 <b>DexScreener</b> · токени, які автори щойно «бустять» (платять за показ)",
      L.map((b, i) => `${i + 1}. <b>${esc(b.sym)}</b> · ${esc(b.chain)} · буст ${b.boost}\n    ${pct(b.h24)} за добу · ${pct(b.h1)} за год · обсяг ${usd(b.vol)} · ліквідність ${usd(b.liq)} · вік ${b.ageH < 48 ? Math.round(b.ageH) + " год" : Math.round(b.ageH / 24) + " д"}\n    <a href="${esc(b.url)}">графік →</a>`),
      "💡 Буст — це реклама від авторів монети: сигнал, що хтось вкладає гроші в розкрутку. Не гарантія росту.");
  }
  if (key === "listings") {
    const st = await kvJSON(env, "listings", { log: [] });
    if (!st.log.length) return "🏦 <b>Нові лістинги Coinbase / Kraken</b>\n\nПоки нових не було. Бот перевіряє списки бірж кожні 2 год і одразу надішле сповіщення.";
    return "🏦 <b>Нові лістинги Coinbase / Kraken</b>\n\n" + st.log.slice(0, 15).map((x) => `• ${ago(x.ts)} — <b>${esc(x.sym)}</b> на ${x.ex} · <a href="${x.url}">торгівля →</a>`).join("\n");
  }
  if (key === "oi") {
    const ch = oiChanges(await kvJSON(env, "oi:hist", []));
    if (!ch.length) return "📊 <b>Ф'ючерси</b>\n\nЗбираю історію відкритого інтересу. Перші дані будуть приблизно через 4 год.";
    const quiet = ch.filter((x) => Math.abs(x.pxChg) <= OI_MAX_PRICE).slice(0, 8);
    return `📊 <b>Ф'ючерси</b> · зміна за ~${Math.round(ch[0].hours)} год\n\n` +
      "🎯 <b>OI росте, ціна стоїть</b> (набирають позиції)\n" + (quiet.map(fmtOi).join("\n") || "• зараз немає") +
      "\n\n🔥 <b>Найбільший ріст OI</b>\n" + ch.slice(0, 8).map(fmtOi).join("\n") +
      "\n\n💡 OI — сума відкритих угод. Ріст OI при стоячій ціні часто передує сильному руху, але напрямок невідомий.";
  }
  if (key === "acc") {
    const { list, hours } = accChanges(await kvJSON(env, "mk:hist", []));
    if (!list.length) return "🧲 <b>Накопичення</b>\n\nЗбираю дані по топ-250 монетах. Перші результати будуть протягом 2 год, повне порівняння «добу тому» — через ~24 год.";
    const quiet = list.filter((x) => Math.abs(x.chg) <= ACC_MAX_PRICE).slice(0, 10);
    return `🧲 <b>Накопичення</b> · обсяг росте, ціна стоїть\n${hours ? `Порівняння з тим, що було ~${hours} год тому` : "Історії ще мало, тому поки сортую за обсягом відносно капіталізації"}\n\n` +
      (quiet.map(fmtAcc).join("\n") || "• зараз немає") +
      "\n\n💡 Великий обсяг при стоячій ціні часто означає, що хтось великий набирає або скидає позицію. Напрямок наперед невідомий.";
  }
  if (key === "polyc") {
    const L = (await polyCrypto(env)).slice(0, 10);
    return pack("🎲 <b>Polymarket · крипто</b> · на що ставлять гроші", L.map((m, i) => `${i + 1}. ` + fmtPoly(m)),
      "💡 Ціна «Так» = ймовірність, яку натовп закладає грошима.");
  }
  if (key === "dev") {
    const st = await kvJSON(env, "gh:rel", { r: {} });
    const L = Object.values(st.r).sort((a, b) => b.ts - a.ts).slice(0, 15);
    if (!L.length) return "🛠 <b>Розробка крипто-проєктів</b>\n\nЗбираю релізи з GitHub. Перші дані будуть протягом 2 год.";
    return "🛠 <b>Розробка крипто-проєктів</b> · останні релізи на GitHub\n\n" + L.map(fmtDev).join("\n") +
      "\n\n💡 Великі оновлення мереж часто йдуть перед анонсами й ростом інтересу.";
  }
  if (key === "coins") {
    const L = await coins(env);
    return `🪙 <b>Крипта в тренді (CoinGecko)</b>\n\n` + L.map((c, i) => `${i + 1}. <a href="${c.url}">${esc(c.name)}</a> (${esc(c.sym)}) ${pct(c.ch)} · #${c.rank || "—"}`).join("\n") +
      "\n\n⚠️ Це найпопулярніші пошуки, а не торговий сигнал.";
  }
  if (key === "stocks") {
    if (!env.ALPHAVANTAGE_KEY && !env.FINNHUB_KEY) return "📈 Акції: додай секрети ALPHAVANTAGE_KEY і/або FINNHUB_KEY у Cloudflare.";
    const [mv, nw, cal] = await Promise.all([movers(env), fnews(env), fcal(env)]);
    const tv = (t) => `<a href="https://www.tradingview.com/symbols/${esc(t)}/">$${esc(t)}</a>`;
    const line = (x) => `• ${tv(x.t)} ${pct(x.chg)} · $${x.price.toFixed(2)} · обсяг ${num(x.vol)}`;
    const P = ["📈 <b>Акції США</b> · що зараз рухається"];
    const g = mv.filter((x) => x.kind === "up"), l = mv.filter((x) => x.kind === "down"), a = mv.filter((x) => x.kind === "active");
    if (g.length) P.push("🚀 <b>Лідери росту за день</b>\n" + g.map(line).join("\n"));
    if (l.length) P.push("📉 <b>Лідери падіння</b>\n" + l.map(line).join("\n"));
    if (a.length) P.push("🔥 <b>Найактивніші (обсяг)</b>\n" + a.map(line).join("\n"));
    if (!mv.length && env.ALPHAVANTAGE_KEY) P.push("🚀 Лідери росту: Alpha Vantage зараз не відповів (ліміт 25 запитів на добу). Спробуй пізніше.");
    if (nw.length) P.push("📰 <b>Новини ринку</b>\n" + nw.slice(0, 5).map((n) => `• <a href="${esc(n.url)}">${esc(n.t)}</a> <i>(${esc(n.src)})</i>`).join("\n"));
    const ipo = cal.filter((x) => x.kind === "ipo"), earn = cal.filter((x) => x.kind === "earn");
    if (ipo.length) P.push("🆕 <b>IPO найближчі 2 тижні</b>\n" + ipo.map((x) => `• ${esc(x.date)} — <b>${esc(x.name)}</b>${x.sym ? " ($" + esc(x.sym) + ")" : ""}${x.price ? " · $" + esc(x.price) : ""}`).join("\n"));
    if (earn.length) P.push("📅 <b>Звіти великих компаній цього тижня</b>\n" + earn.map((x) => `• ${esc(x.date)} — ${tv(x.sym)}${x.hour === "bmo" ? " (до відкриття)" : x.hour === "amc" ? " (після закриття)" : ""}`).join("\n"));
    return (P.join("\n\n") + "\n\n⚠️ Це інформація про рух ринку, а не порада купувати.").slice(0, 4090);
  }
  if (key === "poly") {
    const L = await poly(env);
    return pack("🎲 <b>Polymarket</b> · на що зараз ставлять найбільше грошей",
      L.map((m, i) => `${i + 1}. <b>${esc(m.q)}</b>\n📊 «Так» ${m.yes != null ? Math.round(m.yes) + "%" : "—"}${m.chg != null ? ` (${m.chg >= 0 ? "+" : ""}${m.chg.toFixed(1)} п.п. за добу)` : ""} · обсяг за добу ${usd(m.vol)}\n<a href="${m.url}">ринок →</a>`));
  }
  if (key === "bsky") {
    const L = await bsky(env);
    return pack("🦋 <b>Bluesky</b> · про що зараз пишуть у соцмережі",
      L.map((t, i) => `${i + 1}. <b>${esc(t.t)}</b>\n${t.d ? esc(t.d) + "\n" : ""}💬 ${num(t.posts)} постів · <a href="${t.url}">стрічка →</a>`));
  }
  if (key === "hn") {
    const L = await hn(env);
    return pack("🧑‍💻 <b>Hacker News</b> · головне в технологіях зараз",
      L.map((s, i) => `${i + 1}. <a href="${esc(s.url)}">${esc(s.t)}</a>\n    👍 ${s.score} · 💬 <a href="${s.hn}">${s.comments}</a>`));
  }
  if (key === "gh") {
    const L = await gh(env);
    return pack("🛠 <b>GitHub</b> · нові проєкти тижня, що найшвидше набирають зірки",
      L.map((r, i) => `${i + 1}. <a href="${r.url}">${esc(r.name)}</a> ⭐${num(r.stars)}\n    ${esc(r.desc)}`));
  }
  if (key === "apps") {
    const L = (await apps(env)).slice(0, 20);
    return `📱 <b>App Store США — топ безкоштовних</b>\n\n` + L.map((a) => `${a.pos}. <a href="${esc(a.url)}">${esc(a.name)}</a>${a.new ? " 🆕" : ""}`).join("\n") + "\n\n🆕 — новенький у топі порівняно з учора";
  }
  if (key === "music") {
    const L = await music(env);
    const dz = L.filter((x) => x.src === "dz").map((x) => `${x.pos}. ${esc(x.name)} — ${esc(x.by)}`);
    const ap = L.filter((x) => x.src === "ap").map((x) => `${x.pos}. ${esc(x.name)} — ${esc(x.by)}${x.new ? " 🆕" : ""}`);
    return `🎵 <b>Deezer — світовий топ</b>\n\n${dz.join("\n")}\n\n🍎 <b>Apple Music США</b>\n\n${ap.join("\n")}`;
  }
  if (key === "overview") return overview(env);
  if (key === "recent") return recentView(env);
  if (key === "factors") return factorsView(await kvJSON(env, "sig:list", []));
  return "Не зрозумів команду.";
}
async function overview(env) {
  const [vr, mm, pf] = await Promise.all([viralList(env), memes(env), kvJSON(env, "pf", null)]);
  const parts = [`🌅 <b>Огляд зараз</b> · ${new Date().toLocaleString("uk-UA", { timeZone: "America/New_York", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}`];
  const pst = await kvJSON(env, "pre", null);
  const pl = [...(pst?.c || []), ...(pst?.s || [])].filter((x) => x.sc >= PRE_MED).sort((a, b) => b.sc - a.sc).slice(0, 4);
  if (pl.length) parts.push("🔮 <b>Де може бути ріст</b>\n" + pl.map(preLine).join("\n"));
  if (vr.length) parts.push("🔥 <b>Віральні теми</b>\n" + vr.slice(0, 4).map((c) => `• <b>${esc(c.uk || c.q)}</b> — віральність ${c.v}/10, мем ${c.m}/10${c.why ? ". " + esc(c.why) : ""}`).join("\n"));
  const early = mm.filter(isEarly).slice(0, 3), flown = mm.filter((m) => m.ageH <= 24 * 7 && m.h24 >= MEME_GROWTH).slice(0, 3);
  if (early.length) parts.push("🌱 <b>Ранні мемкоїни</b>\n" + early.map((m) => `• <b>${esc(m.sym)}</b> ${pct(m.h1)} за год · обсяг за год ${usd(m.v1)} · ${num(m.holders || 0)} власників${m.fake ? " ⚠️" : ""}`).join("\n"));
  if (flown.length) parts.push("🐸 <b>Злетіли</b>\n" + flown.map((m) => `• <b>${esc(m.sym)}</b> ${pct(m.h24)} за добу · обсяг ${usd(m.vol)}`).join("\n"));
  if (pf) { const tot = PF_TYPES.reduce((a, t) => a + (pf.types[t] ? pfEq(pf.types[t]) : PF_START), 0); parts.push(`💼 <b>Віртуальний портфель</b>: $${Math.round(tot)} з $${PF_START * PF_TYPES.length} (${pct((tot / (PF_START * PF_TYPES.length) - 1) * 100)})`); }
  return parts.join("\n\n").slice(0, 4000);
}

// ---------- Telegram ----------
async function tg(env, method, data) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/${method}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
    });
    const j = await r.json();
    if (!j.ok && !/not modified/.test(j.description || "")) console.log("TG", method, j.description);
    return j;
  } catch (e) { console.log("TG err", String(e)); return null; }
}
const send = (env, text, kb) => tg(env, "sendMessage", { chat_id: env.TG_CHAT, text: text.slice(0, 4096), parse_mode: "HTML", disable_web_page_preview: true, ...(kb ? { reply_markup: { inline_keyboard: kb } } : {}) });
const edit = (env, chat, mid, text, kb) => tg(env, "editMessageText", { chat_id: chat, message_id: mid, text: text.slice(0, 4096), parse_mode: "HTML", disable_web_page_preview: true, ...(kb ? { reply_markup: { inline_keyboard: kb } } : {}) });

const ALERTS = {
  rocketAlerts: "🚀 Рух підтверджено, розгін",
  smartAlerts: "🐋 Розумні гаманці й 🧪 накопичення",
  whaleAlerts: "🐳 Кити Hyperliquid",
  preStrong: "🟢 Кандидати на купівлю (8–10)",
  viralAlerts: "🔥 Віральна тема → свіжі токени",
  earlyAlerts: "🌱 Ранні мемкоїни",
  followAlerts: "🎯 ФІКСУЙ (🔴 ВИХОДЬ приходить завжди)",
  dayStat: "📊 Підсумок дня о 20:00",
  weekly: "🗓 Щотижневий звіт (неділя)",
  memes: "🐸 Мемкоїни (Solana, Base, BSC) — зараз на паузі, якщо вимкнено",
  hideFake: "🚫 Не надсилати мемкоїни зі штучними покупками",
  onlyLoud: "🔕 Тільки 🚀 🎯 🔴 (без 🟢 і 🟡)",
};
const OFF_BY_DEFAULT = new Set(["hideFake", "onlyLoud", "memes"]);
async function settings(env) {
  const s = await kvJSON(env, "settings", {});
  const out = { fav: (s.fav || [...DEFAULT_FAV]).filter((c) => CAT[c]) };
  for (const k of Object.keys(ALERTS)) out[k] = OFF_BY_DEFAULT.has(k) ? s[k] === true : s[k] !== false;
  out.cfg = s.cfg || {};
  out.recsDone = s.recsDone || [];
  CFGV.earlyLiq = out.cfg.earlyLiq || EARLY_LIQ;
  return out;
}
const rows = (btns, n) => { const r = []; for (let i = 0; i < btns.length; i += n) r.push(btns.slice(i, i + n)); return r; };
function mainKb() {
  return [
    [appBtn("📲 Відкрити радар")],
    [{ text: "🎯 Монети зараз", callback_data: "v:coins" }],
    [{ text: "📊 Результати", callback_data: "s:stats" }, { text: "🔔 Сповіщення", callback_data: "al" }],
  ];
}
const backKb = (key) => [[{ text: "⬅️ Меню", callback_data: "m" }, { text: "🔄 Оновити", callback_data: "v:" + key }]];
const alertKb = (s) => [...Object.entries(ALERTS).map(([k, t]) => [{ text: (s[k] ? "✅ " : "❌ ") + t, callback_data: "x:" + k }]), [{ text: "⬅️ Готово", callback_data: "m" }]];
const ALERT_TEXT = "🔔 <b>Сповіщення</b> (мемкоїни й гаманці — кожні 5 хв, решта — кожні 30 хв)\nНатисни, щоб увімкнути або вимкнути:";
const favKb = (s) => [...rows(Object.keys(CAT).map((c) => ({ text: (s.fav.includes(c) ? "✅ " : "▫️ ") + CAT[c], callback_data: "t:" + c })), 2), [{ text: "⬅️ Готово", callback_data: "m" }]];
function menuText() {
  return `🔭 <b>Радар хайпу</b> · ${VERSION}\n\nУ чат приходять лише сигнали:\n🟢 Ще стоїть, але набирають\n🚀 Почався рух\n🔥 Росте інтерес і купівля\n🔻 Можливий шорт\n🎯 Фіксуй частину\n🔴 Виходь\n\nУсе інше — у радарі 👇`;
}

async function handleUpdate(env, u) {
  const own = (id) => String(id) === String(env.TG_CHAT);
  if (u.callback_query) {
    const q = u.callback_query, chat = q.message?.chat?.id, mid = q.message?.message_id, d = q.data || "";
    if (!own(chat)) return;
    await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: d.startsWith("v:") ? "⏳ Завантажую…" : "" });
    if (/^(acc|rej|del):/.test(d)) return accessCallback(env, d, chat, mid);
    const s = await settings(env);
    if (d === "m") return edit(env, chat, mid, menuText(s), mainKb(s));
    if (d === "f") return edit(env, chat, mid, "⭐ <b>Основні категорії</b> (до 5)\nПо них приходять сповіщення, коли щось різко набирає інтерес:", favKb(s));
    if (d.startsWith("t:")) {
      const c = d.slice(2);
      if (s.fav.includes(c)) s.fav = s.fav.filter((x) => x !== c);
      else if (s.fav.length < 5) s.fav.push(c);
      else await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: "Максимум 5 — спочатку зніми одну", show_alert: true });
      await env.KV.put("settings", JSON.stringify(s));
      return edit(env, chat, mid, "⭐ <b>Основні категорії</b> (до 5)\nПо них приходять сповіщення, коли щось різко набирає інтерес:", favKb(s));
    }
    if (d === "al") return edit(env, chat, mid, ALERT_TEXT, alertKb(s));
    if (d === "s:stats") {
      const r = await statsView(env, s);
      return edit(env, chat, mid, r.text, [...(r.kb || []), ...(await reportKb(env)).slice(0, 1), [{ text: "⬅️ Меню", callback_data: "m" }, { text: "🔄 Оновити", callback_data: "s:stats" }]]);
    }
    if (d === "s:charts") return sendCharts(env, chat);
    if (d === "s:pf") return edit(env, chat, mid, await pfView(env, s), pfKb());
    if (d === "pfc") return pfChart(env, chat);
    if (d === "pfl") {
      const { rules, txt } = pfLock(await kvJSON(env, "sig:list", []), s);
      if (!txt.length) return edit(env, chat, mid, "📌 Поки нічого закріплювати: «найкраще правило» з'являється, коли в типу є 15+ сигналів з результатом через добу.\n\n" + (await pfView(env, s)), pfKb());
      s.cfg.rules = { ...(s.cfg.rules || {}), ...rules }; s.cfg.rulesTs = Date.now();
      await env.KV.put("settings", JSON.stringify(s));
      return edit(env, chat, mid, "📌 <b>Закріплено правила</b> (діють для нових угод):\n" + txt.join("\n") + "\n\nТепер угоди рахуються окремо як «після закріплення» — так видно, чи правило працює на нових даних.", pfKb());
    }
    if (d === "pfr") return edit(env, chat, mid, "🔄 Почати віртуальний портфель заново? Усі угоди й баланси обнуляться (статистика сигналів не зміниться).", [[{ text: "✅ Так, почати заново", callback_data: "pfr2" }, { text: "✖️ Ні", callback_data: "s:pf" }]]);
    if (d === "pfr2") {
      await env.KV.put("pf", JSON.stringify(pfNew(Date.now())));
      return edit(env, chat, mid, await pfView(env, s), pfKb());
    }
    if (d.startsWith("ra:") || d.startsWith("rn:")) {
      const id = d.slice(3);
      if (d.startsWith("ra:")) {
        if (id === "earlyLiq50") s.cfg.earlyLiq = 50000;
        else if (id === "hideFake") s.hideFake = true;
        else if (id.startsWith("off:") && ALERTS[id.slice(4)]) s[id.slice(4)] = false;
        await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: "✅ Застосовано", show_alert: false });
      }
      s.recsDone = [...new Set([...(s.recsDone || []), id])];
      await env.KV.put("settings", JSON.stringify(s));
      const r = await statsView(env, s);
      return edit(env, chat, mid, r.text, [...(r.kb || []), [{ text: "⬅️ Меню", callback_data: "m" }]]);
    }
    if (d.startsWith("x:") && ALERTS[d.slice(2)]) {
      s[d.slice(2)] = !s[d.slice(2)];
      await env.KV.put("settings", JSON.stringify(s));
      return edit(env, chat, mid, ALERT_TEXT, alertKb(s));
    }
    if (d.startsWith("v:")) {
      const key = d.slice(2);
      let text;
      try { text = await view(env, key); } catch (e) { console.log("view", key, String(e)); text = "⚠️ Джерело зараз не відповідає. Спробуй «🔄 Оновити» за хвилину."; }
      return edit(env, chat, mid, text, backKb(key));
    }
    return;
  }
  const m = u.message;
  if (m && m.chat?.type === "private" && !own(m.chat.id)) return guestMessage(env, m);
  if (m && own(m.chat?.id)) {
    const txt = String(m.text || "");
    if (/^\/(un)?watch\b/.test(txt)) return send(env, await watchCmd(env, txt), [[{ text: "📋 Меню", callback_data: "m" }]]);
    // закріплення сигналу створює службове повідомлення — прибираємо його й мовчимо
    if (m.pinned_message) return tg(env, "deleteMessage", { chat_id: m.chat.id, message_id: m.message_id });
    if (!/^(\/(start|menu)\b|меню$|menu$)/i.test(txt.trim())) return;
    const s = await settings(env);
    return send(env, menuText(s), mainKb(s));
  }
}

// ---------- Сповіщення (cron кожні 30 хв) ----------
// Важкі перевірки чергуються, щоб не перевищити ліміти безкоштовного Cloudflare:
// по черзі кожні 30 хв: лістинги → ф'ючерси OKX → накопичення → релізи GitHub (кожна раз на 2 год).
async function cron(env) {
  SUB = 0;
  await apiLoad(env, Date.now());
  const s = await settings(env);
  const sent = await kvJSON(env, "sent", {});
  const now = Date.now();
  for (const k of Object.keys(sent)) if (now - sent[k] > 7 * 864e5) delete sent[k];
  // v3.4: мемкоїни на паузі — записуємо тихо; старі сигнали по звичайній крипті теж тихо, їх замінив coinStep
  const sM = s.memes ? s : { ...s, rocketAlerts: false, smartAlerts: false, onlyLoud: true }, sQ = { ...s, rocketAlerts: false, onlyLoud: true, whaleAlerts: s.whaleAlerts };
  const out = [], green = [], whaleOut = [], mute = []; // кити — завжди в кінці повідомлення
  const safe = async (name, fn) => { try { await fn(); } catch (e) { console.log("cron", name, String(e)); } };
  let sigs = await kvJSON(env, "sig:list", []);
  // Повний запуск — кожні 30 хв (:00 і :30); між ними легкий (:15, :45) — лише мемкоїни, ціни і портфель
  // v2.4: запуск кожні 5 хв; повний — у :00 і :30
  const mnt = new Date(now).getUTCMinutes(), full = mnt % 30 < 5;
  SENT = sent;
  await safe("migrate", async () => { await migrate21(env, sigs, now); await migrate24(env, sigs); await migrate33(env, s, sigs, now); await migrate34(env, sigs); await migrate36(env, sigs, now); });
  await safe("appmenu", async () => { if ((await env.KV.get("app:menu")) !== "2.9") { await setMenu(env, env.TG_CHAT); await env.KV.put("app:menu", "2.9"); } });
  if (!(await env.KV.get("report:key"))) await env.KV.put("report:key", await reportKey(env)); // для службової сторінки /diag

  // 1) Спершу — оновлення цін уже записаних сигналів (пріоритет на ліміт запитів) + ціни ринку BTC/SOL
  let follow = [], mkt = {}, pxNow = {};
  await safe("track", async () => { const r = await trackSignals(env, sigs, now); follow = r.follow; mkt = r.mkt || {}; pxNow = r.px || {}; });
  if (mkt.sol > 0) SOLPX = mkt.sol;
  const hr = new Date(now).getUTCHours();
  let sentDirty = true; // v3.6: пам'ять про надіслане зберігаємо завжди
  const wlQ = [];
  const loud = async (t, c) => { sentDirty = true; await sendLoud(env, t, c); };
  const add = (key, text, sig, silent = false) => {
    if (sent[key]) return false;
    if (text && !silent) {
      const g = text.startsWith("🟢");
      (g ? green : out).push(text + (sig && !text.includes("Історія:") ? histLine(sigs, sig.type) : ""));
      if (sig) { sig.gr = g ? "g" : "y"; sig.sent = !s.onlyLoud; }
    }
    if (sig?.sent) { sig.v33 = 1; if (sig.gr !== "y") sig.E ||= expOf(s, sig.type); }
    sent[key] = now; sentDirty = true;
    if (sig && sig.type === "btcw" && !(sig.p0 > 0)) sig.p0 = mkt.btc || 0;
    if (sig && (sig.p0 > 0 || sig.src === "pm")) sigs.push({ ...sig, ts: now, hr, mk0: mkt[mktOf(sig)] || null });
    if (sig && WL_TYPES[sig.type]) wlQ.push(sig);
    return true;
  };

  // 🔥 Віральні теми → свіжі токени на їхній хвилі (повний запуск)
  let viral = [];
  if (full) await safe("viral", async () => {
    viral = await viralList(env, true);
    await env.KV.put("c:viralLast", JSON.stringify(viral.slice(0, 30).map((c) => ({ q: c.q, kw: c.kw, uk: c.uk, news: c.news.slice(0, 2).map((n) => ({ title: n.title })) }))));
    let n = 0;
    for (const c of viral.filter((c) => c.m >= 6).slice(0, 4)) {
      if (n >= 3) break;
      for (const t of await themeTokens(env, c.kw)) {
        if (n >= 3 || (s.hideFake && t.fake)) continue;
        // 🔥 віральний токен з нормальною ліквідністю, де справді додається власників
        if (t.liq >= 1e5 && !t.fake && t.holdCh > 0 && t.price > 0 && !(now - (sent["vx:" + t.addr] || 0) < 3 * 864e5)) {
          sent["vx:" + t.addr] = now;
          if (add("vxs:" + t.addr + now, null, { type: "xmeme", src: "gt", ref: t.addr, tok: t.addr, sym: t.sym, p0: t.price, liq: Math.round(t.liq), holders: t.holders, ageH: +t.ageH.toFixed(1), url: t.url, theme: c.q, gr: "x", sent: true }, true))
            await loud(`🔥 <b><a href="${esc(t.url)}">${esc(t.sym)}</a></b> ${fp(t.price)} — віральний токен, глянь сюди\nТема «${esc(String(c.uk || c.q).slice(0, 40))}» · власників ${num(t.holders)} (+${t.holdCh.toFixed(1)}% за год) · ліквідність ${usd(t.liq)}\nСтоп ${fp(t.price * 0.7)} · цілі ×1.5 → ×2 → ×3\n⚠️ Мемкоїн: більшість падає майже до нуля`, { sym: t.sym, sub: fp(t.price), px: [24, 6, 1].map((h) => t["h" + h]).filter((x) => x > -99).map((x) => t.price / (1 + x / 100)).concat(t.price) });
        }
        if (add("vt:" + t.addr, memeCard(sigs, s, t, "viral", c.uk || c.q),
          { type: "viral", src: "gt", ref: t.addr, tok: t.addr, sym: t.sym, p0: t.price, fake: !!t.fake, thin: !!t.thin, liq: Math.round(t.liq), ageH: +t.ageH.toFixed(1), buyers: t.buyers, sellers: t.sellers, holders: t.holders, org: t.org, url: t.url, theme: c.q }, !(s.memes && s.viralAlerts))) n++;
      }
    }
  });
  // 🚀 гучні: підтвердження руху, ×2 і ВИХОДЬ; 🐋 розумні гаманці; 🐳 кити
  await safe("rocket", async () => { await rocketStep(env, sM, sigs, now, pxNow, add, loud); });
  await safe("swTrack", async () => { await swTrack(env, sM, sigs, now, add, loud); });
  await safe("follow", async () => { await trackStep(env, s, sigs, now, pxNow, loud); }); // після гаманців: їхні продажі одразу дають 🔴
  if (!full) await safe("swLearn", async () => { await swLearnStep(env, sigs, now); });
  if (full) await safe("whales", async () => { await hlStep(env, s, sigs, now, add, loud, whaleOut); });
  if (mnt % 10 < 5) await safe("scan", async () => { await scanStep(env, sQ, sigs, now, add, loud, mute); });
  if (full && new Date(now).getUTCHours() % 3 === 0 && mnt < 5) await safe("evm", async () => { await evmStep(env, sM, sigs, now, add, s.memes ? out : mute); });
  if (new Date(now).getUTCHours() === 13 && mnt < 5) await safe("tune", async () => { await rocketTune(env, now); });
  const slot = Math.floor(now / 18e5) % 4;
  await safe("memes", async () => {
    const all = await memes(env, true);
    const bset = new Set(); // DexScreener-бусти недоступні з Cloudflare (429)
    const ms = (type, m) => ({ type, src: "gt", ref: m.addr, tok: m.token, sym: m.sym, p0: m.price, fake: !!m.fake, thin: !!m.thin, boosted: false,
      liq: Math.round(m.liq), ageH: +m.ageH.toFixed(1), buyers: m.buyers, sellers: m.sellers, holders: m.holders, org: m.org, url: m.url });
    let n = 0, e = 0;
    for (const m of all) {
      if (s.hideFake && m.fake) continue;
      if (n < 6 && m.ageH <= MEME_MAX_AGE_H && m.h24 >= MEME_GROWTH && m.vol >= MEME_VOL && m.liq >= MEME_LIQ &&
        add("m:" + m.addr, null, ms("meme", m), true)) n++; // «вже злетіло» — лише в статистику, без сповіщення
      if (e < 5 && isEarly(m) &&
        add("e:" + m.addr, memeCard(sigs, s, m, "early"), ms("early", m), !(s.memes && s.earlyAlerts))) e++;
    }
    // Контрольна група: раз на годину тихо записуємо 1 випадковий мемкоїн того ж віку, на який сигналу НЕ було
    if (full && slot % 2 === 0) {
      const pool = all.filter((m) => m.ageH <= EARLY_MAX_AGE_H && m.liq >= 20000 && m.price > 0 && !isEarly(m) && !(m.h24 >= MEME_GROWTH) && !sent["c:" + m.addr] && !sent["e:" + m.addr]);
      if (pool.length) {
        const m = pool[Math.floor(Math.random() * pool.length)];
        sent["c:" + m.addr] = now;
        sigs.push({ ...ms("ctrl", m), ts: now, hr, mk0: mkt.sol || null });
      }
    }
  });
  if (full) await safe("interest", async () => {
    const L = await interestCheck(env);
    for (const c of L.slice(0, 2)) add("i:" + c.id, null, { type: "interest", src: "cg", ref: c.id, sym: c.sym.toUpperCase(), p0: c.price, url: c.url }, true);
  });
  // 🔮 Крипта: інтерес + гроші + ціна (кожні 30 хв)
  if (full) await safe("pre", async () => {
    const M = await mentionsUpdate(env, viral, now);
    const cs = await cryptoScores(env, viral, M, now);
    if (cs) await preHandle(env, { ...s, preStrong: false }, cs, "c", now, add, sent, sigs);
    await hotStep(env, cs, now, add, loud, (await kvJSON(env, "cn:last", null))?.mkt, sigs);
  });
  if (new Date(now).getUTCHours() % 3 === 0 && mnt >= 5 && mnt < 10 || !(await env.KV.get("ll:tvl"))) await safe("tvl", async () => { await tvlStep(env, now); });
  // 🎯 нормальна крипта — кожні 10 хв, після свіжих позицій та інтересу
  if (mnt % 10 < 5) await safe("coins", async () => { await coinStep(env, s, sigs, now, add, loud, out); });
  if (full) await safe("btc", async () => { await btcStep(env, s, sigs, now, add, whaleOut); });
  // 🔮 Акції США: у години торгів, у легких запусках (:15, :45)
  if (!full && usMarket(now) && mnt % 30 >= 15 && mnt % 30 < 20) await safe("stk", async () => {
    const M = await kvJSON(env, "ment", { h: {} });
    const vr = await kvJSON(env, "c:viralLast", []);
    await preHandle(env, s, await stockScores(env, vr, M, now), "s", now, add, sent, sigs);
  });
  await safe("digest", async () => {
    const e = etNow(now), slotD = e.min >= 20 * 60 ? "pm" : e.min >= 8 * 60 + 30 ? "am" : null;
    if (!slotD) return;
    const st = await kvJSON(env, "pre", null);
    if (!st || st.digTag === e.day + slotD) return;
    st.digTag = e.day + slotD;
    if (false) out.push(`🟡 <b>Спостерігати</b> · ${slotD === "am" ? "ранкове" : "вечірнє"} зведення (оцінка 5–7)\n` + st.dig.slice(-15).join("\n") + "\nКупувати рано: інтерес є, але сигнал ще слабкий.");
    st.dig = [];
    await env.KV.put("pre", JSON.stringify(st));
  });
  if (full) await safe("poly", async () => {
    // v2.3: без сповіщень — лише в статистику (ставки на «ціна на один день» дають шум)
    const hits = (await polyCrypto(env, true)).filter((m) => m.chg != null && Math.abs(m.chg) >= POLY_JUMP && m.vol >= POLY_MIN_VOL && !sent["p:" + m.id] && !/up or down|above|below|between|вище|нижче/i.test(m.q)).slice(0, 3);
    hits.forEach((m) => m.yes != null && add("p:" + m.id, null, { type: "poly", src: "pm", ref: m.id, sym: String(m.q).slice(0, 40), p0: m.yes, dir: m.chg >= 0 ? 1 : -1, url: m.url }, true));
  });
  if (full && (slot === 0 || slot === 3)) await safe("listings", async () => {
    const L = await listingsCheck(env);
    for (const f of L.slice(0, 5)) {
      const px = (await priceFetch(env, [{ src: "cb", ref: f.sym }]))["cb:" + f.sym]?.p;
      if (px) add("l:" + f.ex + f.sym, `🆕 <b><a href="${esc(f.url)}">${esc(f.sym)}</a></b> — новий лістинг на ${f.ex} · ${fp(px)}\n👉 Поки не купувати: чекаю, доки ціна заспокоїться (від доби)`, { type: "list", src: "cb", ref: f.sym, sym: f.sym, p0: px, url: f.url });
    }
  });
  if (full && slot === 2) await safe("acc", async () => {
    const { list, hours } = accChanges(await marketsSnapshot(env));
    if (hours) for (const x of list.filter((x) => x.volX >= ACC_VOL_X && Math.abs(x.chg) <= ACC_MAX_PRICE).slice(0, 3))
      add("a:" + x.id, null, { type: "acc", src: "cg", ref: x.id, sym: x.sym, p0: x.price, url: `https://www.coingecko.com/en/coins/${x.id}` }, true);
  });
  if (full && slot === 1) await safe("oi", async () => {
    const ch = oiChanges(await kvJSON(env, "oi:hist", []));
    for (const x of ch.filter((x) => x.oiChg >= OI_GROWTH && Math.abs(x.pxChg) <= OI_MAX_PRICE).slice(0, 3))
      add("o:" + x.id, null, { type: "oi", src: "okx", ref: x.id, sym: x.sym, p0: x.px, url: `https://futures.mexc.com/exchange/${x.sym}_USDT` }, true);
  });
  out.push(...follow.filter((x) => x.startsWith("⚠️")));
  // 📡 список спостереження: додаємо нові ранні ознаки; повні запуски — перевіряємо, чи хтось рушив
  await safe("watchlist", async () => {
    if (wlQ.length) { for (const g of wlQ) await wlAdd(env, g, now); }
    if (full) await wlStep(env, sQ, sigs, now, add, loud);
  });
  if (full) await safe("alpha", async () => { await alphaStep(env, s, sigs, now, add); });

  // Віртуальний портфель: виходи за правилами і входи на нові сигнали
  let pf = null;
  await safe("paper", async () => { pf = await paperStep(env, s, sigs, pxNow, now); });
  // Щоденний підсумок портфеля ~8:00 за Нью-Йорком (13:00 UTC)
  const dd = new Date(now);
  if (s.pfDaily && pf && dd.getUTCHours() === 13 && dd.getUTCMinutes() < 30 && (await env.KV.get("pf:daily")) !== aiDay()) {
    await env.KV.put("pf:daily", aiDay());
    out.push("💼 <b>Віртуальний портфель — ранковий підсумок</b>\n" + pfTable(pf, s));
  }
  out.push(...whaleOut);
  // Зберігаємо: не більше SIG_MAX записів і не старші за SIG_KEEP_DAYS днів
  sigs = sigs.filter((g) => now - g.ts <= SIG_KEEP_DAYS * 864e5).slice(-SIG_MAX);
  await env.KV.put("sig:list", JSON.stringify(sigs));
  await safe("api", async () => { await apiSave(env); });
  if (out.length || green.length) {
    // v3.7: 🟡, кити й підсумки — лише в мініаппі; у чат без звуку йдуть тільки 🟢 по акціях і попередження про збій цін
    const warn = out.filter((x) => x.startsWith("⚠️")), q = [...(s.onlyLoud ? [] : green), ...warn];
    if (q.length) await tg(env, "sendMessage", { chat_id: env.TG_CHAT, text: q.join("\n\n").slice(0, 4096), parse_mode: "HTML", disable_web_page_preview: true, disable_notification: true });
    await env.KV.put("sent", JSON.stringify(sent));
  } else if (sentDirty) await env.KV.put("sent", JSON.stringify(sent));

  // v3.10: підсумок дня — раз на добу після 20:00 за Нью-Йорком, без звуку
  if (s.dayStat) await safe("day", async () => {
    const e = etNow(now); if (e.min < 1200 || e.min >= 1320 || (await env.KV.get("day:last")) === e.day) return;
    const t = dayText(sigs, now), r = t && (await tg(env, "sendMessage", { chat_id: env.TG_CHAT, text: t.slice(0, 4096), parse_mode: "HTML", disable_web_page_preview: true, disable_notification: true }));
    if (!t || r?.ok) await env.KV.put("day:last", e.day);
  });
  // Щотижневий звіт: неділя, ~10:00 за Нью-Йорком (15:00 UTC) — висновки, таблиця, графіки, кнопка на повний звіт
  const d = new Date(now), wk = d.toISOString().slice(0, 10);
  if (s.weekly && d.getUTCDay() === 0 && d.getUTCHours() === 15) await safe("weekly", async () => {
    if ((await env.KV.get("weekly:last")) === wk) return;
    await env.KV.put("weekly:last", wk);
    const r = await statsView(env, s);
    const week = sigs.filter((g) => g.type !== "ctrl" && now - g.ts <= 7 * 864e5 && g.src !== "pm" && g.max);
    const top = week.filter((g) => g.sent).sort((a, b) => chgOf(b, b.max) - chgOf(a, a.max)).slice(0, 5);
    await send(env, ("🗓 <b>Тижневий звіт</b>\n\n" + r.text +
      (top.length ? "\n\n🏆 <b>Найкращі сигнали тижня (пік)</b>\n" + top.map((g) => `• ${esc(g.sym)} ${SIG_TYPES[g.type].split(" ")[0]} пік ${fmtChg(g, chgOf(g, g.max))} · зараз ${fmtChg(g, chgOf(g, g.last))}`).join("\n") : "")).slice(0, 4090),
      [...(r.kb || []), [{ text: "📋 Меню", callback_data: "m" }]]);
    await sendCharts(env, env.TG_CHAT);
  });
}

async function secretOf(token) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("trend-radar:" + token));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!env.TG_TOKEN || !env.TG_CHAT) return new Response("Додай секрети TG_TOKEN і TG_CHAT у Settings → Variables and Secrets", { status: 500 });
    if (url.pathname === "/app") return new Response(APP_HTML, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    if (url.pathname.startsWith("/api/") && request.method === "POST") return appApi(env, request, url.pathname);
    if (url.pathname === "/tg" && request.method === "POST") {
      if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== (await secretOf(env.TG_TOKEN))) return new Response("forbidden", { status: 403 });
      const u = await request.json().catch(() => null);
      if (u) { SUB = 0; ctx.waitUntil(handleUpdate(env, u)); }
      return new Response("ok");
    }
    if (url.pathname === "/setup") {
      const r = await tg(env, "setWebhook", { url: `${url.origin}/tg`, secret_token: await secretOf(env.TG_TOKEN), allowed_updates: ["message", "callback_query"], drop_pending_updates: true });
      await tg(env, "setMyCommands", { commands: [{ command: "start", description: "Меню радара" }] });
      const s = await settings(env);
      if (r?.ok) await send(env, "✅ Бот підключено!\n\n" + menuText(s), mainKb(s));
      return new Response(r?.ok ? `✅ ${VERSION}: бот підключено. Перевір Telegram.` : `❌ Помилка: ${r?.description || "немає відповіді"}`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    if (url.pathname === "/diag") {
      if (url.searchParams.get("k") !== (await reportKey(env))) return new Response("forbidden", { status: 403 });
      const tests = {
        dexscreener: "https://api.dexscreener.com/tokens/v1/solana/So11111111111111111111111111111111111111112",
        jupiter: "https://lite-api.jup.ag/price/v3?ids=So11111111111111111111111111111111111111112",
        geckoterminal: "https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?page=1",
        coingecko: "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd",
        mexc: "https://api.mexc.com/api/v3/ticker/price?symbol=BTCUSDT",
        okx: "https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT",
        google: "https://trends.google.com/trending/rss?geo=US",
      };
      const res = {};
      for (const [k, u] of Object.entries(tests)) {
        const t0 = Date.now();
        try { const r = await fetch(u, { headers: UA }); res[k] = `${r.status} · ${Date.now() - t0} мс`; } catch (e) { res[k] = "ERR " + String(e).slice(0, 80); }
      }
      return new Response(JSON.stringify({ version: VERSION, now: new Date().toISOString(), tests: res, lastTrack: await kvJSON(env, "track:diag", null), aiOff: await env.KV.get("ai:off"), apiUse: await kvJSON(env, "api:use", null), birdeye: await kvJSON(env, "be:last", null), apiLimits: API_LIM }, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8" } });
    }
    if (url.pathname === "/report") {
      if (url.searchParams.get("k") !== (await reportKey(env))) return new Response("forbidden", { status: 403 });
      return new Response(await reportPage(env), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }
    return new Response(`${VERSION} працює`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(cron(env));
  },
};
