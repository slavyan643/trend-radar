// TREND RADAR — Telegram Mini App (v2.9). Одна сторінка: дані бере з /api/data, авторизація — підпис Telegram (initData).
export const APP_HTML = String.raw`<!DOCTYPE html>
<html lang="uk"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">
<title>Радар</title>
<script src="https://telegram.org/js/telegram-web-app.js"></script>
<style>
:root{--bg:var(--tg-theme-bg-color,#0f1115);--bg2:var(--tg-theme-secondary-bg-color,#171a21);--tx:var(--tg-theme-text-color,#eef1f6);--mut:var(--tg-theme-hint-color,#8a93a6);
--acc:var(--tg-theme-button-color,#5b8cff);--acc-t:var(--tg-theme-button-text-color,#fff);--line:color-mix(in srgb,var(--tx) 9%,transparent);
--g:#22c55e;--r:#ef4444;--y:#f5b301;--card:color-mix(in srgb,var(--bg2) 92%,var(--tx) 4%)}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;background:var(--bg);color:var(--tx);font:15px/1.4 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,sans-serif}
a{color:inherit;text-decoration:none}
.top{position:sticky;top:0;z-index:5;padding:14px 16px 10px;background:linear-gradient(var(--bg) 70%,transparent)}
.brand{display:flex;align-items:center;gap:10px}
.logo{width:34px;height:34px;border-radius:11px;background:conic-gradient(from 200deg,#5b8cff,#a855f7,#22c55e,#5b8cff);display:grid;place-items:center;font-size:18px;box-shadow:0 4px 18px #5b8cff40}
.brand h1{font-size:19px;margin:0;font-weight:750;letter-spacing:-.3px}
.brand small{display:block;color:var(--mut);font-size:12px;font-weight:500}
.refresh{margin-left:auto;border:0;background:var(--card);color:var(--tx);width:36px;height:36px;border-radius:12px;font-size:17px}
.seg{display:flex;gap:6px;margin-top:12px;overflow-x:auto;scrollbar-width:none}
.seg::-webkit-scrollbar{display:none}
.seg button{flex:none;border:0;padding:8px 13px;border-radius:999px;background:var(--card);color:var(--mut);font-weight:600;font-size:13.5px}
.seg button.on{background:var(--acc);color:var(--acc-t)}
main{padding:4px 12px 96px}
.card{background:var(--card);border-radius:18px;padding:14px;margin:10px 0;border:1px solid var(--line)}
.row{display:flex;align-items:center;gap:12px}
.ring{--p:50;--c:var(--acc);width:46px;height:46px;border-radius:50%;flex:none;display:grid;place-items:center;
background:radial-gradient(closest-side,var(--card) 76%,transparent 78% 100%),conic-gradient(var(--c) calc(var(--p)*1%),color-mix(in srgb,var(--tx) 10%,transparent) 0);font-weight:800;font-size:14px}
.name{font-weight:700;font-size:16px;display:flex;align-items:center;gap:6px}
.sub{color:var(--mut);font-size:12.5px;margin-top:2px}
.chip{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;font-size:12px;font-weight:600;background:color-mix(in srgb,var(--tx) 7%,transparent);margin:6px 6px 0 0}
.up{color:var(--g)}.dn{color:var(--r)}
.pill{margin-left:auto;font-weight:700;font-size:14px;text-align:right}
.h2{font-size:13px;text-transform:uppercase;letter-spacing:.6px;color:var(--mut);margin:18px 6px 4px;font-weight:700}
.empty{color:var(--mut);text-align:center;padding:34px 10px}
.bar{height:8px;border-radius:99px;background:color-mix(in srgb,var(--r) 70%,transparent);overflow:hidden;margin-top:8px}
.bar>i{display:block;height:100%;background:var(--g)}
.kv{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}
.kv div{background:color-mix(in srgb,var(--tx) 5%,transparent);border-radius:12px;padding:8px;text-align:center}
.kv b{display:block;font-size:16px}.kv span{font-size:11px;color:var(--mut)}
table{width:100%;border-collapse:collapse;font-size:13px}
td,th{padding:7px 4px;text-align:right;border-bottom:1px solid var(--line)}td:first-child,th:first-child{text-align:left}
th{color:var(--mut);font-weight:600;font-size:11.5px}
.nav{position:fixed;bottom:0;left:0;right:0;display:flex;justify-content:space-around;padding:8px 6px calc(8px + env(safe-area-inset-bottom));
background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(14px);border-top:1px solid var(--line);z-index:9}
.nav button{border:0;background:none;color:var(--mut);display:flex;flex-direction:column;align-items:center;gap:2px;font-size:10.5px;font-weight:600;min-width:52px}
.nav button i{font-style:normal;font-size:21px;transition:transform .2s}
.nav button.on{color:var(--acc)}.nav button.on i{transform:translateY(-2px) scale(1.12)}
.sheet{position:fixed;inset:0;background:#0008;display:none;align-items:flex-end;z-index:20}
.sheet.on{display:flex}
.sheet .in{background:var(--bg);width:100%;max-height:86vh;overflow:auto;border-radius:22px 22px 0 0;padding:18px 16px 30px;animation:up .25s ease}
@keyframes up{from{transform:translateY(40px);opacity:.3}to{transform:none;opacity:1}}
.grab{width:42px;height:5px;border-radius:9px;background:var(--line);margin:-6px auto 12px}
.btn{display:block;text-align:center;background:var(--acc);color:var(--acc-t);border-radius:14px;padding:12px;font-weight:700;margin-top:12px}
.tog{display:flex;align-items:center;justify-content:space-between;padding:12px 2px;border-bottom:1px solid var(--line)}
.sw{width:46px;height:28px;border-radius:99px;background:color-mix(in srgb,var(--tx) 18%,transparent);position:relative;transition:.2s;flex:none}
.sw::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:.2s}
.sw.on{background:var(--g)}.sw.on::after{left:21px}
.skel{height:76px;border-radius:18px;margin:10px 0;background:linear-gradient(90deg,var(--card),color-mix(in srgb,var(--card) 60%,var(--tx) 8%),var(--card));background-size:200% 100%;animation:sk 1.2s infinite}
@keyframes sk{to{background-position:-200% 0}}
.sig{display:block;border-left:4px solid var(--c)}.big{font-size:19px;font-weight:800}.px{font-weight:600;color:var(--mut);font-size:15px}.why{font-size:14px;margin-top:3px;color:color-mix(in srgb,var(--tx) 80%,transparent)}
.mk{border-left:4px solid var(--c);margin-top:14px}.sec{font-size:17px;font-weight:800;margin:20px 4px 4px}.none{color:var(--mut);padding:8px 4px 4px;font-size:14px}.foot{color:var(--mut);font-size:12.5px;text-align:center;margin:20px 10px}
details{margin-top:14px}summary{font-size:15px;font-weight:700;padding:13px 14px;background:var(--card);border-radius:14px;cursor:pointer}
svg.spark{width:100%;height:110px;margin-top:8px}
</style></head><body>
<div class="top"><div class="brand"><div class="logo">📡</div><div><h1>Радар хайпу</h1><small id="upd">завантажую…</small></div><button class="refresh" id="rf">↻</button></div>
<div class="seg" id="seg"></div></div>
<main id="main"><div class="skel"></div><div class="skel"></div><div class="skel"></div></main>
<nav class="nav" id="nav"></nav>
<div class="sheet" id="sheet"><div class="in" id="sin"></div></div>
<script>
const tg=window.Telegram?.WebApp; tg?.ready(); tg?.expand(); try{tg?.setHeaderColor?.("bg_color")}catch(e){}
const $=s=>document.querySelector(s), H=(s)=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const haptic=t=>{try{tg?.HapticFeedback?.selectionChanged()}catch(e){}};
const fp=n=>!(n>0)?"—":n>=1?"$"+(+n).toLocaleString("en-US",{maximumFractionDigits:2}):"$"+(+n).toPrecision(3);
const pct=n=>n==null||!isFinite(n)?"—":(n>0?"+":"")+(Math.abs(n)>=10?Math.round(n):(+n).toFixed(1))+"%";
const usd=n=>n>=1e9?"$"+(n/1e9).toFixed(1)+"B":n>=1e6?"$"+(n/1e6).toFixed(1)+"M":n>=1e3?"$"+Math.round(n/1e3)+"K":"$"+Math.round(n||0);
const ago=t=>{const m=(Date.now()-t)/6e4;return m<60?Math.max(1,Math.round(m))+" хв тому":m<2880?Math.round(m/60)+" год тому":Math.round(m/1440)+" дн тому"};
const cls=n=>n>0?"up":n<0?"dn":"";
const ringC=s=>s>=70?"#22c55e":s>=45?"#f5b301":"#8a93a6";
let D=null, TAB="now", SUB="e";
const TABS=[["now","🎯","Зараз"],["mine","💼","Мої сигнали"],["res","📊","Результати"],["more","•••","Ще"]];
const MORE=[["alpha","🏆","Рейтинг"],["defi","🏦","Гроші в DeFi"],["whales","🐳","Кити"],["wl","📡","Список спостереження"],["smart","🐋","Гаманці Solana"],["stats","🔬","Аналіз усіх записів"]];
let T0=0, BUSY=false, BAD=false;
const since=t=>{const m=Math.floor((Date.now()-t)/6e4);return m<1?"щойно":ago(t)};
function stamp(){ if(BUSY)return; $("#upd").textContent=D?(BAD?"⚠️ немає зв'язку · дані "+since(T0):"оновлено "+since(T0)+" · "+D.version):"" }
async function load(){
  if(BUSY)return; BUSY=true; $("#upd").textContent="оновлюю…"; const c=new AbortController(), to=setTimeout(()=>c.abort(),20000);
  try{const r=await fetch("/api/data",{method:"POST",cache:"no-store",signal:c.signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg?.initData||""})});
    if(r.status===403&&!D){$("#main").innerHTML='<div class="empty">🔒 Немає доступу.<br>Напиши боту /start — власник отримає запит.</div>';return}
    if(!r.ok)throw new Error("код "+r.status);
    const y=scrollY, op=[...document.querySelectorAll("#main details")].map(d=>d.open); D=await r.json(); T0=Date.now(); BAD=false;
    if(D.me?.owner&&!MORE.find(t=>t[0]==="set"))MORE.push(["set","⚙️","Налаштування"]);
    nav(); render(); document.querySelectorAll("#main details").forEach((d,i)=>{if(op[i])d.open=true}); scrollTo(0,y);
  }catch(e){BAD=true; if(!D)$("#main").innerHTML='<div class="empty">Не вдалося завантажити 😕<br><small>'+H(e)+'</small><br>Натисни ↻ вгорі</div>'}
  finally{clearTimeout(to);BUSY=false;stamp()}
}
// повернулись у мініапп — беремо свіжі дані (не частіше ніж раз на 20 с)
const back=()=>{if(document.visibilityState!=="hidden"&&(BAD||Date.now()-T0>2e4))load()};
document.addEventListener("visibilitychange",back); addEventListener("pageshow",back); addEventListener("focus",back); try{tg?.onEvent?.("activated",back)}catch(e){}
setInterval(stamp,15000);
function nav(){$("#nav").innerHTML=TABS.map(([k,i,t])=>'<button class="'+(k===TAB||(k==="more"&&MORE.some(m=>m[0]===TAB))?"on":"")+'" data-t="'+k+'"><i>'+i+'</i>'+t+'</button>').join("");
  document.querySelectorAll(".nav button").forEach(b=>b.onclick=()=>{TAB=b.dataset.t;haptic();nav();render();scrollTo(0,0)})}
function seg(items,cur,on){$("#seg").innerHTML=items.map(([k,t])=>'<button class="'+(k===cur?"on":"")+'" data-k="'+k+'">'+t+'</button>').join("");
  document.querySelectorAll("#seg button").forEach(b=>b.onclick=()=>{haptic();on(b.dataset.k)})}
const ring=(s)=>'<div class="ring" style="--p:'+s+';--c:'+ringC(s)+'">'+s+'</div>';
function coinCard(o,i){return '<div class="card" data-i="'+i+'"><div class="row">'+ring(o.sc)+'<div style="min-width:0"><div class="name">'+H(o.sym)+(o.kind==="s"?' <span class="chip">акція</span>':o.kind==="m"?' <span class="chip">мем</span>':'')+'</div><div class="sub">'+H((o.why||[]).slice(0,2).join(" · "))+'</div></div><div class="pill '+cls(o.ch)+'">'+pct(o.ch)+'<div class="sub">'+fp(o.px)+'</div></div></div></div>'}
function render(){
  const m=$("#main"); if(!D)return;
  const row=(x,c,r,sub)=>'<a class="card sig" style="--c:'+c+'" href="'+H(x.url)+'"><div class="row"><div style="min-width:0;flex:1"><div class="big">'+H(x.sym)+' <span class="px">'+fp(x.p)+'</span></div><div class="why">'+sub+'</div></div><div class="pill">'+r+'</div></div></a>';
  const GC={g:"#22c55e",r:"#5b8cff",x:"#f97316",s:"#a855f7"}, GN={g:"🟢 Набирають",r:"🚀 Рух",x:"🔥 Шанс на ікс",s:"🔻 Шорт"};
  const sec=(t,h,e)=>'<div class="sec">'+t+'</div>'+(h||'<div class="none">'+e+'</div>');
  if(TAB==="now"){
    $("#seg").innerHTML="";
    const C=D.coins; if(!C){m.innerHTML='<div class="empty">Рахую, буде за 10 хв</div>';return}
    const by=k=>C.list.filter(x=>x.st===k), ch=x=>'<span class="'+cls(x.ch)+'">'+pct(x.ch)+'</span><div class="sub">за добу</div>', W=x=>H(x.why||"")+(x.small?" · ⚠️ мала ліквідність":""), K=C.mkt, hx=(D.mine||[]).filter(x=>x.gr==="x"&&!x.done).slice(0,6);
    const y=by("y"), w=[...by("w"),...by("x")];
    m.innerHTML=(K?'<div class="card mk" style="--c:'+({"🟢":"#22c55e","🔴":"#ef4444"}[K.c]||"#f5b301")+'"><div class="big">🚦 Ринок '+H(K.t)+'</div><div class="why">Ростуть '+Math.round(K.up*100)+'% монет · BTC '+pct(K.btc)+(K.wl!=null?' · кити '+Math.round(K.wl*100)+'% у лонгу':'')+'</div></div>':"")+
      (hx.length?sec("🔥 Шанс на ікс",hx.map(x=>row(x,"#f97316",'<span class="'+cls(x.x)+'">'+pct(x.x)+'</span><div class="sub">від сигналу</div>',H(x.why||"")+'<br>'+ago(x.ts))).join("")):"")+
      sec("🟢 Стоїть, але набирають",by("g").map(x=>row(x,"#22c55e",ch(x),W(x))).join(""),"Зараз таких немає")+
      sec("🚀 Почався рух",by("r").map(x=>row(x,"#5b8cff",ch(x),W(x))).join(""),"Зараз таких немає")+
      (by("s").length?sec("🔻 Слабнуть, можливий шорт",by("s").map(x=>row(x,"#a855f7",ch(x),W(x))).join("")):"")+
      (y.length?'<details><summary>🟡 Ще рано, 1 ознака · '+y.length+'</summary>'+y.map(x=>row(x,"#f5b301",ch(x),W(x))).join("")+'</details>':"")+
      (w.length?'<details><summary>⚠️ Вже виросли, дивись сам · '+w.length+'</summary>'+w.map(x=>row(x,"#8a93a6",ch(x),W(x)+(x.st==="x"?" · рух слабшає":""))).join("")+'</details>':"")+
      ((D.fresh||[]).length?'<details><summary>🆕 Нові лістинги · '+D.fresh.length+'</summary>'+D.fresh.map(x=>row(x,"#a855f7",'<span class="'+cls(x.x)+'">'+pct(x.x)+'</span>',ago(x.ts)+' · поки не купувати')).join("")+'</details>':"")+
      '<div class="foot">Стежу за '+C.n+' монетами · '+ago(C.ts)+'<br>'+H((C.ex||[]).join(", "))+'</div>';
  } else if(TAB==="mine"){
    $("#seg").innerHTML="";
    const M=D.mine||[], o=M.filter(x=>!x.done), d=M.filter(x=>x.done).slice(0,20);
    m.innerHTML=sec("Відкриті · "+o.length,o.map(x=>row(x,GC[x.gr]||"#22c55e",'<span class="'+cls(x.x)+'" style="font-size:20px">'+pct(x.x)+'</span>',GN[x.gr]+" · "+(x.half?"🎯 частину закрито, тримай решту":"тримай")+'<br>'+(x.dir<0?"Шорт ":"Вхід ")+fp(x.p0)+(x.half?"":" · ціль "+fp(x.tp))+' · стоп '+fp(x.sl)+'<br>'+ago(x.ts))).join(""),"Відкритих сигналів немає")+
      (d.length?sec("Закриті",d.map(x=>row(x,"#8a93a6",x.res==null?"—":'<span class="'+cls(x.res)+'">'+pct(x.res)+'</span>',GN[x.gr]+" · "+fp(x.p0)+" · "+ago(x.ts))).join("")):"");
  } else if(TAB==="res"){
    $("#seg").innerHTML="";
    const S=D.sum.new, O=D.sum.old, n=S.n, win=S.win;
    m.innerHTML='<div class="kv" style="margin-top:14px"><div><b>'+n+'</b><span>завершено</span></div><div><b class="up">'+win+'</b><span>у плюсі</span></div><div><b class="dn">'+(n-win)+'</b><span>у мінусі</span></div></div>'+
      '<div class="card" style="text-align:center"><div class="sub">Середній результат нового сигналу</div><div class="'+cls(S.avg)+'" style="font-size:34px;font-weight:800">'+pct(S.avg)+'</div><div class="sub">з комісіями</div></div>'+
      (S.open?'<div class="card row"><div style="flex:1"><div class="name">💼 У роботі '+S.open+'</div><div class="sub">'+S.up+' у плюсі, '+(S.open-S.up)+' ні</div></div><div class="pill '+cls(S.oavg)+'">'+pct(S.oavg)+'<div class="sub">середній зараз</div></div></div>':"")+
      (D.sum.all!=null&&D.sum.rnd!=null?'<div class="card row"><div style="flex:1"><div class="name">⚖️ Порівняння</div><div class="sub">усі нові сигнали проти випадкових монет</div></div><div class="pill"><span class="'+cls(D.sum.all)+'">'+pct(D.sum.all)+'</span><div class="sub">випадкові '+pct(D.sum.rnd)+'</div></div></div>':"")+
      '<div class="foot">'+(n<20?"⏳ Ще рано судити: треба від 20 завершених, зараз "+n+".":"")+'<br>🧪 На історії ці правила прибутку ще не підтвердили. Тут видно, чи працюють вони наживо.</div>'+
      sec("За типом",(D.grades||[]).filter(r=>r.k!=="y").map(r=>'<div class="card row"><div class="name" style="flex:1">'+H(r.t)+'</div><div class="pill">'+(r.win==null?"—":r.win+"% у плюсі")+'<div class="sub">'+r.n+' шт, '+r.open+' відкрито'+(r.avg!=null?'<br>середній '+pct(r.avg)+(r.rnd!=null?' · випадкова монета '+pct(r.rnd):''):'')+'</div></div></div>').join(""))+
      (O.sent?'<details><summary>🐸 Старі типи й мемкоїни · '+O.sent+'</summary><div class="card row"><div style="flex:1"><div class="name">Завершено '+O.n+'</div><div class="sub">у плюсі '+O.win+', у мінусі '+(O.n-O.win)+'</div></div><div class="pill '+cls(O.avg)+'">'+pct(O.avg)+'<div class="sub">середній</div></div></div></details>':"");
  } else if(TAB==="more"){
    $("#seg").innerHTML="";
    m.innerHTML='<div class="card">'+MORE.map(([k,i,t])=>'<div class="tog" data-go="'+k+'"><span>'+i+'&nbsp; '+t+'</span><span class="sub">›</span></div>').join("")+'</div>';
    document.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>{TAB=b.dataset.go;haptic();nav();render();scrollTo(0,0)});
  } else if(TAB==="defi"){
    $("#seg").innerHTML="";
    m.innerHTML=sec("🏦 Куди заходять гроші",(D.defi||[]).map(x=>'<div class="card row"><div style="flex:1"><div class="big">'+H(x.sym)+'</div><div class="why">У протоколі '+usd(x.tvl)+'</div></div><div class="pill"><span class="up">'+pct(x.d7)+'</span><div class="sub">7 днів, понад ринок</div></div></div>').join(""),"Даних ще немає");
  } else if(TAB==="alpha"){
    seg([["e","🌱 Зародження"],["a","🟡 Накопичення"],["m","🚀 Розгін"],["d","🔴 Ризик"]],SUB,k=>{SUB=k;render()});
    const L=(D.alpha?.[SUB]||[]);
    m.innerHTML='<div class="h2">'+({e:"Перші незалежні ознаки інтересу",a:"Гроші заходять, ціна ще стоїть",m:"Ціна вже рушила",d:"Продажі або ослаблення тренду"}[SUB])+'</div>'+(L.length?L.map(coinCard).join(""):'<div class="empty">Сильних сигналів зараз немає. Оновлення кожні 30 хв</div>')+bt();
    document.querySelectorAll(".card[data-i]").forEach(c=>c.onclick=()=>openCoin(L[+c.dataset.i]));
  } else if(TAB==="wl"){
    $("#seg").innerHTML="";
    const L=D.wl||[];
    const SC=D.scan;
    m.innerHTML=(SC&&SC.quiet&&SC.quiet.length?'<div class="h2">🔎 Дрібні монети MEXC · '+ago(SC.ts)+'</div><div class="card">'+SC.quiet.slice(0,10).map(l=>'<div style="padding:6px 0;border-bottom:1px solid var(--line)">'+l+'</div>').join("")+'</div>':(SC?'<div class="h2">🔎 Дрібні монети MEXC</div><div class="card sub">Сканую '+SC.n+' дрібних монет кожні 10 хв — поки без сигналів</div>':''))+'<div class="h2">Чекаю руху: крипта +15%, акції +8%</div>'+(L.length?L.map(o=>'<div class="card"><div class="row"><div class="ring" style="--p:'+Math.min(100,o.n*25)+';--c:#5b8cff">'+o.n+'</div><div><div class="name">'+H(o.sym)+(o.fired?' <span class="chip">📡 рушила</span>':'')+'</div><div class="sub">'+H(o.why.join(" · "))+'</div></div><div class="pill '+cls(o.chg)+'">'+pct(o.chg)+'<div class="sub">'+H(o.since)+'</div></div></div></div>').join(""):'<div class="empty">Список порожній</div>');
  } else if(TAB==="whales"){
    $("#seg").innerHTML="";
    const W=D.whales||{agg:[],ev:[]};
    m.innerHTML='<div class="h2">'+W.n+' найприбутковіших трейдерів Hyperliquid</div>'+W.agg.map(r=>{const t=r.L+r.S||1;return '<div class="card"><div class="row"><div class="name">'+H(r.c)+'</div><div class="pill"><span class="up">'+usd(r.L)+'</span> / <span class="dn">'+usd(r.S)+'</span><div class="sub">'+r.nL+' лонг · '+r.nS+' шорт</div></div></div><div class="bar"><i style="width:'+Math.round(r.L/t*100)+'%"></i></div></div>'}).join("")+
      (W.ev.length?'<div class="h2">Останні великі рухи</div>'+W.ev.map(e=>'<div class="card"><div class="row"><div class="name">'+(e.s==="ЛОНГ"?"🟢":"🔴")+' '+H(e.c)+'</div><div class="pill">'+H(e.s)+'<div class="sub">'+ago(e.t)+'</div></div></div></div>').join(""):"");
  } else if(TAB==="smart"){
    $("#seg").innerHTML="";
    const S=D.smart||{};
    m.innerHTML='<div class="card"><div class="kv"><div><b>'+S.seed+'</b><span>перевірені</span></div><div><b>'+S.found+'</b><span>знайдені ботом</span></div><div><b>'+S.mine+'</b><span>твої</span></div></div></div>'+
      '<div class="h2">Свіжі покупки (6 год)</div>'+((S.buys||[]).length?S.buys.map(b=>'<a class="card row" href="'+H(b.url)+'" style="display:flex"><div class="ring" style="--p:'+Math.min(100,b.n*30)+';--c:#22c55e">'+b.n+'</div><div><div class="name">'+H(b.sym)+'</div><div class="sub">'+b.n+' гаман. · '+usd(b.usd)+(b.sells?' · 🔻 продають '+b.sells:'')+'</div></div><div class="pill sub">'+ago(b.t)+'</div></a>').join(""):'<div class="empty">Поки тихо</div>')+
      ((S.scores||[]).length?'<div class="h2">Бал гаманців</div><div class="card"><table><tr><th>Гаманець</th><th>Бал</th><th>+10%↑</th><th>−30%↓</th><th>угод</th></tr>'+S.scores.map(x=>'<tr><td>'+H(x.w.slice(0,4)+"…"+x.w.slice(-4))+'</td><td class="'+cls(x.score)+'">'+x.score+'</td><td>'+x.up+'</td><td>'+x.down+'</td><td>'+x.n+'</td></tr>').join("")+'</table></div>':"");
  } else if(TAB==="stats"){
    $("#seg").innerHTML="";
    const T=D.stats||[], P=D.pf||[];
    m.innerHTML='<div class="h2">Надіслані сигнали</div><div class="card"><table><tr><th></th><th>шт</th><th>у плюсі</th><th>середній</th><th>у роботі</th></tr>'+(D.grades||[]).map(r=>'<tr><td>'+H(r.t)+'</td><td>'+r.n+'</td><td>'+(r.win==null?"—":r.win+"%")+'</td><td class="'+cls(r.avg)+'">'+pct(r.avg)+'</td><td>'+r.open+'</td></tr>').join("")+'</table></div>'+'<div class="h2">Аналіз усіх записів, разом із тихими (через добу)</div><div class="card"><table><tr><th>Тип</th><th>шт</th><th>у плюсі</th><th>медіана</th><th>×2</th></tr>'+T.map(r=>'<tr><td>'+H(r.t)+'</td><td>'+r.n+'</td><td>'+(r.win==null?"—":Math.round(r.win)+"%")+'</td><td class="'+cls(r.med)+'">'+pct(r.med)+'</td><td>'+(r.x2==null?"—":Math.round(r.x2)+"%")+'</td></tr>').join("")+'</table></div>'+
      '<div class="h2">Віртуальний портфель · по $1000</div>'+P.map(p=>'<div class="card"><div class="row"><div class="name">'+H(p.t)+'</div><div class="pill '+cls(p.chg)+'">'+pct(p.chg)+'<div class="sub">'+p.n+' угод · '+(p.win==null?"—":p.win+"%")+' у плюсі</div></div></div></div>').join("");
  } else if(TAB==="set"){
    $("#seg").innerHTML="";
    m.innerHTML='<div class="h2">Сповіщення</div><div class="card">'+D.settings.map(x=>'<div class="tog" data-k="'+x.k+'"><span>'+H(x.t)+'</span><div class="sw '+(x.on?"on":"")+'"></div></div>').join("")+'</div>'+
      '<div class="h2">Люди з доступом</div><div class="card">'+((D.users||[]).length?D.users.map(u=>'<div class="tog" data-u="'+u.id+'"><span>👤 '+H(u.name)+'<div class="sub">гучні сповіщення</div></span><div class="sw '+(u.alerts?"on":"")+'"></div></div>').join(""):'<div class="sub">Поки нікого. Людина пише боту /start — тобі прийде запит.</div>')+'</div>';
    document.querySelectorAll(".tog[data-k]").forEach(t=>t.onclick=async()=>{haptic();const s=t.querySelector(".sw");s.classList.toggle("on");await api("/api/set",{k:t.dataset.k,v:s.classList.contains("on")})});
    document.querySelectorAll(".tog[data-u]").forEach(t=>t.onclick=async()=>{haptic();const s=t.querySelector(".sw");s.classList.toggle("on");await api("/api/user",{id:t.dataset.u,alerts:s.classList.contains("on")})});
  }
}
function bt(){const B=D.alphaBt||[];if(!B.length)return"";return '<div class="h2">Перевірка рейтингу (медіана)</div><div class="card"><table><tr><th></th><th>шт</th><th>1 год</th><th>4 год</th><th>доба</th><th>7 дн</th></tr>'+B.map(r=>'<tr><td>'+r.c+'</td><td>'+r.n+'</td>'+r.v.map(x=>'<td class="'+(x==null?"":x>1?"up":"dn")+'">'+(x==null?"—":"×"+x.toFixed(2))+'</td>').join("")+'</tr>').join("")+'</table></div>'}
function spark(pts){if(!pts||pts.length<2)return"";const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),mx=Math.max(...xs),lo=Math.min(...ys,1),hi=Math.max(...ys,1),W=320,Hh=100;
  const X=x=>Math.log(1+x)/Math.log(1+mx)*W,Y=y=>Hh-8-(y-lo)/(hi-lo||1)*(Hh-16);const d=pts.map((p,i)=>(i?"L":"M")+X(p[0]).toFixed(1)+","+Y(p[1]).toFixed(1)).join(" ");
  const col=ys.at(-1)>=1?"#22c55e":"#ef4444";
  return '<svg class="spark" viewBox="0 0 '+W+' '+Hh+'" preserveAspectRatio="none"><line x1="0" x2="'+W+'" y1="'+Y(1)+'" y2="'+Y(1)+'" stroke="currentColor" opacity=".2" stroke-dasharray="4 4"/><path d="'+d+'" fill="none" stroke="'+col+'" stroke-width="2.5" stroke-linejoin="round"/></svg><div class="sub">Шлях ціни після сигналу (×1 — ціна сигналу): 15 хв → 7 днів</div>'}
function openCoin(o){haptic();const p=o.px;
  $("#sin").innerHTML='<div class="grab"></div><div class="row">'+ring(o.sc)+'<div><div class="name" style="font-size:20px">'+H(o.sym)+'</div><div class="sub">'+({e:"🌱 Зародження",a:"🟡 Накопичення",m:"🚀 Розгін",d:"🔴 Ризик виходу"}[o.cat]||"")+'</div></div><div class="pill '+cls(o.ch)+'" style="font-size:18px">'+pct(o.ch)+'<div class="sub">'+fp(p)+'</div></div></div>'+
  spark(o.path)+'<div class="h2">Чому в рейтингу · сила сигналу '+o.sc+'/100</div><div>'+(o.why||[]).map(w=>'<span class="chip">'+H(w)+'</span>').join("")+'</div>'+
  (p>0&&o.cat!=="d"?'<div class="h2">План</div><div class="kv"><div><b>'+fp(p)+'</b><span>вхід</span></div><div><b class="up">'+fp(p*(o.kind==="m"?2:1.2))+'</b><span>ціль '+(o.kind==="m"?"×2":"+20%")+'</span></div><div><b class="dn">'+fp(p*(o.kind==="m"?0.7:0.9))+'</b><span>стоп '+(o.kind==="m"?"−30%":"−10%")+'</span></div></div>':'')+
  (o.url?'<a class="btn" href="'+H(o.url)+'" target="_blank">Відкрити графік ↗</a>':'')+'<div class="sub" style="text-align:center;margin-top:12px">Не порада купувати · ризик на тобі</div>';
  $("#sheet").classList.add("on")}
$("#sheet").onclick=e=>{if(e.target.id==="sheet")$("#sheet").classList.remove("on")};
async function api(u,b){try{await fetch(u,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg?.initData||"",...b})})}catch(e){}}
$("#rf").onclick=()=>{haptic();load()};
document.querySelectorAll("a[target]").forEach(a=>a.onclick=e=>{if(tg){e.preventDefault();tg.openLink(a.href)}});
document.addEventListener("click",e=>{const a=e.target.closest("a[href^='http']");if(a&&tg){e.preventDefault();tg.openLink(a.href)}});
load();
</script></body></html>`;
