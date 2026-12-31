// Контрольні сценарії v3.1. Запуск: node worker/test/v31.test.mjs
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { fileURLToPath } from "node:url";
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "tr-"));
fs.copyFileSync(path.join(src, "app.html.js"), path.join(dir, "app.html.js"));
fs.writeFileSync(path.join(dir, "package.json"), '{"type":"module"}');
fs.writeFileSync(path.join(dir, "index.js"), fs.readFileSync(path.join(src, "index.js"), "utf8") + `
export const T = { txSwaps, hlStep, hlAll, swTrack, alphaCalc, hiddenCalc, hiddenStep, freshW, cgTrending, interestCheck, cron, alphaView, COST, SW_SEED, setSent: (x) => { SENT = x; SUB = 0; } };`);
const { T } = await import(path.join(dir, "index.js"));
const st0 = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => st0(f, 0, ...a); // без очікувань
console.log = ((l) => (...a) => /^(HTTP|HELIUS|FETCH|cron|TG)/.test(String(a[0])) ? (String(a[0]) === "cron" && (cronErr.push(a.join(" ")))) : l(...a))(console.log);
const cronErr = []; let ok = 0, bad = 0;
const t = (n, c, x) => { c ? ok++ : bad++; console.log(`${c ? "PASS" : "FAIL"} ${n}${c ? "" : " → " + JSON.stringify(x)}`); };
const kv = (o = {}) => { const m = new Map(Object.entries(o).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)])); return { m, get: async (k, j) => { const v = m.get(k); return v == null ? null : j === "json" ? JSON.parse(v) : v; }, put: async (k, v) => void m.set(k, v), delete: async (k) => void m.delete(k), json: (k) => JSON.parse(m.get(k) || "null") }; };
const res = (b, s = 200) => new Response(JSON.stringify(b), { status: s });
const now = Date.now(), H = 36e5, U = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

// ---- обміни ----
const b = (i, m, a, o = "W") => ({ accountIndex: i, mint: m, owner: o, uiTokenAmount: { uiAmount: a } });
const JUP = { programId: "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4" }, SPL = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const tx = (pre, post, ins = [JUP], w = "W", s0 = 1e9, s1 = 1e9) => ({ meta: { err: null, fee: 0, preBalances: [s0], postBalances: [s1], preTokenBalances: pre, postTokenBalances: post }, transaction: { message: { accountKeys: [w, "a1", "a2", "a3", "a4"], instructions: ins } }, blockTime: Math.floor(now / 1e3), slot: 1 });
const sw = (x) => T.txSwaps(x).map((q) => [q.side, q.mint, q.usd]), eq = (a, c) => JSON.stringify(a) === JSON.stringify(c);
let r = sw(tx([b(1, U, 500), b(2, "A", 0)], [b(1, U, 0), b(2, "A", 10)])); t("1 реальна покупка $500", eq(r, [["buy", "A", 500]]), r);
r = sw(tx([b(1, U, 0), b(2, "A", 10)], [b(1, U, 500), b(2, "A", 0)])); t("2 продаж $500", eq(r, [["sell", "A", 500]]), r);
r = sw(tx([b(2, "A", 0)], [b(2, "A", 10)])); t("3 безкоштовні токени", !r.length, r);
r = sw(tx([b(1, U, 200), b(2, "A", 0)], [b(1, U, 0), b(2, "A", 10)])); t("4 покупка менше $300", !r.length, r);
const pre5 = [b(1, U, 500), b(2, "A", 0), b(3, U, 0, "X")], post5 = [b(1, U, 0), b(2, "A", 10), b(3, U, 500, "X")];
const tr = { programId: SPL, parsed: { type: "transferChecked", info: { source: "a1", destination: "a3", authority: "W", mint: U, tokenAmount: { uiAmount: 500 } } } };
r = sw(tx(pre5, post5, [tr])); t("5 переказ USDC + чужий токен", !r.length, r);
r = sw(tx(pre5, post5, [tr, { programId: "Airdrop1111" }])); t("5б те саме, але через програму роздачі", !r.length, r);
r = sw(tx([b(1, U, 800), b(2, "A", 0), b(3, "B", 0)], [b(1, U, 0), b(2, "A", 10), b(3, "B", 10)])); t("6 два токени за $800 — по $400", eq(r, [["buy", "A", 400], ["buy", "B", 400]]), r);
r = sw(tx([b(2, "A", 0)], [b(2, "A", 10)], [{ programId: "11111111111111111111111111111111", parsed: { type: "transfer", info: { source: "W", destination: "tmp", lamports: 4e9 } } }, { programId: SPL, parsed: { type: "syncNative", info: { account: "tmp" } } }, JUP], "W", 5e9, 1e9)); t("6б покупка за SOL через тимчасовий wSOL", r.length === 1 && r[0][0] === "buy" && r[0][2] > 500, r);

// ---- кити ----
const pos = (c, sz, px) => ({ position: { coin: c, szi: String(sz), positionValue: String(Math.abs(sz) * px), entryPx: String(px) } });
const env0 = { KV: kv() }, ALL = (await T.hlAll(env0)).map((x) => x.a), A = ALL[0];
const runHL = async (snap, book, fails = {}) => { const env = { KV: kv({ "hl:snap": snap }) }, out = [], loud = [], sig = []; T.setSent({}); const tried = {};
  globalThis.fetch = async (u, o) => { const a = JSON.parse(o.body).user; tried[a] = (tried[a] || 0) + 1; return tried[a] <= (fails[a] || 0) ? res({}, 429) : res({ assetPositions: book[a] || [] }); };
  await T.hlStep(env, { whaleAlerts: true }, [], now, (k, x, s) => (sig.push(s), true), async (x) => void loud.push(x), out); return { s: env.KV.json("hl:snap"), out, loud, sig, tried }; };
const S0 = (sz, px, c = "BTC", ts = now - 18e5) => ({ ts, p: Object.fromEntries(ALL.map((a) => [a, a === A ? { [c]: [sz * px, px, px, sz] } : {}])) });
r = await runHL(S0(100, 5e4), { [A]: [pos("BTC", 100, 6e4)] }); t("7 ріст BTC без дії кита", r.s.ev.length === 0, r.s.ev);
r = await runHL(S0(100, 5e4), { [A]: [pos("BTC", 200, 5e4)] }); t("8 реальне збільшення позиції", r.s.ev.length === 1 && r.s.ev[0].d === 5e6, r.s.ev);
r = await runHL(S0(100, 5e4), {}, { [A]: 9 }); t("9 збій API: дані кита збережено з віком", r.s.p[A]?.BTC?.[3] === 100 && r.s.t[A] === now - 18e5 && r.s.ok === ALL.length - 1, r.s.p[A]);
r = await runHL(r.s, { [A]: [pos("BTC", 200, 5e4)] }); t("9б після збою зміну не втрачено", r.s.ev.length === 1, r.s.ev);
r = await runHL(S0(100, 5e4), { [A]: [pos("BTC", 100, 5e4)] }, { [A]: 2 }); t("9в повтор запиту спрацював", r.s.ok === ALL.length, r.s.ok);
r = await runHL(S0(100, 5e4, "BTC", now - 5 * H), {}, { [A]: 9 }); t("9г дані старші 3 год відкинуто", !r.s.p[A], r.s.p[A]);
r = await runHL(S0(-2000, 5e4), { [A]: [pos("BTC", -2000, 5e4)] }); t("9д кити одним рядком", r.out[0] === "🐳 Кити: BTC ШОРТ" && !r.loud.length, r.out);
r = await runHL(r.s, { [A]: [pos("BTC", -2100, 5e4)] }); t("9е без повтору, якщо бік той самий", !r.out.length, r.out);
const three = ALL.slice(0, 3); r = await runHL({ ts: now - 18e5, p: Object.fromEntries(ALL.map((a) => [a, {}])) }, Object.fromEntries(three.map((a) => [a, [pos("SMALL", 4e5, 1)]])));
t("9є 3 кити в малій монеті — ф'ючерсне накопичення", r.loud.length === 1 && /Ф'ЮЧЕРСНЕ/.test(r.loud[0]) && r.sig.some((x) => x?.type === "hidf"), r.loud);

// ---- рейтинг ----
const base = { pre: {}, wl: {}, hl: { agg: {}, ev: [] }, st: { ok: now }, sigs: [], mx: {}, now }, C = (x) => T.alphaCalc({ ...base, ...x }), all = (o) => ["e", "a", "m", "d"].flatMap((c) => o[c].map((q) => c + ":" + q.sym));
const mx = (s, p, ch) => ({ [s]: { lastPrice: String(p), priceChangePercent: String(ch / 100) } }), hl = (c, L, S, ts = now) => ({ ts, agg: { [c]: { L, S, nL: 1, nS: 1, px: 0 } }, ev: [] });
const pre = (I, M, ts = now, px = 1, ch = 0) => ({ cts: ts, c: [{ sym: "ZZ", kind: "c", px, ch24: ch, I, M }] });
r = C({ hl: hl("NOPX", 5e7, 0), pre: { cts: now, c: [{ sym: "NOPX", kind: "c", px: null, I: 4, M: 4 }] } }); t("10 монета без ціни не в рейтингу", !all(r).length, all(r));
r = C({ hl: hl("XMR", 5e7, 0), mx: mx("XMR", 300, 1) }); t("10б лише кити — не в рейтингу", !all(r).length, all(r));
r = C({ pre: pre(4, 4) }); t("10в інтерес + гроші — 🟡", eq(all(r), ["a:ZZ"]), all(r));
r = C({ pre: pre(4, 0), wl: { "c:ZZ": { sym: "ZZ", p0: 1, why: { pre5: now, interest: now, oi: now } } } }); t("НЕЗАЛЕЖНІСТЬ: одне джерело + 📡 — не дві ознаки", !all(r).length, all(r));
const g = (type, o = {}) => ({ type, src: "gt", tok: "MM", ref: "MM", sym: "MEM", ts: now - H, p0: 1, last: 1.02, lt: now, liq: 5e4, path: {}, ...o });
const buys = { MM: { w1: { t: now, usd: 900 }, w2: { t: now, usd: 900 }, w3: { t: now, usd: 900 } } }, net = { MM: { w1: 900, w2: 900, w3: 900 } };
r = C({ sigs: [g("smart")], st: { ok: now, buys, net } }); t("НЕЗАЛЕЖНІСТЬ: гаманці + сигнал про гаманці — не дві ознаки", !all(r).length, all(r));
r = C({ sigs: [g("early")], st: { ok: now, buys, net } }); t("гаманці + поведінка монети — 🟡", eq(all(r), ["a:MEM"]), all(r));
r = C({ sigs: [g("hid")], st: { ok: now, buys, net } }); t("приховане накопичення проходить без новин", eq(all(r), ["a:MEM"]), all(r));
r = C({ sigs: [g("early", { last: 0.01, rug: true })], st: { ok: now, buys, net } }); t("мертва монета не в рейтингу", !all(r).length, all(r));
r = C({ sigs: [g("early", { last: 1.1, max: 1.8, path: { 1: 1.8 } })], st: { ok: now, buys, net } }); t("після ×1.5 монета не 🌱 і не 🟡", !all(r).some((x) => /^[ea]:/.test(x)), all(r));
r = C({ sigs: [g("early", { last: 1, path: { 1: 3 } })] }); t("🔴 пояснює падіння від піку", r.d.length === 1 && r.d[0].why[0] === "📉 -67% від піку", r.d);
t("СВІЖІСТЬ: вага 1 / 0.5 / 0", T.freshW(5e5) === 1 && T.freshW(2 * H) === 0.5 && T.freshW(4 * H) === 0 && T.freshW(NaN) === 0);
r = [C({ pre: pre(4, 4) }).a[0].sc, C({ pre: pre(4, 4, now - 2 * H) }).a.concat(C({ pre: pre(4, 4, now - 2 * H) }).e).map((x) => x.sc), all(C({ pre: pre(4, 4, now - 4 * H) }))]; t("СВІЖІСТЬ: 2 год — менше балів, 4 год — не враховано", r[0] === 30 && r[1].every((x) => x <= 15) && !r[2].length, r);
r = T.alphaCalc(base); t("порожній рейтинг — нормальний результат", !all(r).length);

// ---- приховане накопичення ----
const lg = (n, u, px = 1) => Array.from({ length: n }, (_, i) => ["w" + i, now - 2 * H + i * 1e5, u, 100 + i, px]);
t("🧪 3 гаманці, $6000, ціна +2%", T.hiddenCalc(lg(3, 2000), now, 1.02).ok);
t("🧪 ціна вже +30% — ні", !T.hiddenCalc(lg(3, 2000), now, 1.3).ok);
t("🧪 2 гаманці — ні", !T.hiddenCalc(lg(2, 9000), now, 1).ok);
t("🧪 чисті покупки < $5000 — ні", !T.hiddenCalc([...lg(3, 2000), ["z", now, -3000, 9, 1]], now, 1).ok);
t("🧪 один блок = один гравець", !T.hiddenCalc(lg(4, 3000).map((x) => [x[0], x[1], x[2], 7, 1]), now, 1).ok);
const hidRun = async (sym) => { const loud = [], sig = []; T.setSent({}); globalThis.fetch = async () => res([{ id: "MM", symbol: sym, name: sym, usdPrice: 1.01, liquidity: 9e4, holderCount: 900, firstPool: { createdAt: new Date(now - 9 * H).toISOString() }, stats1h: {}, stats24h: {}, stats5m: {}, stats6h: {}, audit: {} }]);
  await T.hiddenStep({ KV: kv() }, { smartAlerts: true }, { log: { MM: lg(4, 2000) } }, now, (k, x, s) => (sig.push(s), true), async (x) => void loud.push(x)); return { loud, sig }; };
r = await hidRun("GEM"); t("🧪 сповіщення надсилається", r.loud.length === 1 && r.sig[0].type === "hid", r); const sample = r.loud[0];
r = await hidRun("jitoSOL"); t("🧪 стейкінг SOL — ні", !r.loud.length && !r.sig.length, r);

// ---- черга ----
const W0 = T.SW_SEED;
const runSW = async (st, sigsFor, txFor, t0 = now) => { const env = { HELIUS_KEY: "x", KV: kv({ "sw:st": st }) }; T.setSent({}); let calls = 0;
  globalThis.fetch = async (u, o) => { if (!String(u).includes("helius")) return String(u).includes("price/v3") ? res({ A: { usdPrice: 60 } }) : res([]); const q = JSON.parse(o.body); if (q.method === "getSignaturesForAddress") return res({ result: sigsFor(q.params[0], q.params[1]) }); calls++; const v = txFor(q.params[0]); return v === 429 ? res({}, 429) : res({ result: v }); };
  await T.swTrack(env, {}, [], t0, () => true, async () => {}); return { s: env.KV.json("sw:st"), calls }; };
const w = W0[0], last = Object.fromEntries(W0.map((x) => [x, "old"])), t0 = W0.indexOf(w) % 2 === Math.floor(now / 3e5) % 2 ? now : now + 3e5;
const many = Array.from({ length: 55 }, (_, i) => ({ signature: "s" + i, err: null, blockTime: Math.floor(t0 / 1e3) - i }));
const none = tx([], []); r = await runSW({ last }, (x) => (x === w ? many : []), () => none, t0);
t("ЧЕРГА: 55 нових транзакцій — жодної не втрачено", r.calls + (r.s.q[w]?.length || 0) === 55 && r.s.drop === 0, [r.calls, r.s.q[w]?.length, r.s.drop]);
let k = r; let runs = 1; while (k.s.q[w] && runs < 20) { k = await runSW(k.s, () => [], () => none, t0); runs++; } t(`ЧЕРГА: повністю розібрана (${runs} запусків)`, !k.s.q[w], k.s.q[w]?.length);
r = await runSW({ last, q: { [w]: [["dead", t0 - 5 * H], ["live", t0 - H]] } }, () => [], () => none, t0); t("ЧЕРГА: старші 4 год прибрано й пораховано", r.calls === 1 && r.s.drop === 1, [r.calls, r.s.drop]);
r = await runSW({ last }, (x) => (x === w ? many.slice(0, 2) : []), () => 429, t0); t("ЧЕРГА: відмова Helius — транзакції лишаються", r.s.q[w]?.length === 2, r.s.q);
r = await runSW({ last }, (x) => (x === w ? many.slice(0, 1) : []), () => tx([b(2, "A", 10, w), b(3, "B", 0, w)], [b(2, "A", 0, w), b(3, "B", 5, w)], [JUP], w), t0);
t("ТОКЕН → ТОКЕН: продаж A і покупка B по $600", r.s.sells.A?.[w]?.usd === 600 && r.s.buys.B?.[w]?.usd === 600, [r.s.sells, r.s.buys]);

const w2 = W0[W0.indexOf(w) + 2]; r = await runSW({ last }, (x) => (x === w ? Array.from({ length: 100 }, (_, i) => ({ signature: "r" + i, err: null, blockTime: Math.floor(t0 / 1e3) - i })) : x === w2 ? many : []), () => none, t0);
t("ЧЕРГА: робот не забирає запити в інших", r.calls === 65 && r.s.hfDrop === 90 && r.s.drop === 0 && !r.s.q[w2], [r.calls, r.s.hfDrop, r.s.drop, r.s.q[w2]?.length]);
t("🧪 одна крива ціна не псує розрахунок", T.hiddenCalc([["w9", now - 3 * H, 400, 1, 50], ...lg(4, 2000)], now, 1.02).ok);

// ---- CoinGecko 429 ----
globalThis.fetch = async () => res({}, 429); const e1 = { KV: kv({ "cg:last": { ts: now - 2 * H, coins: [{ item: { id: "x" } }] }, "cg:prev": { ranks: { x: 1 }, seen: { x: now } } }) };
T.setSent({}); r = await T.cgTrending(e1); t("CoinGecko 429 — останні дані з віком 2 год", r.coins.length === 1 && Math.abs(r.age - 2 * H) < 5e3, r);
await T.interestCheck(e1); t("CoinGecko 429 — пам'ять про тренди не стерто", e1.KV.json("cg:prev").ranks.x === 1);
t("витрати залежать від ліквідності", T.COST({ src: "gt", liq: 2e4 }) > T.COST({ src: "gt", liq: 2e5 }));

// ---- повний запуск на збережених даних (якщо є) ----
const RealDate = Date;
for (const mode of ["усі API відмовляють", "порожні відповіді"]) {
  const snap = process.env.KV_SNAP ? JSON.parse(fs.readFileSync(process.env.KV_SNAP, "utf8")) : {}; const env = { TG_TOKEN: "t", TG_CHAT: "1", HELIUS_KEY: "h", BIRDEYE_KEY: "b", FINNHUB_KEY: "f", KV: kv(snap) };
  const n30 = Math.ceil(now / 18e5) * 18e5 + 6e4; globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [n30])); } static now() { return n30; } };
  const old = env.KV.json("sig:list")?.length || 0; let tgN = 0;
  globalThis.fetch = async (u) => { if (String(u).includes("api.telegram.org")) { tgN++; return res({ ok: true, result: { message_id: 1 } }); } return mode[0] === "у" ? res({}, 429) : res({}); };
  cronErr.length = 0; await T.cron(env); globalThis.Date = RealDate;
  t(`повний запуск, ${mode}: без збоїв, сигнали на місці (${old})`, !cronErr.length && (env.KV.json("sig:list")?.length || 0) >= Math.min(old, 1) && (!old || env.KV.json("sig:list").length >= old * 0.95), cronErr);
}
console.log(`\nПройдено ${ok}, провалено ${bad}\n\nПриклад сповіщення:\n${sample}`); process.exit(bad ? 1 : 0);
