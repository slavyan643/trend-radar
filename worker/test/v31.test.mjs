// Контрольні сценарії v3.1–v3.3. Запуск: node worker/test/v31.test.mjs
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { fileURLToPath } from "node:url";
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "tr-"));
fs.copyFileSync(path.join(src, "app.html.js"), path.join(dir, "app.html.js"));
fs.copyFileSync(path.join(src, "contracts.js"), path.join(dir, "contracts.js"));
fs.writeFileSync(path.join(dir, "package.json"), '{"type":"module"}');
fs.writeFileSync(path.join(dir, "index.js"), fs.readFileSync(path.join(src, "index.js"), "utf8") + `
export const T = { txSwaps, hlStep, hlAll, swTrack, alphaCalc, hiddenCalc, hiddenStep, freshW, cgTrending, interestCheck, cron, trackStep, gradeStats, gradeText, expOf, coinKey, coinCalc, coinStep, cnText, coinView, migrate34, migrate36, sendLoud, shortCalc, coinFacts, sumStats, dayText, cgLeft, holdLoad, holdStep, holdFind, handleUpdate, realTp, pastOf, fitCaption, mainKb, coinDays, marketNow, hotStep, tvlStep, bigOI, statsView, appData, rocketStep, scanStep, wlStep, memeCard, alphaView, COST, SW_SEED, setSent: (x) => { SENT = x; SUB = 0; } };`);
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
  await T.hlStep(env, { whaleAlerts: true }, [], now, (k, x, s, q) => (sig.push(s), x && !q && loud.push(x), true), async (x) => void loud.push(x), out); return { s: env.KV.json("hl:snap"), out, loud, sig, tried }; };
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
t("9є 3 кити в малій монеті — тихо в статистику (тепер це ознака в 🎯)", !r.loud.length && r.sig.some((x) => x?.type === "hidf"), r.loud);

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
  await T.hiddenStep({ KV: kv() }, { smartAlerts: true }, { log: { MM: lg(4, 2000) } }, now, (k, x, s, q) => (sig.push(s), x && !q && loud.push(x), true), async () => {}); return { loud, sig }; };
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
t("ЧЕРГА: робот не забирає запити в інших", r.calls === 55 && r.s.hfDrop === 100 && r.s.drop === 0 && !r.s.q[w2], [r.calls, r.s.hfDrop, r.s.drop, r.s.q[w2]?.length]);
t("🧪 одна крива ціна не псує розрахунок", T.hiddenCalc([["w9", now - 3 * H, 400, 1, 50], ...lg(4, 2000)], now, 1.02).ok);

// ---- CoinGecko 429 ----
globalThis.fetch = async () => res({}, 429); const e1 = { KV: kv({ "cg:last": { ts: now - 2 * H, coins: [{ item: { id: "x" } }] }, "cg:prev": { ranks: { x: 1 }, seen: { x: now } } }) };
T.setSent({}); r = await T.cgTrending(e1); t("CoinGecko 429 — останні дані з віком 2 год", r.coins.length === 1 && Math.abs(r.age - 2 * H) < 5e3, r);
await T.interestCheck(e1); t("CoinGecko 429 — пам'ять про тренди не стерто", e1.KV.json("cg:prev").ranks.x === 1);
t("витрати залежать від ліквідності", T.COST({ src: "gt", liq: 2e4 }) > T.COST({ src: "gt", liq: 2e5 }));

// ---- v3.3: градації та супровід ----
const S1 = { memes: true, followAlerts: true, rocketAlerts: true, smartAlerts: true, whaleAlerts: true, earlyAlerts: true, viralAlerts: true, preStrong: true };
const G = (type, o = {}) => ({ type, src: "gt", tok: "TT", ref: "TT", sym: "COIN", url: "https://x", ts: now - H, p0: 1, last: 1, lt: now, max: 1, liq: 1e5, path: {}, hit: {}, sent: true, v33: 1, gr: "g", E: T.expOf(S1, type), ...o });
const run = async (sigs, px = {}) => { const m = []; await T.trackStep({ KV: kv() }, S1, sigs, now, px, async (x) => void m.push(x.replace(/<[^>]+>/g, ""))); return m; };
const at = (g, x) => { g.last = g.p0 * x; g.max = Math.max(g.max, g.last); return g; };
r = await run([G("meme", { sent: false, E: undefined, last: 5, max: 5 })]); t("не було сигналу — ×5 без повідомлення", !r.length, r);
let q1 = at(G("rocket", { gr: "r" }), 1.9); r = await run([q1]); t("до цілі — тиша", !r.length, r);
at(q1, 2.1); r = await run([q1]); t("×2.1 → 🎯 ФІКСУЙ половину", r.length === 1 && /🎯 ФІКСУЙ: COIN ×2.1/.test(r[0]) && /Продай половину ·/.test(r[0]), r); const s1 = r[0];
r = await run([q1]); t("повторно те саме не пише", !r.length, r);
at(q1, 3.2); r = await run([q1]); t("×3.2 → ще частина", r.length === 1 && /половину того/.test(r[0]), r);
at(q1, 1.9); r = await run([q1]); const nt = 0.5 * 2.1 + 0.25 * 3.2 + 0.25 * 1.9 - 1; t("−40% від піку → 🔴 з правильним результатом", r.length === 1 && /🔴 ВИХОДЬ/.test(r[0]) && Math.abs(q1.res - (nt * 100 - T.COST(q1))) < 0.2, [r, q1.res, nt]); const s2 = r[0];
r = await run([at(q1, 9)]); t("після 🔴 — тиша", !r.length, r);
q1 = at(G("early"), 0.65); r = await run([q1]); t("стоп → 🔴 і мінус у результаті", /стоп/.test(r[0]) && q1.res < -35, [r, q1.res]);
q1 = at(G("early", { ts: now - 5 * H }), 1.1); r = await run([q1]); t("ранній: 4 год без цілі → 🔴", /за 4 год не дійшов/.test(r[0]), r);
q1 = G("smart", { exitWhy: "2 розумні гаманці продають" }); r = await run([q1]); t("продажі гаманців → 🔴", /гаманці продають/.test(r[0]), r);
q1 = G("early"); r = await run([q1], { "gt:TT": { liq: 3e4, src: "dex" } }); r = r.concat(await run([q1], { "gt:TT": { liq: 3e4, src: "jup" } })); t("ліквідність: збій джерела й одна перевірка — тиша", !r.length, r); r = await run([q1], { "gt:TT": { liq: 3e4, src: "jup" } }); t("зникає ліквідність двічі → 🔴", /ліквідність/.test(r[0]), r);
r = await run([at(G("early", { ts: now - 3 * H, tok: "ZZ" }), 1.6), at(G("rocket", { ts: now - H, tok: "ZZ", gr: "r", p0: 1.5, max: 1.5 }), 1.05)]); t("🟢 → 🚀: пишемо лише від найновішого сигналу", !r.length, r);
r = T.gradeStats([G("early", { res: 40, exitSent: true }), G("early", { res: -30, exitSent: true }), G("meme", { sent: false }), G("rocket", { gr: "r" }), G("early", { sent: false, ctl: "g", res: -7 })], true); r = Object.fromEntries(r.map((x) => [x.k, x])); t("статистика: тільки надіслані, з невдалими", r.g.n === 2 && r.g.win === 50 && r.g.avg === 5 && r.r.open === 1, r); t("⚖️ випадкова монета рахується окремо", r.g.rnd === -7, r.g);
const C1 = (o) => T.memeCard([], S1, { sym: "NEW", url: "https://x", price: 1, ageH: 1, ...o }, "early"); t("картка: 🟢 з входом, ціллю, стопом", /^🟢/.test(C1({})) && /Вхід .*ціль .*стоп/.test(C1({})), C1({})); t("підозріла монета: 🟡 не купувати", /^🟡/.test(C1({ fake: true })) && /Не купувати/.test(C1({ fake: true })), C1({ fake: true }));
{ const loud = [], sg = []; const add = (k, x, z) => (sg.push(z), true), L = async (x) => void loud.push(x);
  globalThis.fetch = async (u) => res(String(u).includes("24hr") ? [{ symbol: "WWUSDT", lastPrice: "1.2", priceChangePercent: "0.15", quoteVolume: "900000" }, { symbol: "QQUSDT", lastPrice: "1", priceChangePercent: "0.01", quoteVolume: "900000" }] : []); T.setSent({});
  await T.rocketStep({ KV: kv() }, S1, [{ ...G("meme"), sent: false, last: 1.8, holders: 0 }], now, {}, add, L); t("🚀 рух: надіслано й позначено", /СИЛЬНИЙ СИГНАЛ/.test(loud[0]) && sg[0].sent && sg[0].gr === "r", [loud, sg]);
  await T.wlStep({ KV: kv({ wl: { "c:WW": { sym: "WW", kind: "c", ts: now - H, last: now, p0: 1, why: { oi: now } } } }) }, S1, [], now, add, L); t("🚀 зі списку: надіслано й позначено", /СИЛЬНИЙ СИГНАЛ/.test(loud[1]) && sg[1].sent, [loud, sg]);
  const out = []; await T.scanStep({ KV: kv({ "sc:hist": [{ ts: now - 3 * H, d: { QQ: [1, 3e5, 1] } }] }) }, S1, [], now, add, L, out); t("🟡 тихий набір: спостерігай", sg.at(-1).gr === "y" && /поки не купувати/.test(out[0]), [sg.at(-1), out]); }

// ---- v3.4: нормальна крипта ----
const fl = (p = 1, a = 1e5, n = 57) => ({ c: Array.from({ length: n }, (_, i) => p * (1 + 0.01 * Math.sin(i))), a: Array(n).fill(a) });
const vol = (k, m, h = 6) => { for (let i = k.a.length - h; i < k.a.length; i++) k.a[i] *= m; return k; };
const CC = (o) => T.coinCalc({ k: fl(), p: 1, ch: 0, oi6: null, oi2: null, I: false, W: null, ...o })?.st ?? null;
t("🎯 тиша — нічого", CC({}) === null); t("🟡 лише обсяг ×2.5", CC({ k: vol(fl(), 2.5) }) === "y");
t("🟢 обсяг + позиції, ціна стоїть", CC({ k: vol(fl(), 2), oi6: 15, oi2: 3 }) === "g"); t("🟢 обсяг + кити ЛОНГ", CC({ k: vol(fl(), 2), W: "ЛОНГ" }) === "g");
t("лише інтерес + кити без грошей — ні", CC({ I: true, W: "ЛОНГ" }) === null); t("кити ШОРТ: двох ознак мало", CC({ k: vol(fl(), 1.7), oi6: 12, W: "ШОРТ" }) === null);
t("🚀 пробій коридору з обсягом", CC({ k: vol(fl(), 3, 3), p: 1.06, ch: 6 }) === "r"); t("пробій без обсягу — ні", CC({ p: 1.06, ch: 6 }) === null);
t("🚀 +25%, обсяг і позиції ростуть", CC({ k: vol(fl(), 4, 3), p: 1.25, ch: 25, oi6: 40, oi2: 10 }) === "r"); t("+25%, позиції падають — рух слабшає", CC({ k: vol(fl(), 4, 3), p: 1.25, ch: 25, oi2: -8 }) === "x");
t("+35% — дивись, що за монета", CC({ k: vol(fl(), 4, 3), p: 1.35, ch: 35 }) === "w"); t("+60% — мовчимо", CC({ k: vol(fl(), 4, 3), p: 1.6, ch: 60 }) === null); t("нова монета до доби — ні", CC({ k: fl(1, 1e5, 20) }) === null);
{ const K = vol(fl(), 2), ts = Math.floor(now / 1e3), mxT = [{ symbol: "AAAUSDT", lastPrice: "1", priceChangePercent: "0.01", quoteVolume: "3000000" }, { symbol: "LOWUSDT", lastPrice: "1", priceChangePercent: "0.01", quoteVolume: "200000" }, ...Array.from({ length: 600 }, (_, i) => ({ symbol: `Z${i}USDT`, lastPrice: "1", priceChangePercent: "0", quoteVolume: "10" }))], asked = [], OI = 1.3e6;
  globalThis.fetch = async (u) => { u = String(u); if (u.includes("binance.vision")) return res([]); if (u.includes("contract/ticker")) return res({ data: [{ symbol: "AAA_USDT", lastPrice: "1", amount24: "1000", riseFallRate: "0.01", holdVol: String(OI), fundingRate: "0.0001" }, ...Array.from({ length: 60 }, (_, i) => ({ symbol: "Q" + i + "_USDT", lastPrice: "1", amount24: "1", riseFallRate: "0", holdVol: "1" }))] }); if (u.includes("ticker/24hr")) return res(mxT); if (u.includes("contract/ticker")) return res({ data: [] }); if (u.includes("klines")) { asked.push(u); return res([...K.c.map((c, i) => [0, "1", "1", "1", String(c), "1", 0, String(K.a[i])]), [0, "1", "1", "1", "1", "1", 0, "1"]]); } return res({}, 404); };
  const env = { KV: kv({ "mexc:cs": { tf: [] }, "mx:syms": { LOW: 0 }, "cn:oi": [{ ts: now - 6 * H, d: { AAA: { mxf: 1e6 } } }, { ts: now - 2 * H, d: { AAA: { mxf: 1.2e6 } } }] }) }, loud = [], sg = [], tx = []; T.setSent({});
  const go = () => T.coinStep(env, S1, [], now, (k, x, z, q) => (sg.push(z), x && !q && tx.push(x), true), async (x) => void loud.push(x), []);
  await go(); t("🎯 наскрізно: 🟢 зі звуком, позначено для супроводу", loud.length === 1 && /набирають/.test(loud[0]) && sg.some((z) => z.type === "cn_g" && z.sent && z.gr === "g" && z.src === "mx"), [loud, sg]);
  t("монети з обсягом < $1 млн не перевіряються", asked.length > 0 && asked.every((u) => /AAA/.test(u)), asked); t("🆕 нову монету видно", tx.some((x) => /🆕/.test(x)), tx);
  loud.length = 0; await go(); t("без повтору за добу", !loud.length, loud); globalThis.cnS = [(await T.coinView(env)), T.cnText({ sym: "ENJ", p: 0.03, g: 0.34, ch: 34, st: "w", cap: 45e6, vn: "bin", vol: 3e6, v3: 3, v6: 2, oi6: null, W: null, S: [] })]; }
{ const g = { type: "smart", sym: "Max", resT: 1, res: -4.5, v33: 1 }; await T.migrate34({ KV: kv() }, [g]); t("Max не рахується в результатах", !g.v33); }
{ const sg = [], loud = []; T.setSent({}); globalThis.fetch = async () => res([]); await T.rocketStep({ KV: kv() }, { ...S1, rocketAlerts: false }, [{ ...G("meme"), sent: false, last: 1.8 }], now, {}, (k, x, z) => (sg.push(z), true), async (x) => void loud.push(x)); t("мемкоїни на паузі: записано тихо", sg.length === 1 && !sg[0].sent && !loud.length, [sg, loud]); }

{ const F = fs.readFileSync(path.join(src, "index.js"), "utf8"), calls = [...F.matchAll(/\bfetch\((?:url|"https:\/\/api\.hyper|`https:\/\/mainnet)[^;]*/g)].map((x) => x[0]); t("усі запити до джерел мають ліміт часу", calls.length >= 5 && calls.every((x) => x.includes("AbortSignal.timeout")), calls); }

t("🚀 без жодної ознаки або проти китів — ні", CC({ k: vol(fl(), 2.6, 2), p: 1.06, ch: 6 }) === null || T.coinCalc({ k: vol(fl(), 2.6, 2), p: 1.06, ch: 6, oi6: null, oi2: null }).S.length >= 1); t("🚀 при китах ШОРТ потрібні 2 ознаки", CC({ k: vol(fl(), 3, 3), p: 1.06, ch: 6, W: "ШОРТ" }) === null);
{ // справжній cron двічі з паузою 10 хв: «sent» проходить через збереження і чистку
  const RD = Date, K = vol(fl(), 2), msgs = [], mxT = [{ symbol: "AAAUSDT", lastPrice: "1", priceChangePercent: "0.01", quoteVolume: "3000000" }, ...Array.from({ length: 600 }, (_, i) => ({ symbol: `Z${i}USDT`, lastPrice: "1", priceChangePercent: "0", quoteVolume: "10" }))];
  const OI = 1.3e6, hAt = (n) => [6, 2].map((h, i) => ({ ts: n - h * H, d: { AAA: { mxf: [1e6, 1.2e6][i] } } })), env = { TG_TOKEN: "t", TG_CHAT: "1", KV: kv({ "mexc:cs": { ts: now, tf: [], m: {} } }) };
  globalThis.fetch = async (u, o) => { u = String(u); if (u.includes("api.telegram.org")) { try { msgs.push(JSON.parse(o.body).text || ""); } catch {} return res({ ok: true, result: { message_id: 1 } }); } if (u.includes("binance.vision")) return res([]); if (u.includes("contract/ticker")) return res({ data: [{ symbol: "AAA_USDT", lastPrice: "1", amount24: "1000", riseFallRate: "0.01", holdVol: String(OI), fundingRate: "0.0001" }, ...Array.from({ length: 60 }, (_, i) => ({ symbol: "Q" + i + "_USDT", lastPrice: "1", amount24: "1", riseFallRate: "0", holdVol: "1" }))] }); if (u.includes("ticker/24hr")) return res(mxT); if (u.includes("contract/ticker")) return res({ data: [] }); if (u.includes("klines")) return res([...K.c.map((c, i) => [0, "1", "1", "1", String(c), "1", 0, String(K.a[i])]), [0, "1", "1", "1", "1", "1", 0, "1"]]); return res({}, 404); };
  const t1 = Math.ceil(now / 36e5) * 36e5 + 10 * 6e4 + 5e3, cnt = [];
  for (const d of [0, 6e5, 12e5]) { const N = t1 + d; await env.KV.put("cn:oi", JSON.stringify(hAt(N))); globalThis.Date = class extends RD { constructor(...a) { super(...(a.length ? a : [N])); } static now() { return N; } }; await T.cron(env); globalThis.Date = RD; cnt.push(msgs.filter((x) => /AAA/.test(x) && /набирають/.test(x)).length); }
  t("наскрізно через cron: сигнал один раз, без повторів кожні 10 хв", cnt.join() === "1,1,1", cnt); }
{ const L = ["a", "b"].map((x, i) => ({ type: "cn_g", sym: "SPX", ts: now + i })); T.setSent({}); await T.migrate36({ KV: kv() }, L, now); t("дублікати прибрано зі статистики", L.length === 1); }

t("обсяг росте лише на одній біржі — не ознака", CC({ k: vol(fl(), 2), oi6: 15, v2: 0.9 }) !== "g"); t("обсяг підтверджено на другій", CC({ k: vol(fl(), 2), oi6: 15, v2: 1.5 }) === "g"); t("🏦 гроші в протоколі + обсяг → 🟢", CC({ k: vol(fl(), 2), D: true }) === "g"); t("стейблкоїн пропускаємо", CC({ k: { c: Array(57).fill(1), a: Array(57).fill(1e5) }, oi6: 50 }) === null);
{ const txt = [T.cnText({ sym: "SPX", vn: "bin", p: 0.286, g: 0.03, ch: 3, st: "g", v3: 1, v6: 2, v2: 1.4, oi6: 28, big: ["Binance", "Bybit"], W: "ЛОНГ", S: ["V", "O", "W"] })]; t("повідомлення — 3 рядки + стан ринку", txt[0].split("\n").length === 3, txt); globalThis.cnS.push(...txt); }
{ const calls = []; globalThis.fetch = async (u, o) => { calls.push([String(u).split("/").pop(), JSON.parse(o.body)]); return res({ ok: true, result: { message_id: calls.length } }); }; const env = { TG_TOKEN: "t", TG_CHAT: "1", KV: kv() }; await T.sendLoud(env, "a"); await T.sendLoud(env, "b"); const n = calls.map((c) => c[0]); t("без кнопки «Меню», закріплене лише останнє", !calls.some((c) => c[1].reply_markup) && n.includes("unpinAllChatMessages") && n.includes("unpinChatMessage"), n); }
{ const P = (s, t, a, b, c = "Lending") => `{"id":"${s}","name":"x","symbol":"${s}","category":"${c}","change_1h":0,"change_1d":${a},"change_7d":${b},"tvl":${t}}`, L = [...Array.from({ length: 40 }, (_, i) => P("T" + i, 2e7, 1, 2)), P("HOT", 5e7, 12, 30), P("EXCH", 9e9, 50, 50, "CEX")]; globalThis.fetch = async () => new Response("[" + L.join(",") + "]"); const env = { KV: kv() }; T.setSent({}); await T.tvlStep(env, now); const o = env.KV.json("ll:tvl"); t("🏦 DefiLlama: приплив понад ринок, без бірж", o.t.HOT?.[1] === 11 && !o.t.EXCH && o.t.T1[1] === 0, o?.t?.HOT); }
{ const ex = [{ name: "Binance", code: "A" }, { name: "Bybit", code: "6" }], mk = []; for (let i = 0; i < 60; i++) for (const e of ["A", "6"]) mk.push({ symbol: `C${i}USDT_PERP.${e}`, exchange: e, base_asset: "C" + i, quote_asset: "USDT", is_perpetual: true }); globalThis.fetch = async (u) => res(String(u).includes("exchanges") ? ex : String(u).includes("future-markets") ? mk : [{ symbol: "C1USDT_PERP.A", history: Array.from({ length: 8 }, (_, i) => ({ t: i, c: 100 + i * 5 })) }]); T.setSent({}); const o = await T.bigOI({ KV: kv(), COINALYZE_KEY: "k" }, ["C1"], now); t("Coinalyze: позиції Binance", Math.round(o.C1?.Binance?.[0]) === 29, o); }

// ---- v3.8 ----
{ const R = { move: -0.03, v6: 0.5 }, Mb = { up: 0.2, btc: -3 }; t("🔻 3 ознаки слабкості", T.shortCalc({ r: R, ch: -4, oi6: 14, W: "ШОРТ", bs: null, fund: 0, M: null })?.length === 3); t("🔻 дві ознаки — мало", T.shortCalc({ r: R, ch: -4, oi6: 0, W: "ШОРТ", bs: null, fund: 0, M: null }) === null); t("🔻 без китів і нових позицій — ні", T.shortCalc({ r: R, ch: -4, oi6: 0, W: null, bs: null, fund: 0.001, M: Mb }) === null); t("🔻 уже впала на 20% — пізно", T.shortCalc({ r: { move: -0.05, v6: 0.4 }, ch: -20, oi6: 20, W: "ШОРТ", bs: null, fund: 0.001, M: Mb }) === null); }
{ const sh = () => ({ type: "cn_s", src: "mx", ref: "SS", sym: "SS", url: "https://x", ts: now - H, p0: 1, last: 1, lt: now, max: 1, min: 1, path: {}, sent: true, v33: 1, gr: "s", dir: -1, E: T.expOf(S1, "cn_s") }), mv = (g, x) => { g.last = x; g.max = Math.max(g.max, x); g.min = Math.min(g.min, x); return g; };
  let g = mv(sh(), 1.11), m = await run([g]); t("🔻 ціна +11% → стоп, мінус", /ВИХОДЬ/.test(m[0]) && g.res < -11 && g.res > -12, [m, g.res]); g = mv(sh(), 0.84); m = await run([g]); t("🔻 ціна −16% → 🎯 закрити половину", /ФІКСУЙ/.test(m[0]) && /Закрий половину/.test(m[0]), m); mv(g, 0.99); m = await run([g]); t("🔻 відскок → 🔴 з плюсом", /ВИХОДЬ/.test(m[0]) && g.res > 5, [m, g.res]); }
{ const g = { ...G("hot"), src: "mx", ref: "HH", sym: "HH", tok: undefined, gr: "x", E: T.expOf(S1, "hot") }; let m = await run([at(g, 1.25)]); t("🔥 +25% — тримаємо, не продаємо", !m.length, m); m = await run([at(g, 1.55)]); t("🔥 ×1.55 → продати третину", /Продай третину/.test(m[0]) && Math.abs(g.sold[0][0] - 0.34) < 0.01, m); m = await run([at(g, 3.1)]); t("🔥 ×3 → ще частина, решту ведемо", /ФІКСУЙ/.test(m[0]) && !g.exitSent, m); }
{ const c = []; globalThis.fetch = async (u, o) => { u = String(u); c.push(u.split("/").pop()); if (u.includes("quickchart")) return mode9 ? new Response(new Blob([new Uint8Array(9)]), { headers: { "content-type": "image/png" } }) : res({}, 500); return res({ ok: true, result: { message_id: 5 } }); }; var mode9 = true; const env = { TG_TOKEN: "t", TG_CHAT: "1", KV: kv() }; await T.sendLoud(env, "🟢 a", { sym: "A", sub: "x", px: [1, 2, 3] }); t("🎨 сигнал іде кольоровою карткою", c.includes("sendPhoto") && !c.includes("sendMessage"), c); c.length = 0; mode9 = false; await T.sendLoud(env, "🟢 a", { sym: "A", px: [1, 2] }); t("🎨 картка не вийшла — приходить текст", c.includes("sendMessage"), c); }
{ const loud = [], sg = []; T.setSent({}); globalThis.fetch = async (u) => String(u).includes("kline") ? res({ data: { close: Array(50).fill(1), amount: Array(50).fill(1e5) } }) : res({}); const X = (o) => ({ kind: "c", sym: "MAGMA", sc: 6, px: 0.42, ch24: 4, why: ["щойно потрапила в тренд пошуку CoinGecko (#3)"], wm: ["обсяг торгів за добу ×2.3 за 6 год"], ...o }), env = { KV: kv() }, go = (L) => T.hotStep(env, L, now, (k, x, z) => (sg.push(z), true), async (x) => void loud.push(x), null); await go([X(), X({ sym: "WEAK", sc: 4 }), X({ sym: "LATE", ch24: 35 })]); t("🔥 інтерес + гроші йде в чат, слабкі й запізнілі — ні", loud.length === 1 && /MAGMA/.test(loud[0]) && sg[0].gr === "x" && sg[0].sent, loud); await go([X()]); t("🔥 без повтору 3 доби", loud.length === 1); globalThis.cnS.push(loud[0]); }
t("🚦 стан ринку", T.marketNow(Array.from({ length: 40 }, (_, i) => ({ sym: i ? "A" + i : "BTC", ch: -3 })), { A: 0.0001 }, null).c === "🔴");

// ---- v3.9 ----
{ const calls = [], env = { TG_TOKEN: "t", TG_CHAT: "1", KV: kv() }; globalThis.fetch = async (u, o) => { calls.push([String(u).split("/").pop(), JSON.parse(o.body)]); return res({ ok: true, result: { message_id: 9 } }); }; const go = async (m) => { calls.length = 0; await T.handleUpdate(env, { message: { chat: { id: 1, type: "private" }, message_id: 77, ...m } }); return calls.map((c) => c[0]); };
  r = await go({ pinned_message: { message_id: 5 } }); t("закріплення: без меню, службовий рядок видалено", eq(r, ["deleteMessage"]) && calls[0][1].message_id === 77, r); r = await go({ text: "привіт" }); t("звичайний текст — мовчимо", !r.length, r); r = await go({ photo: [{}] }); t("фото — мовчимо", !r.length, r); r = await go({ text: "/start" }); t("/start → меню з 4 кнопок", eq(r, ["sendMessage"]) && calls[0][1].reply_markup.inline_keyboard.flat().length === 4, r); r = await go({ text: "Меню" }); t("«Меню» → меню", eq(r, ["sendMessage"]), r); r = await go({ text: "/watch" }); t("/watch працює як раніше", r.length === 1, r);
  calls.length = 0; await T.sendLoud(env, "🔥 x", { sym: "X", nopin: true }); t("кити проти → без закріплення", !calls.some((c) => /pin/i.test(c[0])), calls.map((c) => c[0])); }
{ const D = Array.from({ length: 60 }, () => [1, 1.02]); t("ціль: спокійна монета — не менше +12%", T.realTp(D) === 1.12); t("ціль: дуже рухлива — не більше ×1.5", T.realTp(D.map(() => [1, 3])) === 1.5); t("ціль: без історії +20%", T.realTp(null) === 1.2); t("ціль: за рухом монети", T.realTp(D.map(() => [1, 1.3])) === 1.3); }
{ const q = (d, mx, o = {}) => ({ sym: "LL", src: "cg", ts: now - d * 864e5, p0: 1, max: mx, min: 0.7, ...o }); r = T.pastOf([q(20, 1.31), q(19.8, 5), q(10, 1.1), q(1, 9), q(9, 2, { ctl: "x" }), q(8, 2, { src: "gt" }), q(7, 2, { p0: 50 })], "LL", 1, 1, now); t("минулі сигнали: без повторів, свіжих, контрольних і чужих монет", r.n === 2 && r.hit === 1 && Math.round(r.best) === 31, r); }
{ const env = { KV: kv({ "mk:hist": [{ d: { fluid: [1, 1e8, 0, "FL", "x", 1.4] } }] }) }; let px = 1.4, cnt = 12000, top = "49.9"; const urls = [];
  globalThis.fetch = async (u) => { u = String(u); urls.push(u); if (u.includes("/coins/")) return res({ asset_platform_id: "ethereum", platforms: { ethereum: "0xabc" }, market_data: { current_price: { usd: px }, market_cap: { usd: 1.17e8 } } }); if (u.includes("/info")) return res({ data: { attributes: { holders: { count: cnt, distribution_percentage: { top_10: top } } } } }); if (u.includes("coinmetrics")) return res({ data: Array.from({ length: 8 }, (_, i) => ({ time: new Date(now - (8 - i) * 864e5).toISOString(), AdrBalCnt: String(1e6 + i * 1000) })) }); return res({ coins: [] }); };
  T.setSent({}); let H = await T.holdLoad(env); const X = { sym: "FL", vn: "mxf", p: 1.4, ch: 24, D: null, h1: 1.35, bp: 0.56, agg: { L: 3.6e6, S: 6.6e6, nL: 3, nS: 6 } }; r = await T.coinFacts(env, X, H, [], now); t("картка: гаманці, капа, кити, покупці, рух", /Гаманців: 12 000/.test(r) && /топ-10 гаманців 50%/.test(r) && /Капа \$117/.test(r) && /3 лонг \$3\.6M · 6 шорт/.test(r) && /56%/.test(r) && /1 год \+4%/.test(r) && !/за добу/.test(r), r);
  cnt = 12180; top = "1816.3"; r = await T.coinFacts(env, X, H, [], now + 864e5); t("приріст гаманців за добу, хибні 1816% відкинуто", /12 180 · \+180 за добу/.test(r) && !/1816/.test(r), r);
  px = 9; H = { c: {}, h: {}, f: {}, bad: {}, q: {} }; r = await T.coinFacts(env, X, H, [], now); t("чужа монета з такою назвою — без гаманців", !/Гаманців|Капа/.test(r) && H.c.FL.no === 1, r);
  px = 5e4; H = { c: { BTC: { t: now, id: "bitcoin", n: null, a: null, cap: 1e12 } }, h: {}, f: {}, bad: {}, q: {} }; r = await T.coinFacts(env, { ...X, sym: "BTC", p: 5e4 }, H, [], now); t("власна мережа: приріст одразу", /Гаманців: 1\.01 млн · \+1 000 за добу · \+7 000 за тиждень/.test(r), r);
  globalThis.fetch = async () => { throw new Error("x"); }; r = await T.coinFacts(env, X, { c: {}, h: {}, f: {}, bad: {}, q: {} }, [], now); t("усі джерела лежать — картка однаково є", /24 год/.test(r), r);
  const L9 = Array.from({ length: 30 }, (_, i) => [["AAVE", "UNI", "LINK", "CRV", "PEPE", "SHIB", "JUP", "AERO", "ARB", "CAKE", "LDO", "ENA", "FLUID", "LIT", "ONDO", "WIF", "BONK", "SAND", "MANA", "AXS"][i] || "Q" + i, 1]); H = { c: {}, h: {}, f: {}, bad: {}, q: {} }; T.setSent({}); await T.holdStep(env, H, L9, now); const a = Object.keys(H.f); H.bad = {}; await T.holdStep(env, H, L9, now + 6e5); t("збій не блокує чергу", a.length >= 2 && Object.keys(H.f).length > a.length, H.f); }
{ let p = 1.36; globalThis.fetch = async (u) => { u = String(u); if (u.includes("coingecko.com")) return res({}, 429); return u.includes("ethplorer") ? res({ holdersCount: 12037, price: { rate: p, marketCapUsd: 1.17e8 } }) : u.includes("jup.ag") ? res([{ id: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", holderCount: 1010, usdPrice: 0.19, mcap: 6.5e8, audit: { topHoldersPercentage: 41.2 }, stats24h: { holderChange: 1 } }]) : res({}, 429); }; const env = { KV: kv() }, X = { sym: "FLUID", vn: "mxf", p: 1.36, ch: 24, D: null }; T.setSent({}); r = await T.coinFacts(env, X, { c: {}, h: {}, f: {}, bad: {}, q: {} }, [], now); t("CoinGecko відмовляє — гаманці й капа однаково є", /12 037/.test(r) && /\$117/.test(r), r); p = 9; r = await T.coinFacts(env, X, { c: {}, h: {}, f: {}, bad: {}, q: {} }, [], now); t("ціна не збігається — гаманці не показуємо", !/Гаманців/.test(r), r); r = await T.coinFacts(env, { ...X, sym: "JUP", p: 0.19 }, { c: {}, h: {}, f: {}, bad: {}, q: {} }, [], now); t("Solana: приріст за добу одразу", /1 010 · \+10 за добу/.test(r) && /топ-10 гаманців 41%/.test(r), r); }
{ const hd = []; globalThis.fetch = async (u, o) => { u = String(u); if (u.includes("/onchain/")) { hd.push(o.headers["x-cg-demo-api-key"]); return res({ data: { attributes: { holders: { count: 12037, distribution_percentage: { top_10: "49.9" } } } } }); } return res({}, 429); }; const env = { CG_KEY: "k", KV: kv() }, X = { sym: "FLUID", vn: "mxf", p: 1.36, ch: 24, D: null }; T.setSent({}); let H = await T.holdLoad(env); r = await T.coinFacts(env, X, H, [], now); t("ключ CoinGecko: гаманці, коли решта відмовляє", /12 037/.test(r) && hd[0] === "k" && H.k.c === 1, r); H = { c: {}, h: {}, f: {}, bad: {}, q: {}, k: { d: new Date().toISOString().slice(0, 10), n: 280 } }; hd.length = 0; await T.coinFacts(env, X, H, [], now); t("денний ліміт ключа не перевищуємо", !hd.length, hd); }
{ const long = "🔥 <b>x</b>\n" + "а".repeat(900) + "\n<i>" + "б".repeat(300) + "</i>"; r = T.fitCaption(long); t("довгий підпис обрізається цілими рядками", !/<i>/.test(r) && r.length > 900, r.length); }
{ const loud = [], sg = [], env = { KV: kv({ "hl:snap": { ts: now, agg: { LIT: { L: 3.5e6, S: 6.7e6, nL: 3, nS: 6 } } } }) }; T.setSent({}); globalThis.fetch = async (u) => { u = String(u); return u.includes("Day1") ? res({ data: { close: Array(60).fill(1), high: Array(60).fill(1.16) } }) : u.includes("kline") ? res({ data: { close: Array(50).fill(1), amount: Array(50).fill(1e5) } }) : res({}); };
  await T.hotStep(env, [{ kind: "c", sym: "LIT", sc: 5, px: 2.44, ch24: 5, why: ["щойно потрапила в тренд пошуку CoinGecko (#3)"], wm: ["обсяг торгів за добу ×2.3 за 6 год"] }], now, (k, x, z) => (sg.push(z), true), async (x, c) => void loud.push([x, c]), null, []); t("🔥 кити в шорті: попередження, без закріплення, ціль +16%", /кити проти/.test(loud[0][0]) && loud[0][1].nopin && sg[0].E.tp === 1.16 && /\$2\.83 \(\+16%\)/.test(loud[0][0]), loud); globalThis.cnS.push(loud[0][0]); }

// ---- v3.10 ----
{ const q = (o) => ({ src: "mx", sent: true, v33: 1, gr: "r", type: "cn_r", url: "https://x", ts: now - 3 * H, p0: 1, last: 1, ...o }), L = [q({ sym: "TRIA", exitSent: true, res: 25.3, resT: now - H }), q({ sym: "BAD", exitSent: true, res: -11, resT: now - H }), q({ sym: "UP", last: 1.05 }), q({ sym: "DN", last: 0.94 }), q({ sym: "SH", type: "cn_s", gr: "s", dir: -1, last: 0.9 }), q({ sym: "ENJ", src: "cg", type: "wl", exitSent: true, res: -13.9, resT: now - H }), q({ sym: "Kat", src: "gt", type: "rocket", exitSent: true, res: -44, resT: now - H }), { ctl: "r", src: "mx", type: "ctl", sym: "C", p0: 1, last: 1.01, ts: now }];
  const S = T.sumStats(L); t("нові сигнали окремо від старих і мемкоїнів", S.new.n === 2 && S.new.win === 1 && S.old.n === 2 && S.new.open === 3 && S.new.up === 2 && Math.round(S.rnd) === 1, S); r = T.dayText(L, now); t("підсумок дня", /Завершено: <b>2<\/b> · ✅ 1 · ❌ 1/.test(r) && /TRIA<\/a> <b>\+25%/.test(r) && /BAD<\/a> <b>-11%/.test(r) && /У роботі 3/.test(r) && /випадкові монети: <b>\+1\.0%/.test(r) && /мемкоїни: 2/.test(r), r); globalThis.cnS.push(r); t("порожній день — мовчимо", T.dayText([], now) === null); }
{ const at = (h, f) => { globalThis.Date = class extends RD9 { constructor(...a) { super(...(a.length ? a : [RD9.UTC(2027, 0, 1, h)])); } static now() { return RD9.UTC(2027, 0, 1, h); } }; const v = f(); globalThis.Date = RD9; return v; }; var RD9 = Date; const e = { CG_KEY: "k" }, K = (n, c) => ({ bad: {}, k: { d: "2027-01-01", n, c } }); t("ключ: фон іде рівномірно, картки мають запас", at(6, () => T.cgLeft(e, K(62, 0))) === false && at(6, () => T.cgLeft(e, K(60, 0), true)) && at(12, () => T.cgLeft(e, K(60, 0))) && at(23, () => T.cgLeft(e, K(220, 0))) === false && at(23, () => T.cgLeft(e, K(220, 59), true)) && at(23, () => T.cgLeft(e, K(220, 60), true)) === false); }
{ const RD = Date, sent = [], sig = { src: "mx", type: "cn_r", gr: "r", sent: true, v33: 1, sym: "ZZ", ref: "ZZ", vn: "mx", url: "https://x", ts: 0, p0: 1, last: 1, max: 1, min: 1, path: {}, E: { sl: 0.9, tp: 1.2, tr: 0.85, h: 72 } }; const go = async (iso, KV) => { const N = RD.parse(iso); globalThis.Date = class extends RD { constructor(...a) { super(...(a.length ? a : [N])); } static now() { return N; } }; globalThis.fetch = async (u, o) => { u = String(u); if (u.includes("api.telegram.org")) { const b = typeof o.body === "string" ? JSON.parse(o.body) : {}; if (/Підсумок дня/.test(b.text || "")) sent.push(b); return res({ ok: true, result: { message_id: 1 } }); } return res({}); }; await T.cron({ TG_TOKEN: "t", TG_CHAT: "1", KV }); globalThis.Date = RD; };
  const KV = kv({ "sig:list": [{ ...sig, ts: RD.parse("2027-01-01T20:00:00Z") }] }); await go("2027-01-02T00:55:10Z", KV); const a = sent.length; await go("2027-01-02T01:05:10Z", KV); await go("2027-01-02T01:15:10Z", KV); t("о 20:00 рівно один підсумок, без звуку", a === 0 && sent.length === 1 && sent[0].disable_notification === true, sent.length); }

// ---- повний запуск на збережених даних (якщо є) ----
const RealDate = Date;
for (const mode of ["усі API відмовляють", "порожні відповіді"]) {
  const snap = process.env.KV_SNAP ? JSON.parse(fs.readFileSync(process.env.KV_SNAP, "utf8")) : {}; const env = { TG_TOKEN: "t", TG_CHAT: "1", HELIUS_KEY: "h", BIRDEYE_KEY: "b", FINNHUB_KEY: "f", KV: kv(snap) };
  const n30 = Math.ceil(now / 18e5) * 18e5 + 6e4; globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [n30])); } static now() { return n30; } };
  const old = env.KV.json("sig:list")?.length || 0; let tgN = 0; const msgs = [];
  globalThis.fetch = async (u, o) => { if (String(u).includes("api.telegram.org")) { tgN++; try { msgs.push(JSON.parse(o.body).text || ""); } catch {} return res({ ok: true, result: { message_id: 1 } }); } return mode[0] === "у" ? res({}, 429) : res({}); };
  cronErr.length = 0; await T.cron(env); globalThis.Date = RealDate;
  t(`${mode}: нічого про ріст без сигналу`, !msgs.some((x) => /Відпрацювали|від першого сигналу/.test(x)), msgs);
  const SV = await T.statsView(env, null), AD = await T.appData(env, { owner: false, u: { first_name: "x" } }); t(`${mode}: екрани статистики відкриваються`, /Нові сигнали/.test(SV.text) && AD.grades.length === 5, SV);
  t(`повний запуск, ${mode}: без збоїв, сигнали на місці (${old})`, !cronErr.length && (env.KV.json("sig:list")?.length || 0) >= Math.min(old, 1) && (!old || env.KV.json("sig:list").length >= old * 0.95), cronErr);
}
console.log(`\nПройдено ${ok}, провалено ${bad}\n\nПриклад сповіщення:\n${sample}\n\n${C1({ v1: 5e4 })}\n\n${s1}\n\n${s2}\n\n${T.gradeText([G("early", { res: 40, exitSent: true }), { ...G("cn_g"), src: "mx" }])}\n\n${cnS.join("\n\n")}`.replace(/<[^>]+>/g, "")); process.exit(bad ? 1 : 0);
