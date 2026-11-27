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
    { id: "isinma", type: "check", name: "Isınma", note: "5 dk bisiklet ya da yürüyüş bandı" },
    { id: "coreA", type: "check", name: "Core bloğu, 2 tur", note: "Bird dog 6/taraf · yan plank 20–30 sn/taraf · dead bug 8" },
    { id: "legpress", type: "lift", name: "Leg press", target: "3 × 8–12", sets: 3, unit: "kg" },
    { id: "chestpress", type: "lift", name: "Chest press", target: "3 × 8–12", sets: 3, unit: "bar" },
    { id: "latpull", type: "lift", name: "Lat pulldown", target: "3 × 8–12", sets: 3, unit: "bar" },
    { id: "hipthrust", type: "lift", name: "Hip thrust", target: "3 × 10–12", sets: 3, unit: "kg" },
    { id: "hipabd", type: "lift", name: "Hip abduction", target: "3 × 12–15 · son tekrarda 1–2 sn tut", sets: 3, unit: "bar" },
    { id: "cablerow", type: "lift", name: "Kablolu row", target: "2 × 10–12", sets: 2, unit: "bar" },
    { id: "preacher", type: "lift", name: "Preacher curl", target: "2 × 10–12 · tek kol dambıl", sets: 2, unit: "kg", ss: "Süperset 1" },
    { id: "pushdown", type: "lift", name: "Triceps pushdown", target: "2 × 10–12", sets: 2, unit: "bar", ss: "Süperset 1" },
    { id: "backext", type: "lift", name: "Back extension", target: "2 × 12 · hafif", sets: 2, unit: "kg" }
  ]},
  B: { name: "B günü", items: [
    { id: "isinma", type: "check", name: "Isınma", note: "5 dk bisiklet ya da yürüyüş bandı" },
    { id: "coreB", type: "check", name: "Core bloğu, 2 tur", note: "Bird dog 6/taraf · yan plank 20–30 sn/taraf · Pallof press 10/taraf" },
    { id: "legpressHigh", type: "lift", name: "Leg press (ayaklar yüksek)", target: "3 × 10–12 · yüksek ve geniş", sets: 3, unit: "kg" },
    { id: "hipadd", type: "lift", name: "Hip adduction", target: "2 × 12–15", sets: 2, unit: "bar", ss: "Süperset 1" },
    { id: "hipabd", type: "lift", name: "Hip abduction", target: "2 × 12–15", sets: 2, unit: "bar", ss: "Süperset 1" },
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
    if (e) return { session: sessions[i], sets: e.sets.filter(st => st.done) };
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
  if (s.label) return s.label;
  const [y, m, d] = s.date.split("-"); return `${PROGRAMS[s.prog].name} · ${d}.${m}.${y}`;
}

// ---------- Antrenman başlat ----------
function start(prog) {
  cur = { id: Date.now().toString(36), prog, date: window.ST.ist(0), startedAt: new Date().toISOString(), checks: {}, exercises: {} };
  PROGRAMS[prog].items.filter(i => i.type === "lift").forEach(i => {
    const last = lastFor(i.id);
    const n = Math.max(i.sets, last ? last.sets.length : 0);
    cur.exercises[i.id] = Array.from({ length: n }, (_, k) => {
      const src = last ? (last.sets[k] || last.sets[last.sets.length - 1]) : null;
      return { w: src ? src.w : "", r: src ? src.r : 10, done: false };
    });
  });
  saveCur(); render();
}

// ---------- Ekran ----------
const stepW = unit => unit === "kg" ? 2.5 : 1;
function render() {
  const root = $("gymRoot");
  if (!cur) { root.innerHTML = pickHTML(); bindPick(); renderHistory(); return; }
  const p = PROGRAMS[cur.prog];
  const lifts = p.items.filter(i => i.type === "lift");
  const doneSets = lifts.reduce((a, i) => a + cur.exercises[i.id].filter(s => s.done).length, 0);
  const allSets = lifts.reduce((a, i) => a + cur.exercises[i.id].length, 0);
  let html = `<div class="gym-head"><div><h2>${p.name}</h2><p class="muted">${doneSets}/${allSets} set tamam</p></div>
    <div class="bar"><span style="width:${allSets ? Math.round(doneSets / allSets * 100) : 0}%"></span></div></div>`;
  html += p.items.map(i => i.type === "check" ? checkHTML(i) : liftHTML(i)).join("");
  html += `<textarea id="gymNote" placeholder="Not (isteğe bağlı): örn. bel rahattı, leg press artır">${esc(cur.note || "")}</textarea>
    <button class="btn" id="gymFinish">Antrenmanı bitir ve kaydet</button>
    <button class="linkbtn" id="gymCancel">Antrenmanı iptal et</button>`;
  root.innerHTML = html;
  bindSession(); renderHistory();
}
function checkHTML(i) {
  const on = !!cur.checks[i.id];
  return `<button class="ex check${on ? " on" : ""}" data-check="${i.id}" aria-pressed="${on}">
    <span class="tick">${on ? "✓" : ""}</span><span><b>${i.name}</b><small>${i.note}</small></span></button>`;
}
function liftHTML(i) {
  const sets = cur.exercises[i.id], last = lastFor(i.id);
  const allDone = sets.length && sets.every(s => s.done);
  return `<section class="ex lift${allDone ? " on" : ""}" data-ex="${i.id}">
    <div class="ex-top"><div><b>${i.name}</b>${i.ss ? `<span class="ss">${i.ss}</span>` : ""}<small>${i.target}</small></div>
      <button class="unit" data-unit="${i.id}" aria-label="Birimi değiştir">${unitOf(i)}</button></div>
    <p class="last">Geçen sefer: <b>${last ? setsSummary(last.sets, unitOf(i)) : "kayıt yok"}</b></p>
    <div class="sets">${sets.map((s, k) => setHTML(i, s, k)).join("")}</div>
    <div class="ex-actions"><button class="mini" data-add="${i.id}">+ Set</button>${sets.length > 1 ? `<button class="mini" data-rm="${i.id}">− Set</button>` : ""}</div>
  </section>`;
}
function unitOf(i) { return (cur && cur.units && cur.units[i.id]) || i.unit; }
function setHTML(i, s, k) {
  return `<div class="set${s.done ? " done" : ""}">
    <span class="set-n">${k + 1}</span>
    <div class="stepper"><button data-op="w-" data-id="${i.id}" data-k="${k}" aria-label="Ağırlık azalt">−</button>
      <span class="sv">${s.w === "" ? "–" : String(s.w).replace(".", ",")}<em>${unitOf(i)}</em></span>
      <button data-op="w+" data-id="${i.id}" data-k="${k}" aria-label="Ağırlık artır">+</button></div>
    <div class="stepper"><button data-op="r-" data-id="${i.id}" data-k="${k}" aria-label="Tekrar azalt">−</button>
      <span class="sv">${s.r}<em>tekrar</em></span>
      <button data-op="r+" data-id="${i.id}" data-k="${k}" aria-label="Tekrar artır">+</button></div>
    <button class="done-btn" data-op="done" data-id="${i.id}" data-k="${k}" aria-pressed="${s.done}" aria-label="Seti tamamla">${s.done ? "✓" : ""}</button>
  </div>`;
}

function pickHTML() {
  const lastA = [...sessions].reverse().find(s => s.prog === "A"), lastB = [...sessions].reverse().find(s => s.prog === "B");
  const next = !lastA ? "A" : !lastB ? "B" : (sessions.lastIndexOf(lastA) > sessions.lastIndexOf(lastB) ? "B" : "A");
  const card = k => `<button class="opt big${k === next ? " suggest" : ""}" data-start="${k}">${PROGRAMS[k].name}
    <small>${PROGRAMS[k].items.filter(i => i.type === "lift").length} hareket${k === next ? " · sıradaki" : ""}</small></button>`;
  return `<h2>Gym</h2><p class="muted">Hangi gün? Ağırlıklar geçen seferden hazır gelir, sen sadece setleri işaretlersin.</p>
    <div class="grid">${card("A")}${card("B")}</div>`;
}
function bindPick() { document.querySelectorAll("[data-start]").forEach(b => b.onclick = () => start(b.dataset.start)); }

function bindSession() {
  const root = $("gymRoot");
  root.onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.check) { cur.checks[b.dataset.check] = !cur.checks[b.dataset.check]; saveCur(); return rerenderKeep(); }
    if (b.dataset.unit) { const i = ALL[b.dataset.unit]; cur.units = cur.units || {}; cur.units[i.id] = unitOf(i) === "kg" ? "bar" : "kg"; saveCur(); return rerenderKeep(); }
    if (b.dataset.add) { const a = cur.exercises[b.dataset.add]; const l = a[a.length - 1] || { w: "", r: 10 }; a.push({ w: l.w, r: l.r, done: false }); saveCur(); return rerenderKeep(); }
    if (b.dataset.rm) { cur.exercises[b.dataset.rm].pop(); saveCur(); return rerenderKeep(); }
    const op = b.dataset.op; if (!op) return;
    const i = ALL[b.dataset.id], arr = cur.exercises[i.id], k = +b.dataset.k, s = arr[k];
    if (op === "w+" || op === "w-") {
      const st = stepW(unitOf(i)); const base = s.w === "" ? 0 : +s.w;
      s.w = Math.max(0, Math.round((base + (op === "w+" ? st : -st)) * 10) / 10);
      for (let j = k + 1; j < arr.length; j++) if (!arr[j].done) arr[j].w = s.w; // sonraki setlere de uygula
    }
    if (op === "r+") s.r = Math.min(50, s.r + 1);
    if (op === "r-") s.r = Math.max(0, s.r - 1);
    if (op === "done") { s.done = !s.done; if (s.done && navigator.vibrate) navigator.vibrate(20); }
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
function rerenderKeep() { const y = window.scrollY; render(); window.scrollTo(0, y); }

function finish() {
  const p = PROGRAMS[cur.prog];
  const exercises = p.items.filter(i => i.type === "lift").map(i => ({ id: i.id, unit: unitOf(i), sets: cur.exercises[i.id].filter(s => s.done) })).filter(e => e.sets.length);
  if (!exercises.length) {
    const b = $("gymFinish"); b.textContent = "Önce en az bir seti ✓ ile işaretle"; setTimeout(() => { if (b.isConnected) b.textContent = "Antrenmanı bitir ve kaydet"; }, 2500); return;
  }
  const s = { id: cur.id, prog: cur.prog, date: cur.date, startedAt: cur.startedAt, finishedAt: new Date().toISOString(), checks: cur.checks, note: cur.note || "", exercises };
  sessions.push(s); saveSessions();
  window.ST.addEntry({ date: cur.date, types: ["gym"], program: p.name, extra: "Yok", note: s.note, gymSession: s.id });
  cur = null; saveCur(); render(); window.scrollTo(0, 0);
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

window.STGym = { render, removeSession(id) { sessions = sessions.filter(s => s.id !== id); saveSessions(); render(); } };
render();
}
