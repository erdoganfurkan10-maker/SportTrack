// SportTrack® — Gym: A/B programları, antrenman sırasında set takibi, geçmiş.
{
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------- Programlar (Claude Docs'taki Gym A / Gym B belgelerinden) ----------
// type: "check" = sadece işaretlenir (ısınma, core), "lift" = set/ağırlık/tekrar
// unit: "kg" ya da "bar" (makinedeki kademe)
const PROGRAMS = {
  A: { name: "A günü", items: [
    { id: "coreA", type: "check", name: "Core bloğu, 2 tur", note: "Bird dog 6/taraf · yan plank 20–30 sn/taraf · dead bug 8" },
    { id: "legpress", type: "lift", name: "Leg press", target: "3 × 8–12", sets: 3, unit: "kg" },
    { id: "chestpress", type: "lift", name: "Chest press", target: "3 × 8–12", sets: 3, unit: "bar" },
    { id: "latpull", type: "lift", name: "Lat pulldown", target: "3 × 8–12", sets: 3, unit: "bar" },
    { id: "hipthrust", type: "lift", name: "Hip thrust", target: "3 × 10–12", sets: 3, unit: "kg" },
    { id: "hipabd", type: "lift", name: "Hip abduction (dış)", target: "3 × 12–15 · son tekrarda 1–2 sn tut", sets: 3, unit: "bar" },
    { id: "cablerow", type: "lift", name: "Kablolu row", target: "2 × 10–12", sets: 2, unit: "bar" },
    { id: "preacher", type: "lift", name: "Preacher curl", target: "2 × 10–12 · tek kol dambıl", sets: 2, unit: "kg", ss: "Süperset 1" },
    { id: "pushdown", type: "lift", name: "Triceps pushdown", target: "2 × 10–12", sets: 2, unit: "bar", ss: "Süperset 1" },
    { id: "backext", type: "lift", name: "Back extension", target: "2 × 12 · hafif", sets: 2, unit: "kg" }
  ]},
  B: { name: "B günü", items: [
    { id: "coreB", type: "check", name: "Core bloğu, 2 tur", note: "Bird dog 6/taraf · yan plank 20–30 sn/taraf · Pallof press 10/taraf" },
    { id: "legpressHigh", type: "lift", name: "Leg press (ayaklar yüksek)", target: "3 × 10–12 · yüksek ve geniş", sets: 3, unit: "kg" },
    { id: "hipadd", type: "lift", name: "Hip adduction (iç)", target: "2 × 12–15", sets: 2, unit: "bar", ss: "Süperset 1" },
    { id: "hipabd", type: "lift", name: "Hip abduction (dış)", target: "2 × 12–15", sets: 2, unit: "bar", ss: "Süperset 1" },
    { id: "latpullRev", type: "lift", name: "Lat pulldown (ters)", target: "3 × 8–12", sets: 3, unit: "bar" },
    { id: "negpull", type: "lift", name: "Yavaş negatif pulldown", target: "1 × 6–8 · iniş 4 sn", sets: 1, unit: "bar" },
    { id: "chestrow", type: "lift", name: "Göğüs destekli row", target: "3 × 8–12", sets: 3, unit: "kg" },
    { id: "shoulder", type: "lift", name: "Omuz press", target: "3 × 8–12", sets: 3, unit: "kg" },
    { id: "pecdeck", type: "lift", name: "Pec deck", target: "2 × 12–15", sets: 2, unit: "bar" },
    { id: "facepull", type: "lift", name: "Face pull", target: "2 × 12", sets: 2, unit: "bar", ss: "Süperset 2" },
    { id: "hammer", type: "lift", name: "Hammer curl (ip)", target: "2 × 12", sets: 2, unit: "kg", ss: "Süperset 2" },
    { id: "legcurl", type: "lift", name: "Leg curl", target: "2 × 12–15", sets: 2, unit: "bar", ss: "Süperset 3" },
    { id: "calf", type: "lift", name: "Calf raise", target: "2 × 12–15", sets: 2, unit: "kg", ss: "Süperset 3" }
  ]}
};
const ALL = {}; Object.values(PROGRAMS).forEach(p => p.items.forEach(i => ALL[i.id] = i));

// ---------- Veriler ----------
const SKEY = "st_gym_sessions_v1", CKEY = "st_gym_current_v1";
let sessions = store.get(SKEY, []);
let cur = store.get(CKEY, null);
const saveSessions = () => store.set(SKEY, sessions);
const saveCur = () => store.set(CKEY, cur);

// Belgelerdeki iki antrenmanı ilk açılışta geçmişe aktar ("10x3" = 3 set × 10 tekrar)
if (!store.get("st_gym_seeded_v1", false)) {
  const S = (w, r, n) => Array.from({ length: n }, () => ({ w, r, done: true }));
  const seed = [
    { prog: "A", label: "A günü · 1. antrenman (belgeden)", order: 1, ex: {
      legpress: S(80, 12, 3), chestpress: S(4, 10, 3), latpull: S(6, 12, 3), hipthrust: S(40, 10, 3),
      cablerow: S(6, 12, 3), preacher: S(7.5, 10, 3), pushdown: S(6, 12, 3), backext: S(10, 12, 3) } },
    { prog: "B", label: "B günü · 1. antrenman (belgeden)", order: 2, ex: {
      legpressHigh: S(90, 12, 3), latpullRev: S(6, 12, 3), negpull: S(5, 10, 1), chestrow: S(10, 10, 3),
      shoulder: S(10, 10, 3), pecdeck: S(7, 12, 3), facepull: S(8, 12, 3), hammer: S(7.5, 10, 2), legcurl: S(8, 12, 3), calf: S(25, 12, 3) } },
    { prog: "A", label: "A günü · 2. antrenman (belgeden)", order: 3, ex: {
      legpress: S(110, 10, 3), chestpress: S(4, 12, 3), latpull: S(7, 10, 3), hipthrust: S(40, 10, 3), hipabd: S(10, 10, 3),
      cablerow: S(7, 12, 3), preacher: S(7.5, 10, 3), pushdown: S(7, 10, 3), backext: S(15, 10, 3) } },
    { prog: "B", label: "B günü · 2. antrenman (belgeden)", order: 4, ex: {
      legpressHigh: S(100, 10, 3), hipadd: S(8, 12, 2), hipabd: S(8, 12, 2), latpullRev: S(7, 10, 3), negpull: S(7, 8, 1),
      chestrow: S(10, 12, 3), shoulder: S(10, 8, 3), pecdeck: S(10, 10, 3), facepull: S(8, 12, 3), hammer: S(7.5, 10, 2), legcurl: S(9, 10, 3) } }
  ].map(s => ({ id: "seed" + s.order, prog: s.prog, date: null, label: s.label, finishedAt: "2026-11-2" + s.order + "T12:00:00Z", seeded: true,
    exercises: Object.entries(s.ex).map(([id, sets]) => ({ id, sets })) }));
  if (!sessions.some(s => s.seeded)) sessions = seed.concat(sessions);
  saveSessions(); store.set("st_gym_seeded_v1", true);
}

// Bir hareketin son yapılan setleri (devam eden antrenman hariç)
function lastFor(id) {
  for (let i = sessions.length - 1; i >= 0; i--) {
    const e = sessions[i].exercises.find(x => x.id === id && x.sets && x.sets.some(st => st.done));
    if (e) return { session: sessions[i], unit: e.unit, sets: e.sets.filter(st => st.done) };
  }
  return null;
}
const fmtW = (w, unit) => (w === "" || w == null) ? "–" : String(w).replace(".", ",") + " " + unit;
function setsSummary(sets, unit) {
  if (!sets || !sets.length) return "–";
  const same = sets.every(s => s.w === sets[0].w && s.r === sets[0].r);
  if (same) return `${fmtW(sets[0].w, unit)} · ${sets[0].r}×${sets.length}`;
  return sets.map(s => `${fmtW(s.w, unit)}×${s.r}`).join(", ");
}
function sessionTitle(s) {
  if (s.seeded || !s.date) return PROGRAMS[s.prog].name;
  const [y, m, d] = s.date.split("-"); return `${PROGRAMS[s.prog].name} · ${d}.${m}.${y}`;
}

// ---------- Antrenman başlat ----------
// Devam eden antrenmanda her hareket tek satır: { w: ağırlık, r: tekrar, n: set sayısı, done }
function start(prog) {
  cur = { v: 2, id: Date.now().toString(36), prog, date: window.ST.ist(0), startedAt: new Date().toISOString(), checks: {}, exercises: {} };
  PROGRAMS[prog].items.filter(i => i.type === "lift").forEach(i => {
    const last = lastFor(i.id), src = last ? last.sets[0] : null;
    cur.exercises[i.id] = { w: src ? src.w : "", r: src ? src.r : 10, n: last ? last.sets.length : i.sets, done: false };
  });
  saveCur(); render();
}
// Eski (set set) biçimde kalmış antrenmanı yeni biçime çevir
if (cur && cur.v !== 2) {
  Object.keys(cur.exercises || {}).forEach(id => {
    const a = cur.exercises[id];
    if (Array.isArray(a)) cur.exercises[id] = { w: a[0] ? a[0].w : "", r: a[0] ? a[0].r : 10, n: a.length || 1, done: a.length > 0 && a.every(x => x.done) };
  });
  delete (cur.checks || {}).isinma; cur.v = 2; saveCur();
}
// Programdaki her hareketin devam eden antrenmanda bir satırı olsun
function ensureCur() {
  if (!cur || !PROGRAMS[cur.prog]) { cur = null; return; }
  cur.checks = cur.checks || {}; cur.exercises = cur.exercises || {};
  PROGRAMS[cur.prog].items.filter(i => i.type === "lift").forEach(i => {
    if (!cur.exercises[i.id] || Array.isArray(cur.exercises[i.id])) {
      const last = lastFor(i.id), src = last ? last.sets[0] : null;
      cur.exercises[i.id] = { w: src ? src.w : "", r: src ? src.r : 10, n: last ? last.sets.length : i.sets, done: false };
    }
  });
}

// ---------- Ekran ----------
const TICK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12.5 9.5 18.5 20.5 5.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="square" stroke-linejoin="miter"/></svg>`;
const stepW = unit => unit === "kg" ? 2.5 : 1;
function unitOf(i) { return (cur && cur.units && cur.units[i.id]) || i.unit; }
function progress() {
  const items = PROGRAMS[cur.prog].items;
  const done = items.filter(i => i.type === "check" ? cur.checks[i.id] : cur.exercises[i.id].done).length;
  return { done, total: items.length };
}
function render() {
  const root = $("gymRoot");
  ensureCur();
  if (!cur) { root.innerHTML = pickHTML(); bindPick(); renderHistory(); setRail(); return; }
  const p = PROGRAMS[cur.prog], pr = progress();
  let html = `<div class="gym-head"><h2>${p.name}</h2><p class="muted">${pr.done}/${pr.total} hareket tamam</p></div>`;
  html += p.items.map(i => i.type === "check" ? checkHTML(i) : liftHTML(i)).join("");
  html += `<textarea id="gymNote" placeholder="Not (isteğe bağlı): örn. bel rahattı, leg press artır">${esc(cur.note || "")}</textarea>
    <button class="btn ibtn" id="gymFinish"><svg class="ico bold"><use href="#i-gym"/></svg><span>Antrenmanı bitir ve kaydet</span></button>
    <button class="linkbtn" id="gymCancel">Antrenmanı iptal et</button>`;
  root.innerHTML = html;
  bindSession(); renderHistory(); setRail();
}
function tickBtn(attr, on, label) {
  return `<button class="tickbox${on ? " on" : ""}" ${attr} aria-pressed="${on}" aria-label="${label}">${on ? TICK : ""}</button>`;
}
function checkHTML(i) {
  const on = !!cur.checks[i.id];
  return `<section class="ex row-ex${on ? " on" : ""}"><div class="ex-main"><b>${i.name}</b><small>${i.note}</small></div>
    ${tickBtn(`data-check="${i.id}"`, on, i.name + " tamam")}</section>`;
}
function liftHTML(i) {
  const e = cur.exercises[i.id], last = lastFor(i.id), u = unitOf(i);
  return `<section class="ex row-ex lift${e.done ? " on" : ""}" data-ex="${i.id}">
    <div class="ex-main">
      <div class="ex-top"><b><svg class="ico bold"><use href="#i-gym"/></svg>${i.name}</b><small>${i.target.split(" · ")[0]}</small></div>
      <button class="unit" data-unit="${i.id}" aria-label="Birimi değiştir">${u}</button>
      <p class="last">Geçen sefer: <b>${last ? setsSummary(last.sets, last.unit || u) : "kayıt yok"}</b></p>
      <div class="steps">
        ${stepHTML(i.id, "w", e.w === "" ? "–" : String(e.w).replace(".", ","), u, "Ağırlık")}
        ${stepHTML(i.id, "r", e.r, "tekrar", "Tekrar")}
        ${stepHTML(i.id, "n", e.n, "set", "Set")}
      </div>
    </div>
    ${tickBtn(`data-done="${i.id}"`, e.done, i.name + " tamam")}
  </section>`;
}
function stepHTML(id, k, val, unit, label) {
  return `<div class="step1"><span class="sv">${val}<em>${unit}</em></span>
    <div class="pm"><button data-op="${k}-" data-id="${id}" aria-label="${label} azalt">−</button><button data-op="${k}+" data-id="${id}" aria-label="${label} artır">+</button></div></div>`;
}

// Soldaki dikey ilerleme çubuğu
function setRail(pulse) {
  const rail = $("gymRail"); if (!rail) return; ensureCur();
  const active = !!cur && !$("v-gym").hidden;
  rail.hidden = !active; if (!active) return;
  const top = document.querySelector(".top");
  rail.style.top = (top ? top.getBoundingClientRect().bottom : 0) + 16 + "px";
  const pr = progress();
  rail.firstElementChild.style.height = (pr.total ? pr.done / pr.total * 100 : 0) + "%";
  if (pulse) { rail.classList.remove("pulse"); void rail.offsetWidth; rail.classList.add("pulse"); clearTimeout(setRail.t); setRail.t = setTimeout(() => rail.classList.remove("pulse"), 700); }
}

function pickHTML() {
  const lastA = [...sessions].reverse().find(s => s.prog === "A"), lastB = [...sessions].reverse().find(s => s.prog === "B");
  const next = !lastA ? "A" : !lastB ? "B" : (sessions.lastIndexOf(lastA) > sessions.lastIndexOf(lastB) ? "B" : "A");
  const card = k => `<button class="opt big${k === next ? " suggest" : ""}" data-start="${k}">${PROGRAMS[k].name}
    <small>${PROGRAMS[k].items.filter(i => i.type === "lift").length} hareket${k === next ? " · sıradaki" : ""}</small></button>`;
  return `<h2>Gym</h2><p class="muted">Hangi gün? Ağırlıklar geçen seferden hazır gelir, sen sadece işaretlersin.</p>
    <div class="grid">${card("A")}${card("B")}</div>`;
}
function bindPick() { document.querySelectorAll("[data-start]").forEach(b => b.onclick = () => start(b.dataset.start)); }

function bindSession() {
  const root = $("gymRoot");
  root.onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.check) { cur.checks[b.dataset.check] = !cur.checks[b.dataset.check]; saveCur(); return rerenderKeep(cur.checks[b.dataset.check]); }
    if (b.dataset.done) { const x = cur.exercises[b.dataset.done]; x.done = !x.done; if (x.done && navigator.vibrate) navigator.vibrate(20); saveCur(); return rerenderKeep(x.done); }
    if (b.dataset.unit) { const i = ALL[b.dataset.unit]; cur.units = cur.units || {}; cur.units[i.id] = unitOf(i) === "kg" ? "bar" : "kg"; saveCur(); return rerenderKeep(); }
    const op = b.dataset.op; if (!op) return;
    const i = ALL[b.dataset.id], x = cur.exercises[i.id], up = op.endsWith("+");
    if (op[0] === "w") { const st = stepW(unitOf(i)); x.w = Math.max(0, Math.round(((x.w === "" ? 0 : +x.w) + (up ? st : -st)) * 10) / 10); }
    if (op[0] === "r") x.r = Math.min(50, Math.max(0, x.r + (up ? 1 : -1)));
    if (op[0] === "n") x.n = Math.min(10, Math.max(1, x.n + (up ? 1 : -1)));
    saveCur(); rerenderKeep();
  };
  $("gymNote").oninput = () => { cur.note = $("gymNote").value; saveCur(); };
  $("gymFinish").onclick = finish;
  $("gymCancel").onclick = () => {
    const b = $("gymCancel");
    if (b.dataset.armed) { cur = null; saveCur(); render(); }
    else { b.dataset.armed = "1"; b.textContent = "Emin misin? Girilenler silinir"; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = "Antrenmanı iptal et"; } }, 3000); }
  };
}
function rerenderKeep(pulse) { const v = $("v-gym"), y = v.scrollTop; render(); v.scrollTop = y; if (pulse) setRail(true); }

function finish() {
  const p = PROGRAMS[cur.prog];
  const exercises = p.items.filter(i => i.type === "lift" && cur.exercises[i.id].done).map(i => {
    const x = cur.exercises[i.id];
    return { id: i.id, unit: unitOf(i), sets: Array.from({ length: x.n }, () => ({ w: x.w, r: x.r, done: true })) };
  });
  if (!exercises.length) {
    const b = $("gymFinish").lastElementChild; b.textContent = "Önce en az bir hareketi işaretle"; setTimeout(() => { if (b.isConnected) b.textContent = "Antrenmanı bitir ve kaydet"; }, 2500); return;
  }
  const s = { id: cur.id, prog: cur.prog, date: cur.date, startedAt: cur.startedAt, finishedAt: new Date().toISOString(), checks: cur.checks, note: cur.note || "", exercises };
  sessions.push(s); saveSessions();
  window.ST.addEntry({ date: cur.date, types: ["gym"], program: p.name, extra: "Yok", note: s.note, gymSession: s.id, gymCount: exercises.length });
  cur = null; saveCur(); render(); $("v-gym").scrollTop = 0;
  $("gymMsg").textContent = `${p.name} kaydedildi · ${exercises.length} hareket`;
  setTimeout(() => { $("gymMsg").textContent = ""; }, 3000);
}

// ---------- Geçmiş ----------
function renderHistory() {
  const list = [...sessions].reverse();
  $("gymHist").innerHTML = list.length ? list.map(s => {
    const rows = s.exercises.map(e => { const i = ALL[e.id] || { name: e.id, unit: "kg" };
      return `<tr><td>${i.name}</td><td>${setsSummary(e.sets, e.unit || i.unit)}</td></tr>`; }).join("");
    return `<details class="hist-s"><summary><b>${sessionTitle(s)}</b><span>${s.exercises.length} hareket</span></summary>
      <table><thead><tr><th>Hareket</th><th>Ağırlık · tekrar×set</th></tr></thead><tbody>${rows}</tbody></table>
      ${s.note ? `<p class="muted small">“${esc(s.note)}”</p>` : ""}
      <button class="linkbtn del-s" data-del="${s.id}">Bu antrenmanı sil</button></details>`;
  }).join("") : `<p class="muted">Henüz antrenman yok.</p>`;
  $("gymHist").querySelectorAll("[data-del]").forEach(b => b.onclick = () => {
    if (!b.dataset.armed) {
      b.dataset.armed = "1"; b.textContent = "Emin misin? Tekrar dokun, geri alınamaz";
      setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = "Bu antrenmanı sil"; } }, 3000); return;
    }
    removeSession(b.dataset.del);
  });
}
function removeSession(id) {
  sessions = sessions.filter(s => s.id !== id); saveSessions();
  window.ST.removeGymEntry(id);
  render();
}

function detail(id) {
  const s = sessions.find(x => x.id === id); if (!s) return null;
  const rows = PROGRAMS[s.prog].items.filter(i => i.type === "check" && s.checks && s.checks[i.id]).map(i => [i.name, "✓"])
    .concat(s.exercises.map(e => { const i = ALL[e.id] || { name: e.id, unit: "kg" }; return [i.name, setsSummary(e.sets, e.unit || i.unit)]; }));
  return { name: PROGRAMS[s.prog].name, rows, note: s.note || "" };
}
window.STGym = { setRail, render, detail, removeSession(id) { sessions = sessions.filter(s => s.id !== id); saveSessions(); render(); } };
render();
}
