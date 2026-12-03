// SportTrack® — Kronometre (Apple kronometresi gibi: analog kadran + dijital, kaydırarak geçiş)
// Süre başlangıç zamanından hesaplanır: ekran kilitlense ya da uygulama kapansa da doğru kalır.
{
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const KEY = "st_watch_v1";
const store = {
  get(d) { try { const v = localStorage.getItem(KEY); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
};
// W: { acc: biriken ms, start: çalışıyorsa başlangıç zamanı (ms) ya da null, laps: [her turun bitişindeki toplam ms] }
let W = store.get({ acc: 0, start: null, laps: [] });
const elapsed = () => W.acc + (W.start ? Date.now() - W.start : 0);
const running = () => W.start != null;
const save = () => store.set(W);

function fmt(ms, cs = true) {
  const t = Math.max(0, Math.floor(ms / 10)), c = t % 100, s = Math.floor(t / 100) % 60, m = Math.floor(t / 6000) % 60, h = Math.floor(t / 360000);
  return (h ? h + ":" + pad(m) : pad(m)) + ":" + pad(s) + (cs ? "," + pad(c) : "");
}

// ---------- Analog kadran ----------
const NS = "http://www.w3.org/2000/svg", C = 150;
function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent && parent.appendChild(e); return e; }
const dial = $("dial");
let secHand, minHand, lapHand;
(function buildDial() {
  el("circle", { cx: C, cy: C, r: 146, class: "d-face" }, dial);
  // 240 çentik: her saniye uzun, her 5 saniye kalın
  for (let i = 0; i < 240; i++) {
    const a = i / 240 * Math.PI * 2, big = i % 20 === 0, mid = i % 4 === 0;
    const r1 = 138, r2 = big ? 122 : mid ? 128 : 132;
    el("line", { x1: C + r1 * Math.sin(a), y1: C - r1 * Math.cos(a), x2: C + r2 * Math.sin(a), y2: C - r2 * Math.cos(a), class: big ? "d-tick big" : mid ? "d-tick mid" : "d-tick" }, dial);
  }
  for (let n = 5; n <= 60; n += 5) {
    const a = n / 60 * Math.PI * 2, r = 106;
    const t = el("text", { x: C + r * Math.sin(a), y: C - r * Math.cos(a), class: "d-num" }, dial); t.textContent = n;
  }
  // Üstte 30 dakikalık küçük kadran
  const sx = C, sy = 96, sr = 34;
  el("circle", { cx: sx, cy: sy, r: sr, class: "d-sub" }, dial);
  for (let i = 0; i < 30; i++) {
    const a = i / 30 * Math.PI * 2, big = i % 5 === 0, r2 = big ? sr - 8 : sr - 5;
    el("line", { x1: sx + (sr - 1) * Math.sin(a), y1: sy - (sr - 1) * Math.cos(a), x2: sx + r2 * Math.sin(a), y2: sy - r2 * Math.cos(a), class: big ? "d-tick mid" : "d-tick" }, dial);
  }
  [10, 20, 30].forEach(n => { const a = n / 30 * Math.PI * 2, r = sr - 16; const t = el("text", { x: sx + r * Math.sin(a), y: sy - r * Math.cos(a), class: "d-sub-num" }, dial); t.textContent = n; });
  minHand = el("line", { x1: sx, y1: sy + 4, x2: sx, y2: sy - sr + 6, class: "d-hand-min" }, dial);
  el("circle", { cx: sx, cy: sy, r: 3, class: "d-pin-min" }, dial);
  // Dijital mini gösterge
  const dt = el("text", { x: C, y: 205, class: "d-digi", id: "dialDigi" }, dial); dt.textContent = "00:00,00";
  lapHand = el("line", { x1: C, y1: C + 18, x2: C, y2: 14, class: "d-hand-lap" }, dial);
  secHand = el("line", { x1: C, y1: C + 22, x2: C, y2: 12, class: "d-hand" }, dial);
  el("circle", { cx: C, cy: C, r: 5, class: "d-pin" }, dial);
  el("circle", { cx: C, cy: C, r: 2, class: "d-pin-in" }, dial);
})();

// ---------- Ekran ----------
function lapTimes() { const out = []; let prev = 0; W.laps.forEach(t => { out.push(t - prev); prev = t; }); return out; }
function draw() {
  const ms = elapsed(), txt = fmt(ms);
  $("digital").textContent = txt; $("swMini").textContent = txt;
  document.getElementById("dialDigi").textContent = txt;
  const sec = ms / 1000;
  secHand.setAttribute("transform", `rotate(${(sec % 60) * 6} ${C} ${C})`);
  minHand.setAttribute("transform", `rotate(${(sec / 60 % 30) * 12} ${C} 96)`);
  // Mavi tur ibresi: o anki turun süresi
  const lastLap = W.laps.length ? W.laps[W.laps.length - 1] : 0;
  lapHand.style.display = W.laps.length ? "" : "none";
  lapHand.setAttribute("transform", `rotate(${((ms - lastLap) / 1000 % 60) * 6} ${C} ${C})`);
  // Canlı tur satırı
  const live = $("lapList").firstElementChild;
  if (live && live.dataset.live) live.lastElementChild.textContent = fmt(ms - lastLap);
}
function renderButtons() {
  const ms = elapsed(), r = running();
  $("swRight").textContent = r ? "Durdur" : ms ? "Devam" : "Başlat";
  $("swRight").className = "sw-btn " + (r ? "stop" : "go");
  $("swLeft").textContent = r || !ms ? "Tur" : "Sıfırla";
  $("swLeft").disabled = !r && !ms;
  $("swFinish").hidden = r || !ms;
  renderLaps();
}
function renderLaps() {
  const ms = elapsed(), lt = lapTimes();
  if (!ms && !lt.length) { $("lapList").innerHTML = ""; return; }
  const min = lt.length > 1 ? Math.min(...lt) : null, max = lt.length > 1 ? Math.max(...lt) : null;
  const lastLap = W.laps.length ? W.laps[W.laps.length - 1] : 0;
  const rows = [`<li data-live="1"><span>Tur ${lt.length + 1}</span><span>${fmt(ms - lastLap)}</span></li>`];
  for (let i = lt.length - 1; i >= 0; i--) {
    const cls = lt[i] === min ? "best" : lt[i] === max ? "worst" : "";
    rows.push(`<li class="${cls}"><span>Tur ${i + 1}</span><span>${fmt(lt[i])}</span></li>`);
  }
  $("lapList").innerHTML = rows.join("");
}

let raf = null;
function loop() { draw(); raf = running() && !document.hidden ? requestAnimationFrame(loop) : null; }
function kick() { if (!raf && running()) raf = requestAnimationFrame(loop); draw(); }
document.addEventListener("visibilitychange", () => { if (!document.hidden) kick(); });

$("swRight").onclick = () => {
  if (running()) { W.acc = elapsed(); W.start = null; }
  else { W.start = Date.now(); }
  save(); renderButtons(); kick(); if (navigator.vibrate) navigator.vibrate(15); tick();
};
$("swLeft").onclick = () => {
  if (running()) { W.laps.push(elapsed()); save(); renderLaps(); }
  else if (elapsed()) {
    const b = $("swLeft");
    if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Emin?"; setTimeout(() => { if (b.dataset.armed) { delete b.dataset.armed; renderButtons(); } }, 2500); return; }
    delete b.dataset.armed; W = { acc: 0, start: null, laps: [] }; save(); renderButtons(); draw();
  }
  tick();
};
$("swFinish").onclick = () => {
  window.ST.setTime(elapsed() / 1000);
  if (window.ST.goPage) window.ST.goPage(2); else setMode("route");
};

// Kadran ↔ dijital: kaydırarak geçiş
const faces = $("faces");
faces.addEventListener("scroll", () => {
  const i = Math.round(faces.scrollLeft / faces.clientWidth);
  [...$("faceDots").children].forEach((d, k) => d.classList.toggle("on", k === i));
}, { passive: true });
$("faceDots").onclick = e => { const k = [...$("faceDots").children].indexOf(e.target); if (k >= 0) faces.scrollTo({ left: k * faces.clientWidth, behavior: "smooth" }); };

// ---------- Kronometre / Rota geçişi ----------
let mode = "watch";
function setMode(m) {
  mode = m;
  $("runWatch").hidden = m !== "watch"; $("runRoute").hidden = m !== "route";
  [...$("runSeg").children].forEach(b => b.setAttribute("aria-selected", b.dataset.mode === m ? "true" : "false"));
  if (m === "route") window.ST.refreshMap(); else kick();
  $("v-kayit").scrollTop = 0;
  const sel = document.querySelector(`#runSeg [data-mode="${m}"]`), ind = $("segInd");
  if (sel && ind && sel.offsetWidth) { if (window.buildIndLabels) window.buildIndLabels(ind); ind.style.left = sel.offsetLeft + "px"; ind.style.setProperty("--l", sel.offsetLeft + "px"); ind.style.width = sel.offsetWidth + "px"; }
}
$("runSeg").onclick = e => {
  const b = e.target.closest("button"); if (!b || b.dataset.mode === mode) return;
  if (window.ST && window.ST.goPage) window.ST.goPage(b.dataset.mode === "route" ? 2 : 1); else setMode(b.dataset.mode);
};

// Üst başlıkta çalışan süre
const sub = $("topSub"); let subBase = null;
function tick() {
  if (running() || elapsed()) { if (subBase === null) subBase = sub.textContent; sub.textContent = (running() ? "Koşu " : "Durdu ") + fmt(elapsed(), false); }
  else if (subBase !== null) { sub.textContent = subBase; subBase = null; }
}
setInterval(() => { if (running()) tick(); }, 1000);

setMode("watch"); renderButtons(); kick(); tick();
// Sürükleme önizlemesi için: sayfayı kaydırmadan sadece bölümü göster/gizle
function prepMode(m) {
  $("runWatch").hidden = m !== "watch"; $("runRoute").hidden = m !== "route";
  [...$("runSeg").children].forEach(b => b.setAttribute("aria-selected", b.dataset.mode === m ? "true" : "false"));
}
window.STWatch = { tick, setMode, prepMode, getMode: () => mode };
}
