// SportTrack® — Kronometre: Devrim pistinde dönen nokta, ortada süre; turlardan mesafe/pace/kalori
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

// ---------- Pist görünümü: süre ortada, nokta Devrim pistinde döner ----------
const lane = $("rLane"), LL = lane.getTotalLength();
const LAP_KM = 0.4;
function fmt1(ms) { const t = Math.max(0, Math.floor(ms / 100)), d = t % 10, s = Math.floor(t / 10) % 60, m = Math.floor(t / 600) % 60, h = Math.floor(t / 36000);
  return (h ? h + ":" + pad(m) : pad(m)) + ":" + pad(s) + "," + d; }
function lapTimes() { const out = []; let prev = 0; W.laps.forEach(t => { out.push(t - prev); prev = t; }); return out; }
function kg() { try { return +JSON.parse(localStorage.getItem("st_kg")) || 0; } catch (e) { return 0; } }
function draw() {
  const ms = elapsed(), n = W.laps.length, lastLap = n ? W.laps[n - 1] : 0;
  $("digital").textContent = fmt1(ms);
  // Turun neresindesin: önceki turların ortalamasına göre (tur yoksa ~2 dk'lık tur varsayılır)
  const target = n ? lastLap / n : 120000, q = ms ? ((ms - lastLap) / target) % 1 : 0, pt = lane.getPointAtLength(q * LL);
  $("rDone").setAttribute("stroke-dasharray", `${(q * LL).toFixed(1)} ${LL.toFixed(1)}`);
  $("rDot").setAttribute("cx", pt.x.toFixed(1)); $("rDot").setAttribute("cy", pt.y.toFixed(1));
  $("lapLbl").textContent = `${n + 1}. tur, Devrim pisti`;
  const live = $("lapList").firstElementChild;
  if (live && live.dataset.live) live.lastElementChild.textContent = fmt(ms - lastLap);
}
function drawStats() {
  const n = W.laps.length, km = n * LAP_KM, k = kg();
  $("sKm").innerHTML = km.toFixed(2).replace(".", ",") + "<small>km</small>";
  const pace = n ? W.laps[n - 1] / 1000 / km : 0;
  $("sPace").innerHTML = (pace ? `${Math.floor(pace / 60)}:${pad(Math.round(pace % 60))}` : "–") + "<small>/km</small>";
  $("sKcal").innerHTML = (k ? Math.round(k * km * 1.036) : 0) + "<small>kcal</small>";
}
const swap = (on, off) => { $(on).classList.add("on"); $(off).classList.remove("on"); };
function renderButtons() {
  const ms = elapsed(), r = running();
  $("swRightTxt").textContent = r ? "Durdur" : ms ? "Devam" : "Başlat";
  $("swRight").className = "sw-btn " + (r ? "stop" : "go");
  r ? swap("icPause", "icPlay") : swap("icPlay", "icPause");
  const reset = !r && ms;
  $("swLeftTxt").textContent = reset ? "Sıfırla" : "Tur";
  reset ? swap("icReset", "icFlag") : swap("icFlag", "icReset");
  $("swLeft").disabled = !r && !ms;
  $("swFinish").hidden = r || !ms;
  $("swHint").hidden = !!W.laps.length;
  renderLaps(); drawStats();
}
function renderLaps() {
  const ms = elapsed(), lt = lapTimes();
  $("lapsH").hidden = !lt.length;
  if (!lt.length) { $("lapList").innerHTML = ""; return; }
  const min = lt.length > 1 ? Math.min(...lt) : null, max = lt.length > 1 ? Math.max(...lt) : null;
  const lastLap = W.laps[W.laps.length - 1];
  const rows = [`<li data-live="1"><span>Tur ${lt.length + 1}</span><span>${fmt(ms - lastLap)}</span></li>`];
  for (let i = lt.length - 1; i >= 0; i--) {
    const cls = lt[i] === min ? "best" : lt[i] === max ? "worst" : "";
    rows.push(`<li class="${cls}"><b>Tur ${i + 1}</b><span>${fmt(lt[i])}</span></li>`);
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
  if (running()) { W.laps.push(elapsed()); save(); renderButtons(); }
  else if (elapsed()) {
    const b = $("swLeft");
    if (!b.dataset.armed) { b.dataset.armed = "1"; $("swLeftTxt").textContent = "Emin?"; setTimeout(() => { if (b.dataset.armed) { delete b.dataset.armed; renderButtons(); } }, 2500); return; }
    delete b.dataset.armed; W = { acc: 0, start: null, laps: [] }; save(); renderButtons(); draw();
  }
  tick();
};
$("swFinish").onclick = () => {
  window.ST.setTime(elapsed() / 1000);
  if (window.ST.goPage) window.ST.goPage(2); else setMode("route");
};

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
