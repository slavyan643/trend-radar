// TREND RADAR v1.6 — Cloudflare Worker: Telegram-бот «Радар хайпу» + сповіщення кожні 30 хв
// Джерела без акаунтів: Google Trends (Trending Now RSS), GeckoTerminal (мемкоїни pump.fun/Solana),
// CoinGecko, Alpha Vantage + Finnhub (акції, безкоштовні ключі), Polymarket, Bluesky, Hacker News, GitHub, Apple, Deezer.
// Переклад і пояснення українською — Workers AI (якщо недоступний, показуємо оригінал).

const VERSION = "TREND RADAR v1.6";
const UA = { "User-Agent": "TrendRadar/1.6 (personal, non-commercial)" };
const AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

// Пороги сповіщень
const TREND_MIN = 20000;       // Google: від 20 тис. пошуків
const MEME_GROWTH = 300;       // мемкоїн: +300% за добу
const MEME_VOL = 300000;       // обсяг за добу від $300 тис.
const MEME_LIQ = 30000;        // ліквідність від $30 тис. (менше — дуже легко «руг»)
const MEME_MAX_AGE_H = 168;    // монеті не більше 7 днів
// Ранні мемкоїни (ще до великого росту)
const EARLY_MAX_AGE_H = 6, EARLY_LIQ = 20000, EARLY_VOL_H1 = 20000, EARLY_BUYERS = 50;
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
const TRACK_DAYS = 7, SIG_MAX = 500, SIG_KEEP_DAYS = 45;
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
const usd = (n) => (n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n || 0)}`);
const pct = (n) => (n == null || isNaN(n) ? "—" : `${n >= 0 ? "+" : ""}${Math.round(n)}%`);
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
async function getJSON(url, headers = {}, ttl = 120) {
  try {
    const r = await fetch(url, { headers: { ...UA, ...headers }, cf: { cacheTtl: ttl, cacheEverything: true } });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}
async function getText(url, ttl = 120) {
  try {
    const r = await fetch(url, { headers: UA, cf: { cacheTtl: ttl, cacheEverything: true } });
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

// ---------- Workers AI ----------
async function aiJSON(env, prompt, maxTokens = 2500) {
  if (!env.AI) return null;
  try {
    const r = await env.AI.run(AI_MODEL, {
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
    console.log("AI error", String(e));
    return null;
  }
}
async function translate(env, texts) {
  if (!texts.length) return texts;
  const out = await aiJSON(env,
    "Translate each string to Ukrainian. Keep names, tickers, brands and product names unchanged. " +
    "Be short and natural. Return ONLY a JSON array of strings with the same length and order.\n" + JSON.stringify(texts));
  return Array.isArray(out) && out.length === texts.length ? out.map((x, i) => String(x || texts[i])) : texts;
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
  const miss = items.filter((x) => !ai[x.q]).slice(0, 25);
  if (miss.length) {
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

// ---------- Мемкоїни (GeckoTerminal) ----------
async function memes(env, fresh = false) {
  const load = async () => {
    const seen = new Map();
    const urls = ["trending_pools?duration=1h&page=1", "trending_pools?duration=24h&page=1", "new_pools?page=1"];
    for (const u of urls) {
      const j = await getJSON(`https://api.geckoterminal.com/api/v2/networks/solana/${u}`, { Accept: "application/json" }, 60);
      for (const p of j?.data || []) {
        const a = p.attributes || {};
        const addr = a.address;
        if (!addr || seen.has(addr)) continue;
        const pc = a.price_change_percentage || {}, vol = a.volume_usd || {}, tx = a.transactions?.h1 || {};
        seen.set(addr, {
          addr, sym: String(a.name || "?").split(" / ")[0], h1: +pc.h1, h6: +pc.h6, h24: +pc.h24,
          vol: +vol.h24 || 0, v1: +vol.h1 || 0, v6: +vol.h6 || 0, buyers: +tx.buyers || 0, sellers: +tx.sellers || 0,
          liq: +a.reserve_in_usd || 0, fdv: +a.fdv_usd || 0, price: +a.base_token_price_usd || 0,
          ageH: a.pool_created_at ? (Date.now() - Date.parse(a.pool_created_at)) / 36e5 : 1e9,
          token: String(p.relationships?.base_token?.data?.id || "").replace(/^solana_/, ""),
          dex: p.relationships?.dex?.data?.id || "", url: `https://www.geckoterminal.com/solana/pools/${addr}`,
        });
      }
    }
    for (const m of seen.values()) {
      m.fake = m.buyers >= FAKE_MIN_BUYERS && m.sellers < m.buyers * FAKE_SELL_RATIO;
      m.thin = m.fdv > 0 && m.liq > 0 && m.liq / m.fdv < 0.05;
    }
    return [...seen.values()].sort((a, b) => b.vol - a.vol);
  };
  return fresh ? load() : cached(env, "memes", 180, load);
}
// Ранній сигнал: молода монета, обсяг за годину різко вищий за середній, покупців більше, ніж продавців
function isEarly(m) {
  const avgH = m.ageH >= 2 ? m.v6 / Math.min(6, m.ageH) : 0;
  return m.ageH <= EARLY_MAX_AGE_H && m.liq >= EARLY_LIQ && m.v1 >= EARLY_VOL_H1 && m.buyers >= EARLY_BUYERS &&
    m.buyers > m.sellers && !(m.h24 >= MEME_GROWTH) && (avgH === 0 || m.v1 >= 3 * avgH);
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
    (m.buyers ? `    за годину: ${m.buyers} покупців / ${m.sellers} продавців · обсяг ${usd(m.v1)}\n` : "") +
    (boosted ? "    💰 автори платять за просування на DexScreener\n" : "") +
    (m.fake ? `    ⚠️ схоже на штучні покупки: продавців лише ${Math.round((m.sellers / m.buyers) * 100)}% від покупців\n` : "") +
    (m.thin ? "    ⚠️ тонка ліквідність відносно капи: ціну легко обвалити\n" : "") +
    `    <a href="${m.url}">графік →</a>`;
}

// ---------- Інші джерела ----------
async function coins(env) {
  return cached(env, "coins", 600, async () => {
    const j = await getJSON("https://api.coingecko.com/api/v3/search/trending", {}, 300);
    return (j?.coins || []).slice(0, 12).map(({ item: it }) => ({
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
  return cached(env, "fnews", 1800, async () => {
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
  return cached(env, "poly", 1200, async () => {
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
  return cached(env, "bsky", 1200, async () => {
    const j = await getJSON("https://public.api.bsky.app/xrpc/app.bsky.unspecced.getTrends?limit=10", {}, 300);
    const L = (j?.trends || []).slice(0, 10);
    const tr = await translate(env, L.flatMap((t) => [t.displayName || t.topic, t.description || ""]));
    return L.map((t, i) => ({ t: tr[2 * i], d: tr[2 * i + 1], posts: t.postCount || 0, cat: t.category || "", url: "https://bsky.app" + (t.link || "") }));
  });
}
async function hn(env) {
  return cached(env, "hn", 1800, async () => {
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
async function okxSnapshot(env) {
  const [oi, tk] = await Promise.all([
    getJSON("https://www.okx.com/api/v5/public/open-interest?instType=SWAP", {}, 60),
    getJSON("https://www.okx.com/api/v5/market/tickers?instType=SWAP", {}, 60),
  ]);
  if (!oi?.data || !tk?.data) return null;
  const last = {};
  for (const t of tk.data) last[t.instId] = +t.last;
  const d = {};
  for (const o of oi.data) if (/-USDT-SWAP$/.test(o.instId) && last[o.instId]) d[o.instId] = [Math.round(+o.oiUsd || 0), last[o.instId]];
  const hist = await kvJSON(env, "oi:hist", []);
  hist.push({ ts: Date.now(), d });
  while (hist.length > 6) hist.shift();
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
const fmtOi = (x) => `• <a href="https://www.okx.com/trade-swap/${x.id.toLowerCase()}">${esc(x.sym)}</a> OI ${pct(x.oiChg)} · ціна ${pct(x.pxChg)} · OI ${usd(x.oiUsd)}`;
// ---------- Інтерес CoinGecko: тренд без росту ціни ----------
async function interestCheck(env) {
  const L = (await getJSON("https://api.coingecko.com/api/v3/search/trending", {}, 60))?.coins || [];
  const prev = await kvJSON(env, "cg:prev", { ranks: {}, seen: {} });
  const now = Date.now();
  const out = [];
  L.slice(0, 15).forEach(({ item: it }, i) => {
    const ch = it.data?.price_change_percentage_24h?.usd;
    const was = prev.ranks[it.id];
    const newcomer = !prev.seen[it.id] || now - prev.seen[it.id] > 3 * 864e5;
    const climbed = was != null && was - i >= 5;
    if ((newcomer || climbed) && ch != null && Math.abs(ch) < INTEREST_MAX_CHG && Object.keys(prev.ranks).length)
      out.push({ id: it.id, name: it.name, sym: it.symbol, rank: i + 1, mcap: it.market_cap_rank, ch, newcomer, price: +it.data?.price || 0, url: `https://www.coingecko.com/en/coins/${it.id}` });
  });
  const ranks = {};
  L.slice(0, 15).forEach(({ item: it }, i) => { ranks[it.id] = i; prev.seen[it.id] = prev.seen[it.id] && now - prev.seen[it.id] < 3 * 864e5 ? prev.seen[it.id] : now; });
  for (const k of Object.keys(prev.seen)) if (now - prev.seen[k] > 7 * 864e5) delete prev.seen[k];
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
  return cached(env, "polyc", 1200, async () => {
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
  for (let k = 0; k < 15; k++) batch.push(DEV_REPOS[(st.i + k) % DEV_REPOS.length]);
  st.i = (st.i + 15) % DEV_REPOS.length;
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

// ---------- Статистика сигналів ----------
// Кожен надісланий сигнал записується з ціною в момент відправки. Потім бот стежить за ціною 7 днів:
// ціна через добу і 7 днів, максимум і мінімум (за першу добу і за весь час).
const SIG_TYPES = {
  early: "🌱 Ранні мемкоїни", meme: "🐸 Мемкоїни, що злетіли", interest: "👀 Шукають, ціна стоїть",
  acc: "🧲 Накопичення", oi: "📊 Ф'ючерси OKX", list: "🏦 Нові лістинги", poly: "🎲 Крипто-ставки",
};
const median = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
// зміна: для Polymarket — пункти ймовірності в напрямку сигналу, для решти — відсотки
const chgOf = (g, p) => (p == null || !g.p0 ? null : g.src === "pm" ? (p - g.p0) * (g.dir || 1) : (p / g.p0 - 1) * 100);
const fmtChg = (g, v) => (v == null ? "—" : g.src === "pm" ? `${v >= 0 ? "+" : ""}${v.toFixed(1)} п.п.` : pct(v));

async function priceFetch(env, sigs) {
  const out = {};
  const by = (src) => sigs.filter((g) => g.src === src);
  const gt = [...new Set(by("gt").map((g) => g.ref))];
  for (let i = 0; i < gt.length; i += 30) {
    const j = await getJSON(`https://api.geckoterminal.com/api/v2/networks/solana/pools/multi/${gt.slice(i, i + 30).join(",")}`, { Accept: "application/json" }, 60);
    for (const p of j?.data || []) out["gt:" + p.attributes?.address] = +p.attributes?.base_token_price_usd || null;
  }
  const cg = [...new Set(by("cg").map((g) => g.ref))];
  for (let i = 0; i < cg.length; i += 100) {
    const j = await getJSON(`https://api.coingecko.com/api/v3/simple/price?ids=${cg.slice(i, i + 100).join(",")}&vs_currencies=usd`, {}, 60);
    for (const [id, v] of Object.entries(j || {})) out["cg:" + id] = +v.usd || null;
  }
  let calls = 0;
  for (const g of sigs) {
    if (calls >= 12 || out[g.src + ":" + g.ref] !== undefined) continue;
    if (g.src === "okx") {
      calls++;
      const j = await getJSON(`https://www.okx.com/api/v5/market/ticker?instId=${g.ref}`, {}, 60);
      out["okx:" + g.ref] = +j?.data?.[0]?.last || null;
    } else if (g.src === "cb") {
      calls++;
      const j = await getJSON(`https://api.exchange.coinbase.com/products/${g.ref}-USD/ticker`, {}, 60);
      let px = +j?.price || null;
      if (!px) {
        const k = await getJSON(`https://api.kraken.com/0/public/Ticker?pair=${g.ref}USD`, {}, 60);
        const r = k?.result && Object.values(k.result)[0];
        px = r ? +r.c?.[0] || null : null;
      }
      out["cb:" + g.ref] = px;
    } else if (g.src === "pm") {
      calls++;
      const j = await getJSON(`https://gamma-api.polymarket.com/markets/${g.ref}`, {}, 60);
      try { out["pm:" + g.ref] = parseFloat(JSON.parse(j.outcomePrices)[0]) * 100; } catch { out["pm:" + g.ref] = null; }
    }
  }
  return out;
}
// Оновлення цін: мемкоїни щоразу (дешево, одним запитом), решта — раз на 2 год. Повертає сповіщення про ×2 / ×5.
async function trackSignals(env, sigs, now) {
  const active = sigs.filter((g) => !g.done && (g.src === "gt" || now - (g.lt || g.ts) >= 2 * 36e5));
  if (!active.length) return [];
  const px = await priceFetch(env, active);
  const follow = [];
  for (const g of active) {
    const p = px[g.src + ":" + g.ref];
    if (p == null || !(p > 0) && g.src !== "pm") continue;
    const age = now - g.ts;
    g.last = p; g.lt = now;
    g.max = Math.max(g.max ?? g.p0, p); g.min = Math.min(g.min ?? g.p0, p);
    if (age <= 864e5) { g.max1 = Math.max(g.max1 ?? g.p0, p); g.min1 = Math.min(g.min1 ?? g.p0, p); }
    if (g.p1 == null && age >= 864e5) g.p1 = p;
    if (age >= TRACK_DAYS * 864e5) { g.p7 = p; g.done = true; }
    if (g.src !== "pm" && g.p0 > 0) {
      const x = p / g.p0, h = Math.max(1, Math.round(age / 36e5));
      if (!g.m5 && x >= 5) { g.m5 = g.m2 = true; follow.push(`🎯 <b>${esc(g.sym)}</b> — ×${x.toFixed(1)} від сигналу «${SIG_TYPES[g.type]}» ${h} год тому`); }
      else if (!g.m2 && x >= 2) { g.m2 = true; follow.push(`🎯 <b>${esc(g.sym)}</b> — ×${x.toFixed(1)} від сигналу «${SIG_TYPES[g.type]}» ${h} год тому`); }
    }
  }
  return follow;
}
function typeStats(sigs, type, filter = () => true) {
  const L = sigs.filter((g) => g.type === type && filter(g));
  const d1 = L.filter((g) => g.p1 != null), d7 = L.filter((g) => g.p7 != null);
  const c1 = d1.map((g) => chgOf(g, g.p1)), c7 = d7.map((g) => chgOf(g, g.p7));
  const pk1 = (g) => g.max1 ?? Math.max(g.p0, g.p1);
  const mx1 = d1.map((g) => chgOf(g, pk1(g))), mx7 = d7.map((g) => chgOf(g, g.max));
  const best = [...d1].sort((a, b) => chgOf(b, pk1(b)) - chgOf(a, pk1(a)))[0];
  const worst = [...d1].sort((a, b) => chgOf(a, a.p1) - chgOf(b, b.p1))[0];
  return {
    n: L.length, n1: d1.length, n7: d7.length,
    win1: d1.length ? (c1.filter((v) => v > 0).length / d1.length) * 100 : null, med1: median(c1), mx1: median(mx1),
    hit50: d1.length ? (mx1.filter((v) => v >= (L[0]?.src === "pm" ? 10 : 50)).length / d1.length) * 100 : null,
    win7: d7.length ? (c7.filter((v) => v > 0).length / d7.length) * 100 : null, med7: median(c7), mx7: median(mx7),
    best, worst, pk1, pm: L[0]?.src === "pm",
  };
}
function fmtTypeStats(sigs, type, title = SIG_TYPES[type], filter) {
  const t = typeStats(sigs, type, filter);
  if (!t.n) return null;
  const f = (v) => (v == null ? "—" : t.pm ? `${v >= 0 ? "+" : ""}${v.toFixed(1)} п.п.` : pct(v));
  const lines = [`<b>${title}</b> — сигналів: ${t.n}`];
  if (!t.n1) lines.push("    ⏳ чекаю першу добу після сигналів");
  else {
    lines.push(`    через добу: у плюсі ${Math.round(t.win1)}% (${t.n1}) · медіана ${f(t.med1)}`);
    lines.push(`    пік за першу добу: медіана ${f(t.mx1)} · ${t.pm ? "+10 п.п." : "+50%"} і більше — у ${Math.round(t.hit50)}%`);
  }
  if (t.n7) lines.push(`    через 7 днів: у плюсі ${Math.round(t.win7)}% (${t.n7}) · медіана ${f(t.med7)} · пік ${f(t.mx7)}`);
  if (t.best && !t.pm) lines.push(`    найкращий: ${esc(t.best.sym)} пік ${f(chgOf(t.best, t.pk1(t.best)))} · найгірший: ${esc(t.worst.sym)} ${f(chgOf(t.worst, t.worst.p1))}`);
  return lines.join("\n");
}
// Рядок «як такі сигнали відпрацьовували раніше» — додається до нових сповіщень, коли є хоча б 10 результатів
function histLine(sigs, type) {
  const t = typeStats(sigs, type);
  if (t.n1 < 10) return "";
  const f = (v) => (t.pm ? `${v >= 0 ? "+" : ""}${v.toFixed(1)} п.п.` : pct(v));
  return `\n📊 Історія таких сигналів (${t.n1}): через добу в плюсі ${Math.round(t.win1)}%, медіана ${f(t.med1)}, медіана піку ${f(t.mx1)}`;
}
async function statsView(env) {
  const sigs = await kvJSON(env, "sig:list", []);
  if (!sigs.length) return "📈 <b>Статистика сигналів</b>\n\nЩе немає записаних сигналів. Вони записуються з моменту оновлення до v1.6; перші підсумки «через добу» — через 1–2 дні.";
  const P = [`📈 <b>Статистика сигналів</b> · записано ${sigs.length} за ${Math.max(1, Math.round((Date.now() - Math.min(...sigs.map((g) => g.ts))) / 864e5))} дн.`];
  for (const t of Object.keys(SIG_TYPES)) { const x = fmtTypeStats(sigs, t); if (x) P.push(x); }
  const fk = typeStats(sigs, "early", (g) => g.fake), ok = typeStats(sigs, "early", (g) => !g.fake);
  if (fk.n1 >= 3 && ok.n1 >= 3) P.push(`⚖️ <b>Ранні мемкоїни: штучні покупки чи ні</b>\n    з позначкою ⚠️: у плюсі через добу ${Math.round(fk.win1)}% (${fk.n1}) · медіана ${pct(fk.med1)}\n    без позначки: у плюсі ${Math.round(ok.win1)}% (${ok.n1}) · медіана ${pct(ok.med1)}`);
  P.push("💡 «Медіана» — типовий результат (половина сигналів краща, половина гірша). «Пік» — скільки максимум можна було взяти, якщо продати вчасно. Ціна перевіряється кожні 30 хв – 2 год, тож піки приблизні.");
  return P.join("\n\n").slice(0, 4090);
}
async function recentView(env) {
  const sigs = (await kvJSON(env, "sig:list", [])).slice(-15).reverse();
  if (!sigs.length) return "🧾 <b>Останні сигнали</b>\n\nЩе немає записаних сигналів.";
  return "🧾 <b>Останні сигнали</b> · що з ними зараз\n\n" + sigs.map((g) =>
    `${SIG_TYPES[g.type].split(" ")[0]} <b>${esc(g.sym)}</b> · ${ago(g.ts)}${g.fake ? " ⚠️" : ""}\n    зараз ${fmtChg(g, chgOf(g, g.last))} · пік ${fmtChg(g, chgOf(g, g.max))} · мінімум ${fmtChg(g, chgOf(g, g.min))}${g.url ? ` · <a href="${esc(g.url)}">→</a>` : ""}`
  ).join("\n");
}

// ---------- Екрани ----------
async function view(env, key) {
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
    if (!ch.length) return "📊 <b>Ф'ючерси OKX</b>\n\nЗбираю історію відкритого інтересу. Перші дані будуть приблизно через 4 год.";
    const quiet = ch.filter((x) => Math.abs(x.pxChg) <= OI_MAX_PRICE).slice(0, 8);
    return `📊 <b>Ф'ючерси OKX</b> · зміна за ~${Math.round(ch[0].hours)} год\n\n` +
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
  if (key === "stats") return statsView(env);
  if (key === "recent") return recentView(env);
  return "Не зрозумів команду.";
}
async function overview(env) {
  const [tr, mm, mv, pm, bs] = await Promise.all([gTrends(env, "US"), memes(env), movers(env), poly(env), bsky(env)]);
  const parts = [`🌅 <b>Огляд зараз</b> · ${new Date().toLocaleString("uk-UA", { timeZone: "America/New_York", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}`];
  const trn = tr.filter((x) => !isSport(x));
  if (trn.length) parts.push("🔥 <b>Google США</b>\n" + trn.slice(0, 5).map((x) => `• <b>${esc(x.uk || x.q)}</b> — ${num(x.traffic)}+${x.why ? ". " + esc(x.why) : ""}`).join("\n"));
  const hot = mm.filter((m) => m.ageH <= 24 * 7).slice(0, 3);
  if (hot.length) parts.push("🐸 <b>Мемкоїни</b>\n" + hot.map((m) => `• <b>${esc(m.sym)}</b> ${pct(m.h24)} за добу, обсяг ${usd(m.vol)}`).join("\n"));
  const up = mv.filter((x) => x.kind === "up").slice(0, 3);
  if (up.length) parts.push("📈 <b>Акції — лідери росту</b>\n" + up.map((x) => `• <b>$${esc(x.t)}</b> ${pct(x.chg)} · $${x.price.toFixed(2)}`).join("\n"));
  if (pm.length) parts.push("🎲 <b>Polymarket</b>\n" + pm.slice(0, 3).map((m) => `• ${esc(m.q)} — «Так» ${m.yes != null ? Math.round(m.yes) + "%" : "—"}`).join("\n"));
  if (bs.length) parts.push("🦋 <b>Bluesky</b>\n" + bs.slice(0, 3).map((t) => `• ${esc(t.t)}`).join("\n"));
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
  alerts: "🔥 Хайп у Google (твої 5 категорій)",
  memeAlerts: "🐸 Мемкоїни, що злетіли",
  earlyAlerts: "🌱 Ранні мемкоїни (до росту)",
  interestAlerts: "👀 CoinGecko: шукають, ціна стоїть",
  listAlerts: "🏦 Нові лістинги Coinbase/Kraken",
  oiAlerts: "📊 Ф'ючерси: OI росте, ціна стоїть",
  accAlerts: "🧲 Накопичення: обсяг росте, ціна стоїть",
  polyAlerts: "🎲 Крипто-ставки: різка зміна ймовірності",
  devAlerts: "🛠 Нові релізи великих мереж",
  followAlerts: "🎯 Сигнал виріс ×2 / ×5",
  weekly: "🗓 Щотижневий звіт (неділя)",
  hideFake: "🚫 Не надсилати мемкоїни зі штучними покупками",
};
const OFF_BY_DEFAULT = new Set(["hideFake"]);
async function settings(env) {
  const s = await kvJSON(env, "settings", {});
  const out = { fav: (s.fav || [...DEFAULT_FAV]).filter((c) => CAT[c]) };
  for (const k of Object.keys(ALERTS)) out[k] = OFF_BY_DEFAULT.has(k) ? s[k] === true : s[k] !== false;
  return out;
}
const rows = (btns, n) => { const r = []; for (let i = 0; i < btns.length; i += n) r.push(btns.slice(i, i + n)); return r; };
function mainKb(s) {
  return [
    [{ text: "🌅 Огляд зараз", callback_data: "v:overview" }],
    [{ text: "🔥 Google 🇺🇸 США", callback_data: "v:us" }, { text: "🔥 Google 🇺🇦 Україна", callback_data: "v:ua" }],
    ...rows(Object.keys(CAT).map((c) => ({ text: (s.fav.includes(c) ? "⭐" : "") + CAT[c], callback_data: "v:cat_" + c })), 3),
    [{ text: "🐸 Мемкоїни", callback_data: "v:memes" }, { text: "🚀 DexScreener", callback_data: "v:dex" }, { text: "🪙 CoinGecko", callback_data: "v:coins" }],
    [{ text: "🏦 Лістинги", callback_data: "v:listings" }, { text: "📊 Ф'ючерси OKX", callback_data: "v:oi" }],
    [{ text: "🧲 Накопичення", callback_data: "v:acc" }, { text: "🎲 Крипто-ставки", callback_data: "v:polyc" }, { text: "🛠 Розробка", callback_data: "v:dev" }],
    [{ text: "📈 Акції", callback_data: "v:stocks" }, { text: "🎲 Polymarket", callback_data: "v:poly" }],
    [{ text: "🦋 Bluesky", callback_data: "v:bsky" }, { text: "🧑‍💻 Hacker News", callback_data: "v:hn" }, { text: "🛠 GitHub", callback_data: "v:gh" }],
    [{ text: "📱 Додатки", callback_data: "v:apps" }, { text: "🎵 Музика", callback_data: "v:music" }],
    [{ text: "📈 Статистика сигналів", callback_data: "v:stats" }, { text: "🧾 Останні сигнали", callback_data: "v:recent" }],
    [{ text: "⭐ Основні ✏️", callback_data: "f" }, { text: "🔔 Сповіщення ⚙️", callback_data: "al" }],
  ];
}
const backKb = (key) => [[{ text: "⬅️ Меню", callback_data: "m" }, { text: "🔄 Оновити", callback_data: "v:" + key }]];
const alertKb = (s) => [...Object.entries(ALERTS).map(([k, t]) => [{ text: (s[k] ? "✅ " : "❌ ") + t, callback_data: "x:" + k }]), [{ text: "⬅️ Готово", callback_data: "m" }]];
const ALERT_TEXT = "🔔 <b>Сповіщення</b> (перевірка кожні 30 хв)\nНатисни, щоб увімкнути або вимкнути:";
const favKb = (s) => [...rows(Object.keys(CAT).map((c) => ({ text: (s.fav.includes(c) ? "✅ " : "▫️ ") + CAT[c], callback_data: "t:" + c })), 2), [{ text: "⬅️ Готово", callback_data: "m" }]];
function menuText(s) {
  const on = Object.keys(ALERTS).filter((k) => !OFF_BY_DEFAULT.has(k) && s[k]).length;
  return `🔭 <b>Радар хайпу</b> · ${VERSION}\n\n` +
    `⭐ Основні: ${s.fav.map((c) => CAT[c]).join(", ")}\n` +
    `🔔 Увімкнено сповіщень: ${on} з ${Object.keys(ALERTS).length - OFF_BY_DEFAULT.size}\n` +
    `Вибери, що показати:`;
}

async function handleUpdate(env, u) {
  const own = (id) => String(id) === String(env.TG_CHAT);
  if (u.callback_query) {
    const q = u.callback_query, chat = q.message?.chat?.id, mid = q.message?.message_id, d = q.data || "";
    if (!own(chat)) return;
    await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: d.startsWith("v:") ? "⏳ Завантажую…" : "" });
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
  if (m && own(m.chat?.id)) {
    const s = await settings(env);
    return send(env, menuText(s), mainKb(s));
  }
}

// ---------- Сповіщення (cron кожні 30 хв) ----------
// Важкі перевірки чергуються, щоб не перевищити ліміти безкоштовного Cloudflare:
// по черзі кожні 30 хв: лістинги → ф'ючерси OKX → накопичення → релізи GitHub (кожна раз на 2 год).
async function cron(env) {
  const s = await settings(env);
  const sent = await kvJSON(env, "sent", {});
  const now = Date.now();
  for (const k of Object.keys(sent)) if (now - sent[k] > 3 * 864e5) delete sent[k];
  const out = [];
  let sigs = await kvJSON(env, "sig:list", []);
  const add = (key, text, sig) => {
    if (sent[key]) return false;
    out.push(text + (sig ? histLine(sigs, sig.type) : ""));
    sent[key] = now;
    if (sig && (sig.p0 > 0 || sig.src === "pm")) sigs.push({ ...sig, ts: now });
    return true;
  };
  const safe = async (name, fn) => { try { await fn(); } catch (e) { console.log("cron", name, String(e)); } };

  await safe("trends", async () => {
    const tr = await gTrends(env, "US", true);
    if (!s.alerts) return;
    let n = 0;
    for (const x of tr) if (n < 5 && !isSport(x) && s.fav.includes(x.cat) && x.traffic >= TREND_MIN && add("t:" + x.q, fmtTrend(x))) n++;
  });
  await safe("memes", async () => {
    if (!s.memeAlerts && !s.earlyAlerts) return;
    const all = await memes(env, true);
    const bset = new Set((await boosts(env)).map((b) => b.token));
    let n = 0, e = 0;
    const ms = (type, m) => ({ type, src: "gt", ref: m.addr, sym: m.sym, p0: m.price, fake: !!m.fake, boosted: bset.has(m.token), url: m.url });
    for (const m of all) {
      if (s.hideFake && m.fake) continue;
      if (s.memeAlerts && n < 3 && m.ageH <= MEME_MAX_AGE_H && m.h24 >= MEME_GROWTH && m.vol >= MEME_VOL && m.liq >= MEME_LIQ &&
        add("m:" + m.addr, "🐸 <b>Мемкоїн злетів</b>\n" + fmtMeme(m, null, bset.has(m.token)) + "\n⚠️ Не торговий сигнал, високий ризик «ругу».", ms("meme", m))) n++;
      if (s.earlyAlerts && e < 3 && isEarly(m) &&
        add("e:" + m.addr, "🌱 <b>Ранній мемкоїн</b> — обсяг і покупці різко ростуть\n" + fmtMeme(m, null, bset.has(m.token)) + "\n⚠️ Дуже ранній і ризикований сигнал. Не порада купувати.", ms("early", m))) e++;
    }
  });
  await safe("interest", async () => {
    const L = await interestCheck(env);
    if (s.interestAlerts) for (const c of L.slice(0, 3)) add("i:" + c.id, fmtInterest(c), { type: "interest", src: "cg", ref: c.id, sym: c.sym.toUpperCase(), p0: c.price, url: c.url });
  });
  await safe("poly", async () => {
    if (!s.polyAlerts) return;
    const hits = (await polyCrypto(env, true)).filter((m) => m.chg != null && Math.abs(m.chg) >= POLY_JUMP && m.vol >= POLY_MIN_VOL && !sent["p:" + m.id]).slice(0, 3);
    if (!hits.length) return;
    const qs = await translate(env, hits.map((m) => m.q));
    hits.forEach((m, i) => add("p:" + m.id, "🎲 <b>Крипто-ставки: різко змінилась ймовірність</b>\n" + fmtPoly({ ...m, q: qs[i] }),
      m.yes != null ? { type: "poly", src: "pm", ref: m.id, sym: String(qs[i]).slice(0, 40), p0: m.yes, dir: m.chg >= 0 ? 1 : -1, url: m.url } : null));
  });
  const slot = Math.floor(now / 18e5) % 4;
  if (slot === 0) await safe("listings", async () => {
    const L = await listingsCheck(env);
    if (s.listAlerts) for (const f of L.slice(0, 5)) {
      const px = (await priceFetch(env, [{ src: "cb", ref: f.sym }]))["cb:" + f.sym];
      add("l:" + f.ex + f.sym, `🏦 <b>Новий лістинг на ${f.ex}</b>: <b>${esc(f.sym)}</b>${px ? ` · ціна $${px}` : ""}\nЛістинг на великій біржі часто дає різкий ріст інтересу й обсягу. <a href="${f.url}">торгівля →</a>`,
        px ? { type: "list", src: "cb", ref: f.sym, sym: f.sym, p0: px, url: f.url } : null);
    }
  });
  if (slot === 2) await safe("acc", async () => {
    const { list, hours } = accChanges(await marketsSnapshot(env));
    if (s.accAlerts && hours) for (const x of list.filter((x) => x.volX >= ACC_VOL_X && Math.abs(x.chg) <= ACC_MAX_PRICE).slice(0, 3))
      add("a:" + x.id, `🧲 <b>Накопичення</b>: обсяг різко виріс, а ціна стоїть\n${fmtAcc(x)}\nЧасто хтось великий набирає або скидає позицію. Напрямок невідомий.`,
        { type: "acc", src: "cg", ref: x.id, sym: x.sym, p0: x.price, url: `https://www.coingecko.com/en/coins/${x.id}` });
  });
  if (slot === 3) await safe("dev", async () => {
    const L = await devCheck(env);
    if (s.devAlerts) for (const x of L.filter((x) => !x.pre).slice(0, 3)) add("d:" + x.repo + x.tag, fmtDev(x) + "\nНове оновлення мережі — часто привід для новин і росту інтересу.");
  });
  if (slot === 1) await safe("oi", async () => {
    const ch = oiChanges(await okxSnapshot(env));
    if (s.oiAlerts) for (const x of ch.filter((x) => x.oiChg >= OI_GROWTH && Math.abs(x.pxChg) <= OI_MAX_PRICE).slice(0, 3))
      add("o:" + x.id, `📊 <b>Ф'ючерси OKX: набирають позиції</b>\n${fmtOi(x)} (за ~${Math.round(x.hours)} год)\nВідкритий інтерес різко росте, а ціна стоїть: часто перед сильним рухом. Напрямок невідомий.`,
        { type: "oi", src: "okx", ref: x.id, sym: x.sym, p0: x.px, url: `https://www.okx.com/trade-swap/${x.id.toLowerCase()}` });
  });

  // Стеження за ціною після сигналів + сповіщення ×2 / ×5
  let follow = [];
  await safe("track", async () => { follow = await trackSignals(env, sigs, now); });
  if (s.followAlerts && follow.length) out.push("🎯 <b>Сигнали, що відпрацювали</b>\n" + follow.slice(0, 8).join("\n"));
  // Щотижневий звіт: неділя, ~10:00 за Нью-Йорком (15:00 UTC)
  const d = new Date(now), wk = d.toISOString().slice(0, 10);
  if (s.weekly && d.getUTCDay() === 0 && d.getUTCHours() === 15) await safe("weekly", async () => {
    if ((await env.KV.get("weekly:last")) === wk) return;
    await env.KV.put("weekly:last", wk);
    const week = sigs.filter((g) => now - g.ts <= 7 * 864e5 && g.src !== "pm" && g.max);
    const top = week.sort((a, b) => chgOf(b, b.max) - chgOf(a, a.max)).slice(0, 5);
    await send(env, (await statsView(env)) .replace("📈 <b>Статистика сигналів</b>", "🗓 <b>Тижневий звіт</b>") +
      (top.length ? "\n\n🏆 <b>Найкращі сигнали тижня (пік)</b>\n" + top.map((g) => `• ${esc(g.sym)} ${SIG_TYPES[g.type].split(" ")[0]} пік ${fmtChg(g, chgOf(g, g.max))} · зараз ${fmtChg(g, chgOf(g, g.last))}`).join("\n") : ""),
      [[{ text: "📋 Меню", callback_data: "m" }]]);
  });
  // Зберігаємо: не більше SIG_MAX записів і не старші за SIG_KEEP_DAYS днів
  sigs = sigs.filter((g) => now - g.ts <= SIG_KEEP_DAYS * 864e5).slice(-SIG_MAX);
  await env.KV.put("sig:list", JSON.stringify(sigs));
  if (out.length) {
    await send(env, pack("🔔 <b>Радар хайпу</b> · нові сигнали", out), [[{ text: "📋 Меню", callback_data: "m" }]]);
    await env.KV.put("sent", JSON.stringify(sent));
  }
}

async function secretOf(token) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("trend-radar:" + token));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!env.TG_TOKEN || !env.TG_CHAT) return new Response("Додай секрети TG_TOKEN і TG_CHAT у Settings → Variables and Secrets", { status: 500 });
    if (url.pathname === "/tg" && request.method === "POST") {
      if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== (await secretOf(env.TG_TOKEN))) return new Response("forbidden", { status: 403 });
      const u = await request.json().catch(() => null);
      if (u) ctx.waitUntil(handleUpdate(env, u));
      return new Response("ok");
    }
    if (url.pathname === "/setup") {
      const r = await tg(env, "setWebhook", { url: `${url.origin}/tg`, secret_token: await secretOf(env.TG_TOKEN), allowed_updates: ["message", "callback_query"], drop_pending_updates: true });
      await tg(env, "setMyCommands", { commands: [{ command: "start", description: "Меню радара" }] });
      const s = await settings(env);
      if (r?.ok) await send(env, "✅ Бот підключено!\n\n" + menuText(s), mainKb(s));
      return new Response(r?.ok ? `✅ ${VERSION}: бот підключено. Перевір Telegram.` : `❌ Помилка: ${r?.description || "немає відповіді"}`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    return new Response(`${VERSION} працює`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(cron(env));
  },
};
