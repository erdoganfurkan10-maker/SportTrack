// SportTrack® — uygulama mantığı. Veriler localStorage'da (sadece bu cihazda).
{
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
const VERSION = "4.10";

// ---------- Depolama ----------
const KEY = "st_entries_v1";
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};
let entries = store.get(KEY, []);
const saveEntries = () => store.set(KEY, entries);
// Kalıcı depolama iste (iOS'ta silinme riskini azaltır)
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}

// ---------- Tarih yardımcıları (İstanbul saati) ----------
function ist(offset = 0) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(Date.now() - offset * 864e5));
}
const trDate = iso => { const [y, m, d] = iso.split("-"); return `${d}.${m}.${y}`; };
function addDays(iso, n) { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
const DAYN = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

// ---------- Süre / tempo ----------
function parseTime(s) {
  const p = String(s || "").trim().split(/[:.,\s]+/).filter(Boolean).map(Number);
  if (!p.length || p.some(isNaN)) return 0;
  if (p.length === 1) return p[0] * 60;
  if (p.length === 2) return p[0] * 60 + p[1];
  return p[0] * 3600 + p[1] * 60 + p[2];
}
function fmtPace(secPerKm) {
  if (!isFinite(secPerKm) || secPerKm <= 0) return "–";
  const s = Math.round(secPerKm); return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}
const fmtKm = km => (Math.round(km * 100) / 100).toFixed(2).replace(".", ",");

// ---------- Sekmeler ----------
const views = { bugun: $("v-bugun"), kayit: $("v-kayit"), gym: $("v-gym") };
let map = null;
function showTab(name) {
  if (!views[name]) name = "bugun";
  Object.entries(views).forEach(([k, el]) => el.hidden = k !== name);
  document.querySelectorAll("#tabs button").forEach(b => { if (b.dataset.tab === name) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  closeSheets && document.querySelectorAll(".sheet.open").length && closeSheets();
  if (name === "kayit") renderForm();
  if (name === "bugun") renderToday();
  if (name === "gym" && window.STGym) window.STGym.render();
  if (window.STGym) window.STGym.setRail();
  views[name].scrollTop = 0; showNav();
  if (typeof syncInd === "function") requestAnimationFrame(syncInd);
}
$("tabs").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return; if (b.id === "nub") { showNav(); return; }
  const t = b.dataset.tab, i = t === "bugun" ? 0 : t === "gym" ? 3 : (window.STWatch && window.STWatch.getMode() === "route" ? 2 : 1);
  if (typeof goPage === "function" && i !== pageIndex()) goPage(i); else showTab(t);
});
// Menü: aşağı kaydırınca sola çekilir (ucu görünür), yukarı kaydırınca, en üst/en altta ya da uca dokununca geri gelir
const nav = $("tabs"); let lastY = 0;
function showNav() { nav.classList.remove("away"); }
// Her sayfa kendi içinde kaydığı için kaydırmayı sayfa kutularından dinle
document.addEventListener("scroll", e => {
  const v = e.target; if (!v.classList || !v.classList.contains("view") || v.hidden) return;
  const y = v.scrollTop, dy = y - lastY, atEnd = v.clientHeight + y >= v.scrollHeight - 4;
  if (y < 40 || atEnd || dy < -6) showNav(); else if (dy > 6) nav.classList.add("away");
  if (Math.abs(dy) > 6) lastY = y;
}, { passive: true, capture: true });

// ---------- BUGÜN ----------
function typeLabel(t) {
  if (t.includes("dinlenme")) return "Dinlenme";
  if (t.includes("gym") && t.includes("kosu")) return "Gym + Koşu";
  return t.includes("gym") ? "Gym" : "Koşu";
}
function summary(e) {
  const p = [];
  if (e.program) p.push(e.program + (e.gymCount ? " · " + e.gymCount + " hareket" : ""));
  if (e.runType) p.push(e.runType + (e.quality ? " (" + e.quality + ")" : "") + (e.laps ? " · " + e.laps + " tur pist" : ""));
  if (e.km) p.push(fmtKm(e.km) + " km" + (e.seconds ? ", " + fmtDur(e.seconds) + ", " + fmtPace(e.paceSec || e.seconds / e.km) + "/km" : "") + (e.kcal ? ", " + e.kcal + " kcal" : ""));
  if (e.extra && e.extra !== "Yok") p.push(e.extra);
  if (e.note) p.push("“" + e.note + "”");
  return p.join(" · ") || (e.types.includes("dinlenme") ? "Spor yok, toparlanma günü" : "");
}
function fmtDur(sec) { const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = Math.round(sec % 60); return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`; }

function shortDay(iso) {
  const t = ist(0); if (iso === t) return "bugün"; if (iso === ist(1)) return "dün";
  const [y, m, d] = iso.split("-"); return `${+d} ${AYLAR[+m - 1].slice(0, 3)}`;
}
// Özet kutuları: dokununca ilgili sayfaya geç
document.addEventListener("click", e => {
  const c = e.target.closest && e.target.closest("#sumCards .card"); if (!c) return;
  const t = c.dataset.go, i = t === "gym" ? 3 : 1; if (typeof goPage === "function") goPage(i); else showTab(t);
});
// Geliştirme yapıtında (GitHub dışında) kayıt yoksa örnek veri göster; kaydedilmez
if (!entries.length && !/github\.io$/.test(location.hostname) && location.hostname !== "localhost") {
  const d = n => ist(n), now = new Date().toISOString();
  entries = [
    { id: "d1", date: d(0), types: ["gym"], program: "A günü", gymCount: 9, gymSession: "seed3", savedAt: now },
    { id: "d2", date: d(1), types: ["kosu"], runType: "Uzun / Ego", km: 10.55, seconds: 4226, paceSec: 401, laps: 1, savedAt: now },
    { id: "d3", date: d(2), types: ["kosu"], runType: "Tempo", km: 6.85, seconds: 2100, paceSec: 307, savedAt: now },
    { id: "d4", date: d(3), types: ["gym"], program: "B günü", gymCount: 11, gymSession: "seed4", savedAt: now },
    { id: "d5", date: d(5), types: ["kosu"], runType: "Interval", km: 5.2, seconds: 1560, paceSec: 300, savedAt: now },
    { id: "d6", date: d(6), types: ["dinlenme"], savedAt: now },
    { id: "d7", date: d(7), types: ["gym"], program: "A günü", gymCount: 8, gymSession: "seed1", savedAt: now },
    { id: "d8", date: d(8), types: ["kosu"], runType: "Yokuş", km: 4.1, seconds: 1500, paceSec: 366, savedAt: now },
    { id: "d9", date: d(10), types: ["gym"], program: "B günü", gymCount: 10, gymSession: "seed2", savedAt: now },
    { id: "d10", date: d(12), types: ["kosu"], runType: "Uzun / Ego", km: 8.3, seconds: 3150, paceSec: 380, note: "Rüzgar vardı", savedAt: now },
    { id: "d11", date: d(15), types: ["kosu"], runType: "Tempo", km: 6.1, seconds: 1950, paceSec: 320, laps: 15, savedAt: now },
    { id: "d12", date: d(18), types: ["gym"], program: "A günü", gymCount: 8, gymSession: "seed1", savedAt: now },
    { id: "d13", date: d(21), types: ["kosu"], runType: "Interval", km: 5.0, seconds: 1620, paceSec: 324, savedAt: now },
    { id: "d14", date: d(26), types: ["kosu"], runType: "Yokuş", km: 4.6, seconds: 1700, paceSec: 370, savedAt: now },
    { id: "d15", date: d(33), types: ["gym"], program: "B günü", gymCount: 10, gymSession: "seed2", savedAt: now },
    { id: "d16", date: d(38), types: ["kosu"], runType: "Uzun / Ego", km: 9.2, seconds: 3600, paceSec: 391, savedAt: now }
  ];
  const loop = (seed, n, r) => { const out = []; let a = seed; for (let i = 0; i <= n; i++) { a += 0.5 + Math.sin(seed * 7 + i) * 0.35;
    const rr = r * (0.7 + 0.3 * Math.sin(seed + i * 1.7)); out.push([+(39.89 + Math.sin(i / n * Math.PI * 2) * rr * (1 + 0.2 * Math.cos(a))).toFixed(5), +(32.78 + Math.cos(i / n * Math.PI * 2) * rr * 1.4).toFixed(5)]); } return out; };
  entries.forEach((e, i) => { if (e.types.includes("kosu") && !e.laps) e.route = loop(i + 1, 14, 0.006 + (e.km || 5) * 0.0004); });
  window.__demo = true;
}
// ---------- Haftanın pisti: yedi gün = Devrim pistinin yedi dilimi ----------
const STAD = "M110 178 H210 A80 80 0 0 0 210 18 H110 A80 80 0 0 0 110 178 Z";
function drawWeekTrack(dates, byDate, today) {
  const svg = $("trk");
  svg.innerHTML = `<path class="edge" d="M110 187 H210 A89 89 0 0 0 210 9 H110 A89 89 0 0 0 110 187 Z"/><path class="edge" d="M110 169 H210 A71 71 0 0 0 210 27 H110 A71 71 0 0 0 110 169 Z"/><path id="trkBase" class="lane" d="${STAD}"/>`;
  const base = $("trkBase"), L = base.getTotalLength(), gap = 3, part = L / 7, ti = dates.indexOf(today);
  let html = "", done = 0;
  dates.forEach((iso, i) => {
    const t = new Set((byDate[iso] || []).flatMap(e => e.types));
    const k = (t.has("gym") || t.has("kosu")) ? "done" : t.has("dinlenme") ? "rest" : "next";
    if (k === "done") done++;
    html += `<path class="seg ${k}" d="${STAD}" stroke-dasharray="0 ${(i * part + gap / 2).toFixed(1)} ${(part - gap).toFixed(1)} ${L.toFixed(1)}"/>`;
    const m = base.getPointAtLength(i * part + part / 2), dx = 160 - m.x, dy = 98 - m.y, d = Math.hypot(dx, dy) || 1;
    html += `<text class="dn${i === ti ? " today" : ""}" x="${(m.x + dx / d * 24).toFixed(1)}" y="${(m.y + dy / d * 24).toFixed(1)}">${DAYN[i]}</text>`;
  });
  if (ti >= 0) { const n = base.getPointAtLength(ti * part + part / 2); html += `<circle class="now" cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="7"/>`; }
  svg.insertAdjacentHTML("beforeend", html);
  $("act").innerHTML = done + "<small>/7</small>";
}
// ---------- Son koşular: yana kayan kartlar, rotanın küçük çizimiyle ----------
function miniRoute(r) {
  if (!r || r.length < 2) return `<path d="M45 82 H105 A32 32 0 0 0 105 18 H45 A32 32 0 0 0 45 82 Z" fill="none" stroke="var(--accent)" stroke-width="3"/>`;
  const k = Math.cos(r[0][0] * Math.PI / 180), xs = r.map(p => p[1] * k), ys = r.map(p => -p[0]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sc = Math.min(130 / ((x1 - x0) || 1e-9), 80 / ((y1 - y0) || 1e-9)), ox = 75 - (x0 + x1) / 2 * sc, oy = 50 - (y0 + y1) / 2 * sc;
  const pts = xs.map((x, i) => [(x * sc + ox).toFixed(1), (ys[i] * sc + oy).toFixed(1)]);
  return `<path d="M${pts.map(p => p.join(" ")).join(" L")}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<circle cx="${pts[0][0]}" cy="${pts[0][1]}" r="4" fill="var(--bg)" stroke="var(--accent)" stroke-width="2"/>`;
}
function renderRuns() {
  const runs = entries.filter(e => e.types.includes("kosu")).sort((x, y) => y.date.localeCompare(x.date) || (y.savedAt || "").localeCompare(x.savedAt || "")).slice(0, 10);
  $("runsBox").hidden = !runs.length;
  $("runsCar").innerHTML = runs.map(e => `<div class="run" data-d="${e.date}"><div class="map"><svg viewBox="0 0 150 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${miniRoute(e.route)}</svg></div>
    <b><svg class="ico bold"><use href="#i-run"/></svg>${e.km ? fmtKm(e.km) : "–"} km</b>
    <small>${esc(e.runType || "Koşu")}${e.km && e.seconds ? ", " + fmtPace(e.paceSec || e.seconds / e.km) + " /km" : ""}<br>${shortDay(e.date)}</small></div>`).join("");
}
let weekText = "";
function renderToday() {
  if (window.__demo) $("demoNote").hidden = false;
  const today = ist(0);
  const dow = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7;
  const dates = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(today, i - dow));
  const a = dates[0].split("-"), b = dates[6].split("-");
  weekText = a[1] === b[1] ? `${+a[2]}–${+b[2]} ${AYLAR[+b[1] - 1]}` : `${+a[2]} ${AYLAR[+a[1] - 1]} – ${+b[2]} ${AYLAR[+b[1] - 1]}`;
  const byDate = {};
  entries.forEach(e => (byDate[e.date] = byDate[e.date] || []).push(e));
  let gym = 0, run = 0, km = 0, sec = 0, kmTimed = 0;
  dates.map((iso, i) => {
    const list = byDate[iso] || [];
    const types = new Set(list.flatMap(e => e.types));
    let mark = "", cls = "day";
    if (types.has("gym") || types.has("kosu")) {
      const g = types.has("gym"), k = types.has("kosu");
      if (g) gym++; if (k) run++;
      list.forEach(e => { if (e.km) { km += e.km; if (e.seconds) { sec += e.seconds; kmTimed += e.paceSec ? e.seconds / e.paceSec : e.km; } } });
      mark = g && k ? "G+K" : g ? "Gym" : "Koşu"; cls += " done";
    } else if (types.has("dinlenme")) mark = "Din.";
    else if (iso > today) cls += " future";
    if (iso === today) cls += " today";
    return `<li class="${cls}" aria-label="${DAYN[i]}: ${mark || "kayıt yok"}"><span class="day-n">${DAYN[i]}</span><span class="day-m">${mark || (iso > today ? "" : "–")}</span></li>`;
  }).join("");
  drawWeekTrack(dates, byDate, today);
  renderRuns();
  const big = (id, v, unit) => { $(id).innerHTML = `${v}${unit ? `<small>${unit}</small>` : ""}`; };
  big("wGym", gym, "gün"); big("wRun", run, "gün");
  big("wKm", (Math.round(km * 10) / 10).toString().replace(".", ","), "km");
  big("wPace", kmTimed ? fmtPace(sec / kmTimed) : "–", "/km");
  applyRange();
  const sorted = entries.slice().sort((x, y) => y.date.localeCompare(x.date) || y.savedAt.localeCompare(x.savedAt)).slice(0, 15);
  // FoodTrack "Bugün yediklerim" gibi: çerçevesiz satırlar, en fazla 4 satır görünür, içinde kaydırılır
  $("list").innerHTML = "";
  sorted.forEach(e => {
    const li = document.createElement("li"); li.className = "row-c";
    const box = document.createElement("div"); box.className = "li-m";
    const d = document.createElement("span"); d.className = "d";
    d.innerHTML = `<svg class="ico bold"><use href="#${e.types.includes("kosu") ? "i-run" : e.types.includes("gym") ? "i-gym" : "i-moon"}"/></svg>`;
    d.append(typeLabel(e.types) + " · " + shortDay(e.date));
    const t = document.createElement("span"); t.className = "t"; t.textContent = summary(e);
    box.append(d, t);
    const del = document.createElement("button"); del.className = "del"; del.textContent = "×"; del.setAttribute("aria-label", "Sil");
    del.onclick = () => {
      if (del.dataset.armed) { entries = entries.filter(x => x.id !== e.id); saveEntries(); if (e.gymSession && window.STGym) window.STGym.removeSession(e.gymSession); renderToday(); }
      else { del.dataset.armed = "1"; del.textContent = "Sil?"; li.classList.add("armed"); setTimeout(() => { if (del.isConnected) { delete del.dataset.armed; del.textContent = "×"; li.classList.remove("armed"); } }, 3000); }
    };
    li.append(box, del); $("list").append(li);
  });
  $("list").insertAdjacentHTML("beforeend", Array.from({ length: Math.max(0, 4 - sorted.length) }, () => `<li class="slot" aria-hidden="true"></li>`).join(""));
  const cur = store.get("st_gym_current_v1", null), rb = $("gymResume");
  rb.hidden = !cur;
  if (cur) { rb.innerHTML = `<b>${cur.prog === "B" ? "B" : "A"} günü devam ediyor</b><span>Gym'e dön ›</span>`; rb.onclick = () => showTab("gym"); }
  const todays = byDate[today];
  $("topSub").textContent = todays ? "Bugün: " + typeLabel([...new Set(todays.flatMap(e => e.types))]) : "Bugün kayıt yok";
}

// ---------- KOŞU: form (alttan açılan panel) ----------
const S = { day: 0, customDate: null, runType: null };
function press(group, btn) { group.querySelectorAll(".opt").forEach(b => b.setAttribute("aria-pressed", b === btn ? "true" : "false")); }
function chosenDate() { return S.day === "custom" ? S.customDate : ist(S.day); }

$("dayChips").addEventListener("click", e => {
  const b = e.target.closest(".opt"); if (!b) return;
  S.day = b.dataset.day === "custom" ? "custom" : +b.dataset.day; press($("dayChips"), b);
  if (S.day === "custom") $("customDate").max = ist(0);
  renderForm();
});
$("customDate").addEventListener("input", () => { const v = $("customDate").value; S.customDate = v && v <= ist(0) ? v : null; renderForm(); });
document.querySelectorAll("[data-group]").forEach(g => g.addEventListener("click", e => {
  const b = e.target.closest(".opt"); if (!b) return; S[g.dataset.group] = b.dataset.v; press(g, b); renderForm();
}));

// Süre seçiciler (iOS'ta kaydırmalı tekerlek olarak açılır)
function fillSelect(id, max, suffix) {
  $(id).innerHTML = Array.from({ length: max + 1 }, (_, i) => `<option value="${i}">${id === "tH" ? i : pad(i)}${suffix}</option>`).join("");
}
fillSelect("tH", 9, " sa"); fillSelect("tM", 59, " dk"); fillSelect("tS", 59, " sn");
const pickerSeconds = () => (+$("tH").value) * 3600 + (+$("tM").value) * 60 + (+$("tS").value);
function resetPickers() { $("tH").value = "0"; $("tM").value = "0"; $("tS").value = "0"; }
["tH", "tM", "tS"].forEach(id => $(id).addEventListener("change", renderForm));
$("rKg").addEventListener("input", () => { store.set("st_kg", $("rKg").value); renderForm(); });

function valid() {
  if (S.day === "custom" && !S.customDate) return false;
  if (!S.runType) return false;
  return totalMeters() > 0 && pickerSeconds() > 0;
}
function renderForm() {
  $("customDate").hidden = S.day !== "custom";
  if (!$("v-kayit").hidden) initMap();
  calcRoute();
  $("save").disabled = !valid();
}
$("save").onclick = () => {
  if (!valid()) return;
  const km = totalMeters() / 1000, kg = parseFloat($("rKg").value) || 0;
  const e = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), date: chosenDate(), types: ["kosu"], note: $("note").value.trim(), savedAt: new Date().toISOString(),
    runType: S.runType, quality: null, laps: laps || null, lapM: laps ? LAP_M : null, km: Math.round(km * 100) / 100, seconds: pickerSeconds(),
    kcal: kg > 0 ? Math.round(kg * km) : null, route: flatRoute().map(p => [+p.lat.toFixed(5), +p.lng.toFixed(5)]) };
  e.paceSec = Math.round(e.seconds / km);
  entries.push(e);
  const ok = saveEntries();
  $("status").className = "status" + (ok ? "" : " err");
  $("status").textContent = ok ? trDate(e.date) + " kaydedildi." : "Kaydedilemedi: depolama dolu ya da kapalı.";
  if (ok) {
    wps = []; segs = []; laps = 0; drawRoute();
    resetForm();
    setTimeout(() => { $("status").textContent = ""; closeSheets(); showTab("bugun"); }, 900);
  }
};
function resetForm() {
  S.runType = null;
  document.querySelectorAll("[data-group] .opt").forEach(b => b.setAttribute("aria-pressed", "false"));
  $("note").value = ""; resetPickers();
  renderForm();
}

// ---------- Paneller ----------
// ---------- Geçmiş takvimi ----------
const GUNLER = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
let calRange = "week";
const dowOf = iso => (new Date(iso + "T12:00:00Z").getUTCDay() + 6) % 7;
function dayMark(list) {
  const t = new Set(list.flatMap(e => e.types)), g = t.has("gym"), k = t.has("kosu");
  if (g || k) return { mark: g && k ? "G+K" : g ? "Gym" : "Koşu", done: true };
  return { mark: t.has("dinlenme") ? "Din." : "", done: false };
}
function durText(sec) { const h = Math.floor(sec / 3600), m = Math.round(sec % 3600 / 60); return h ? `${h}<small>sa</small> ${m}<small>dk</small>` : `${m}<small>dk</small>`; }
function renderCalSum(list) {
  let runs = 0, gyms = 0, km = 0, sec = 0;
  list.forEach(e => { if (e.types.includes("kosu")) { runs++; km += e.km || 0; sec += e.seconds || 0; } if (e.types.includes("gym")) gyms++; });
  const IC = { "Koşu": "i-run", "Gym": "i-gym", "Mesafe": "i-dist", "Koşu süresi": "i-clock" };
  const c = (n, v, u) => `<div class="card sm"><span class="cn"><svg class="ico bold"><use href="#${IC[n]}"/></svg>${n}</span><span class="cf"><span class="ck">${v}</span>${u ? `<span class="cu">${u}</span>` : ""}</span></div>`;
  $("calSum").innerHTML = c("Koşu", runs) + c("Gym", gyms)
    + c("Mesafe", (Math.round(km * 10) / 10).toString().replace(".", ",") + "<small>km</small>") + c("Koşu süresi", sec ? durText(sec) : "0<small>dk</small>");
}
function gridHTML(cells, byDate, today) {
  return `<div class="cal-dn">${DAYN.map(d => `<span>${d}</span>`).join("")}</div><div class="cal-grid">` + cells.map(iso => {
    if (!iso) return `<span class="cd blank"></span>`;
    const { mark, done } = dayMark(byDate[iso] || []);
    const cls = "cd" + (done ? " done" : "") + (iso > today ? " future" : "") + (iso === today ? " today" : "");
    return `<button class="${cls}" data-d="${iso}"><span class="cd-n">${+iso.slice(8)}</span><span class="cd-m">${mark}</span></button>`;
  }).join("") + `</div><div class="cal-det" hidden></div>`;
}
function monthHTML(y, m, byDate, today) {
  const first = `${y}-${pad(m)}-01`, n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = Array(dowOf(first)).fill(null).concat(Array.from({ length: n }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`));
  return `<section class="cal-month"><h3>${AYLAR[m - 1]} ${y}</h3>${gridHTML(cells, byDate, today)}</section>`;
}
function renderCal() {
  const today = ist(0), byDate = {};
  entries.forEach(e => (byDate[e.date] = byDate[e.date] || []).push(e));
  let list, html;
  if (calRange === "week") {
    const start = addDays(today, -dowOf(today)), dates = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(start, i));
    list = entries.filter(e => e.date >= dates[0] && e.date <= dates[6]);
    html = `<section class="cal-month"><h3>${weekText}</h3>${gridHTML(dates, byDate, today)}</section>`;
  } else if (calRange === "month") {
    const [y, m] = today.split("-").map(Number);
    list = entries.filter(e => e.date.slice(0, 7) === today.slice(0, 7));
    html = monthHTML(y, m, byDate, today);
  } else {
    list = entries;
    // Aylar yan yana: bulunduğumuz aydan açılır, sağa/sola kaydırınca önceki/sonraki ay
    const months = [2026, 2027].flatMap(y => Array.from({ length: 12 }, (_, i) => [y, i + 1]));
    const n = months.length;
    html = `<div class="cal-car" id="calCar">` + months.map(([y, m], i) => monthHTML(y, m, byDate, today)
      .replace(`<h3>${AYLAR[m - 1]} ${y}</h3>`, `<div class="cal-mh"><h3>${AYLAR[m - 1]} ${y}</h3><span class="cal-nav">`
        + `<button data-nav="-1" aria-label="Önceki ay"${i ? "" : " disabled"}>‹</button><button data-nav="1" aria-label="Sonraki ay"${i < n - 1 ? "" : " disabled"}>›</button></span></div>`)).join("") + `</div>`;
  }
  renderCalSum(list);
  $("calBody").innerHTML = html;
  const car = $("calCar");
  if (car) { const idx = (+today.slice(0, 4) - 2026) * 12 + +today.slice(5, 7) - 1; car.scrollLeft = Math.max(0, idx) * car.clientWidth; }
}
// ---------- Apple Sağlık: "SportTrack Sağlık" kestirmesine JSON gönderir ----------
// Web uygulaması Sağlık'a doğrudan yazamaz; Kestirmeler'in "Antrenman Kaydet" eylemi yazar.
const HK_NAME = "SportTrack Sağlık";
const hkGymMin = () => Math.max(5, +$("hkGymMin").value || 60);
function hkWorkouts(e) {
  const kgv = +$("rKg").value || 0, out = [];
  const startOf = min => {
    // Kaydın saati aynı güne aitse: kayıt saatinden süre kadar önce; değilse 18:00
    const sv = e.savedAt ? new Date(e.savedAt) : null;
    if (sv && !isNaN(sv)) { const st = new Date(sv.getTime() - min * 60000);
      const loc = `${st.getFullYear()}-${pad(st.getMonth() + 1)}-${pad(st.getDate())}`;
      if (loc === e.date) return `${loc} ${pad(st.getHours())}:${pad(st.getMinutes())}`; }
    return `${e.date} 18:00`;
  };
  if (e.types.includes("kosu")) {
    const m = Math.max(1, Math.round((e.seconds || 0) / 60));
    out.push({ t: "kosu", d: startOf(m), m, k: e.kcal || Math.round(kgv * (e.km || 0) * 1.036), km: Math.round((e.km || 0) * 100) / 100 });
  }
  if (e.types.includes("gym")) {
    const m = hkGymMin();
    // Orta yoğunluk, kısa dinlenme ≈ 5 MET (Compendium 02035); Sağlık "aktif" kalori ister → dinlenme (1 MET) düşülür
    out.push({ t: "gym", d: startOf(m), m, k: Math.round((5 - 1) * kgv * m / 60), km: 0 });
  }
  return out;
}
const hkable = e => e.types.includes("kosu") || e.types.includes("gym");
function hkBtn(e) {
  return `<button class="hk-btn" data-hk="${e.id}"><svg class="ico bold"><use href="#i-heart"/></svg>${e.hk ? "Sağlık'a gönderildi · tekrar gönder" : "Sağlık'a gönder"}</button>`;
}
function hkSend(list) {
  const w = list.flatMap(hkWorkouts);
  if (!w.length) { $("hkStatus").textContent = "Gönderilecek kayıt yok."; return; }
  const now = new Date().toISOString();
  list.forEach(e => e.hk = now); saveEntries(); hkCount();
  location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(HK_NAME)}&input=text&text=${encodeURIComponent(JSON.stringify({ w }))}`;
}
function hkCount() {
  const all = entries.filter(hkable), n = all.filter(e => !e.hk).length;
  $("hkCount").textContent = all.length ? `${all.length} kayıttan ${n} tanesi henüz gönderilmedi.` : "Henüz koşu ya da gym kaydı yok.";
  $("hkSendNew").disabled = !n;
}
$("hkGymMin").value = store.get("st_hk_gym", 60);
$("hkGymMin").addEventListener("input", () => store.set("st_hk_gym", $("hkGymMin").value));
$("hkSendNew").onclick = () => hkSend(entries.filter(e => hkable(e) && !e.hk));
$("hkSendAll").onclick = () => { const b = $("hkSendAll");
  if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Emin misin? Sağlık'ta çift kayıt olabilir"; setTimeout(() => { delete b.dataset.armed; b.textContent = "Hepsini yeniden gönder"; }, 3000); return; }
  delete b.dataset.armed; b.textContent = "Hepsini yeniden gönder"; hkSend(entries.filter(hkable)); };
$("hkBox").addEventListener("toggle", hkCount);

function dayDetail(iso) {
  const list = entries.filter(e => e.date === iso);
  const [y, m, d] = iso.split("-");
  let h = `<div class="det-h">${+d} ${AYLAR[+m - 1]} ${y}, ${GUNLER[dowOf(iso)]}</div>`;
  if (!list.length) return h + `<p class="muted">Bu gün kayıt yok.</p>`;
  list.forEach(e => {
    if (e.types.includes("kosu")) {
      const st = (l, v, u) => `<div><span class="stat-l">${l}</span><b>${v}</b>${u ? ` <small>${u}</small>` : ""}</div>`;
      h += `<div class="det-card"><b class="det-t">Koşu${e.runType ? " · " + esc(e.runType) : ""}</b><div class="det-stats">`
        + st("Mesafe", e.km ? fmtKm(e.km) : "–", "km") + st("Süre", e.seconds ? fmtDur(e.seconds) : "–", "")
        + st("Pace", e.km && e.seconds ? fmtPace(e.paceSec || e.seconds / e.km) : "–", "/km") + `</div>`
        + (e.laps ? `<p class="det-x">${e.laps} tur pist${e.lapM ? " · " + e.lapM + " m tur" : ""}</p>` : "")
        + (e.kcal ? `<p class="det-x">${e.kcal} kcal</p>` : "")
        + (e.note ? `<p class="det-x">“${esc(e.note)}”</p>` : "") + hkBtn(e) + `</div>`;
    }
    if (e.types.includes("gym")) {
      const g = e.gymSession && window.STGym && window.STGym.detail(e.gymSession);
      h += `<div class="det-card"><b class="det-t">Gym · ${esc(g ? g.name : e.program || "")}</b>`
        + (g ? `<table class="det-tab"><tbody>${g.rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join("")}</tbody></table>`
             : `<p class="det-x">${e.gymCount ? e.gymCount + " hareket · " : ""}hareket ayrıntısı yok</p>`)
        + ((g && g.note) || e.note ? `<p class="det-x">“${esc((g && g.note) || e.note)}”</p>` : "") + (e.types.includes("kosu") ? "" : hkBtn(e)) + `</div>`;
    }
    if (e.types.includes("dinlenme")) h += `<div class="det-card"><b class="det-t">Dinlenme günü</b><p class="det-x">Spor yok, toparlanma.</p></div>`;
  });
  return h;
}
// Başlık (Bu hafta / Aralık / Tüm kayıtlar): dokununca ok aşağı döner, altında diğer seçenekler açılır.
// Seçilen başlık yukarı kayar; Bu hafta dışında altında toplamlar + takvim görünür.
const rMenu = $("rangeMenu"), wBtn = $("weekBtn");
function rangeInfo(r) {
  const [y, m] = ist(0).split("-");
  return r === "week" ? { t: "Bu hafta", s: weekText } : r === "month" ? { t: AYLAR[+m - 1], s: y } : { t: "Tüm kayıtlar", s: "2026–2027" };
}
function applyRange() {
  const cur = rangeInfo(calRange);
  $("rangeTitle").textContent = cur.t; $("weekRange").textContent = cur.s;
  const open = rMenu.classList.contains("open");
  rMenu.firstElementChild.innerHTML = ["week", "month", "all"].filter(r => r !== calRange).map(r => { const o = rangeInfo(r);
    return `<button class="ro" data-r="${r}" tabindex="${open ? 0 : -1}"><h2>${o.t}</h2><p class="muted">${o.s}</p></button>`; }).join("");
  const wk = calRange === "week";
  document.querySelectorAll("#v-bugun .wk").forEach(el => el.hidden = !wk);
  $("calView").hidden = wk;
  if (!wk) renderCal();
}
function setMenu(open) {
  rMenu.classList.toggle("open", open); rMenu.setAttribute("aria-hidden", String(!open));
  rMenu.querySelectorAll("button").forEach(b => b.tabIndex = open ? 0 : -1);
  wBtn.setAttribute("aria-expanded", String(open));
}
wBtn.onclick = e => { e.stopPropagation(); setMenu(!rMenu.classList.contains("open")); };
rMenu.onclick = e => {
  const b = e.target.closest("button[data-r]"); if (!b) return;
  e.stopPropagation();
  // FLIP: seçilen satırın yerinden başlığa doğru yukarı kaydır
  const from = b.querySelector("h2").getBoundingClientRect().top, to = $("rangeTitle").getBoundingClientRect().top;
  calRange = b.dataset.r; setMenu(false); applyRange();
  const head = [wBtn, $("weekRange")];
  head.forEach(el => { el.style.transition = "none"; el.style.transform = `translateY(${from - to}px)`; });
  requestAnimationFrame(() => requestAnimationFrame(() => head.forEach(el => { el.style.transition = "transform .45s cubic-bezier(.2,.8,.2,1)"; el.style.transform = ""; })));
  const cv = $("calView"), cont = calRange === "week" ? $("weekTrack") : cv;
  [cv, $("weekTrack"), $("sumCards")].forEach(el => el.classList.remove("slide-in"));
  void cont.offsetWidth; cont.classList.add("slide-in"); if (calRange === "week") $("sumCards").classList.add("slide-in");
};
document.addEventListener("click", e => { if (rMenu.classList.contains("open") && !e.target.closest("#rangeMenu")) setMenu(false); });
document.addEventListener("keydown", e => { if (e.key === "Escape") setMenu(false); });
$("calBody").onclick = e => {
  const hb = e.target.closest("[data-hk]");
  if (hb) { const en = entries.find(x => x.id === hb.dataset.hk); if (en) { hkSend([en]); hb.lastChild.textContent = "Sağlık'a gönderildi · tekrar gönder"; } return; }
  const nv = e.target.closest("[data-nav]");
  if (nv) { const car = $("calCar"); car.scrollBy({ left: +nv.dataset.nav * car.clientWidth, behavior: "smooth" }); return; }
  const b = e.target.closest(".cd[data-d]"); if (!b) return;
  const sec = b.closest(".cal-month"), det = sec.querySelector(".cal-det"), was = b.classList.contains("sel");
  document.querySelectorAll("#calBody .cd.sel").forEach(x => x.classList.remove("sel"));
  document.querySelectorAll("#calBody .cal-det").forEach(x => { x.hidden = true; x.innerHTML = ""; });
  if (was) return;
  b.classList.add("sel"); det.innerHTML = dayDetail(b.dataset.d); det.hidden = false;
  det.scrollIntoView({ block: "nearest", behavior: "smooth" });
};

function openSheet(id) { closeSheets(); $(id).classList.add("open"); $(id).setAttribute("aria-hidden", "false"); document.body.classList.add("sheet-open"); $(id).scrollTop = 0; }
function closeSheets() { document.querySelectorAll(".sheet.open").forEach(s => { s.classList.remove("open"); s.setAttribute("aria-hidden", "true"); }); document.body.classList.remove("sheet-open"); }
$("rNext").onclick = () => { calcRoute(); openSheet("runSheet"); };
$("sheetBack").onclick = closeSheets;
$("rRoutes").onclick = () => { renderRoutes(); openSheet("routesSheet"); };
$("routesBack").onclick = closeSheets;

// ---------- Rota çizimi ----------
// wps: dokunduğun noktalar; segs[i]: wps[i] → wps[i+1] arasındaki çizgi (yola yapıştırılmış ya da düz)
const R = store.get("st_route2", null);
let wps = [], segs = [];
if (R) { wps = R.wps.map(p => L.latLng(p[0], p[1])); segs = R.segs.map(sg => sg.map(p => L.latLng(p[0], p[1]))); }
else { wps = store.get("st_route", []).map(p => L.latLng(p[0], p[1])); segs = wps.slice(1).map((p, i) => [wps[i], p]); }
let snap = store.get("st_snap", true), routeToken = 0, line, marks, lapMark;
// Devrim pisti: ODTÜ Atletizm Takımı'na göre tur 400 m
const LAP_M = 400, DEVRIM = [39.8916, 32.7855];
let laps = (R && R.laps) || 0;
function totalMeters() { return routeMeters() + laps * LAP_M; }
const flatRoute = () => segs.length ? segs.reduce((a, sg, i) => a.concat(i ? sg.slice(1) : sg), []) : wps.slice();
function polyLen(arr) { let d = 0; for (let i = 1; i < arr.length; i++) d += arr[i - 1].distanceTo(arr[i]); return d; }
function routeMeters() { return segs.reduce((d, sg) => d + polyLen(sg), 0); }

// Harita, üst başlık ile alttaki düğmeler arasındaki alanı doldursun
function sizeMap() {
  const top = document.querySelector(".top"), h = top ? top.getBoundingClientRect().bottom : 100;
  document.documentElement.style.setProperty("--mapH", Math.max(300, window.innerHeight - h - 325) + "px");
}
window.addEventListener("resize", () => { sizeMap(); if (map) map.invalidateSize(); });
function initMap() {
  sizeMap();
  if (map) { setTimeout(() => map.invalidateSize(), 60); return; }
  map = L.map("map", { zoomControl: true }).setView([39.8913, 32.7830], 15);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
  line = L.polyline([], { color: "#1c1512", weight: 5, opacity: .9 }).addTo(map);
  marks = L.layerGroup().addTo(map);
  map.on("click", e => addPoint(e.latlng));
  if (wps.length) map.fitBounds(L.latLngBounds(flatRoute()), { padding: [30, 30] });
  drawRoute();
  setTimeout(() => map.invalidateSize(), 60);
}
function note(msg) { const n = $("mapNote"); n.textContent = msg; n.hidden = !msg; clearTimeout(note.t); if (msg) note.t = setTimeout(() => n.hidden = true, 3500); }

// OSRM yaya rotası: iki nokta arasındaki yürüyüş/kaldırım/patika yolunu döndürür
async function snapPath(a, b) {
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 7000);
  try {
    const url = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`;
    const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw 0;
    const j = await r.json(); const c = j.routes && j.routes[0] && j.routes[0].geometry.coordinates;
    if (!c || c.length < 2) throw 0;
    const path = c.map(([lng, lat]) => L.latLng(lat, lng));
    // Yol, dokunulan noktalardan çok uzaksa (ör. yol yoksa) düz çizgi daha doğru
    if (path[0].distanceTo(a) > 60 || path[path.length - 1].distanceTo(b) > 60) return null;
    return [a].concat(path, [b]);
  } catch (e) { return null; } finally { clearTimeout(to); }
}
async function addPoint(ll) {
  wps.push(ll);
  if (wps.length > 1) {
    const i = segs.length, a = wps[wps.length - 2], tok = ++routeToken;
    segs.push([a, ll]); drawRoute();
    if (snap) {
      $("snapBtn").classList.add("busy");
      const path = await snapPath(a, ll);
      $("snapBtn").classList.remove("busy");
      if (tok !== routeToken || segs[i] === undefined || segs[i][segs[i].length - 1] !== ll) return; // bu arada geri alındı
      if (path) segs[i] = path; else note("Bu kısımda yol bulunamadı, düz çizgi kullanıldı");
    }
  }
  drawRoute();
}
function drawRoute() {
  if (line) {
    line.setLatLngs(flatRoute()); marks.clearLayers();
    wps.forEach((p, i) => {
      const first = i === 0, last = i === wps.length - 1 && i > 0;
      L.circleMarker(p, { radius: first || last ? 8 : 5, color: "#1c1512", weight: 2, fillColor: first ? "#d98a64" : last ? "#1c1512" : "#f6ebe2", fillOpacity: 1 }).addTo(marks);
    });
  }
  store.set("st_route2", { laps, wps: wps.map(p => [p.lat, p.lng]), segs: segs.map(sg => sg.map(p => [+p.lat.toFixed(6), +p.lng.toFixed(6)])) });
  drawLaps();
  calcRoute();
  $("save").disabled = !valid();
}
function calcRoute() {
  const km = totalMeters() / 1000, sec = pickerSeconds(), kg = parseFloat($("rKg").value) || 0;
  $("lapN").textContent = laps; $("lapMinus").disabled = !laps;
  $("rDist").textContent = $("rDistHud").textContent = fmtKm(km);
  $("rPace").textContent = km > 0 && sec > 0 ? fmtPace(sec / km) : "–";
  $("rKcal").textContent = km > 0 && kg > 0 ? Math.round(kg * km) : "–";
  $("rUndo").disabled = !wps.length; $("rClear").disabled = !wps.length && !laps; $("rLoop").disabled = wps.length < 2;
  $("rNext").disabled = !(km > 0);
}
$("rUndo").onclick = () => { routeToken++; wps.pop(); segs.length = Math.max(0, wps.length - 1); drawRoute(); };
$("rLoop").onclick = () => { if (wps.length > 1) addPoint(wps[0]); };
$("rClear").onclick = () => {
  const b = $("rClear");
  if (b.dataset.armed) { routeToken++; wps = []; segs = []; laps = 0; drawRoute(); delete b.dataset.armed; b.textContent = "Temizle"; }
  else { b.dataset.armed = "1"; b.textContent = "Emin misin?"; setTimeout(() => { delete b.dataset.armed; b.textContent = "Temizle"; }, 3000); }
};
// Pist turları: haritada Devrim'in üstünde etiket
function drawLaps() {
  if (!map) return;
  if (lapMark) { map.removeLayer(lapMark); lapMark = null; }
  if (!laps) return;
  lapMark = L.marker(DEVRIM, { interactive: false, icon: L.divIcon({ className: "lap-pin", iconSize: null,
    html: `<span>Devrim · ${laps} tur · ${fmtKm(laps * LAP_M / 1000)} km</span>` }) }).addTo(map);
}
$("lapPlus").onclick = () => { laps = Math.min(99, laps + 1); drawRoute(); if (map && laps === 1 && !wps.length) map.setView(DEVRIM, 16); };
$("lapMinus").onclick = () => { laps = Math.max(0, laps - 1); drawRoute(); };
function renderSnap() { $("snapBtn").setAttribute("aria-pressed", snap ? "true" : "false"); $("snapBtn").textContent = snap ? "Yola yapıştır: açık" : "Yola yapıştır: kapalı"; }
$("snapBtn").onclick = () => { snap = !snap; store.set("st_snap", snap); renderSnap(); note(snap ? "Yeni noktalar yolu takip edecek" : "Yeni noktalar düz çizgiyle bağlanacak"); };
renderSnap();
const savedKg = store.get("st_kg", null); if (savedKg) $("rKg").value = savedKg;

// ---------- Kayıtlı rotalar ----------
let routes = store.get("st_routes_v1", []);
const ser = arr => arr.map(p => [+p.lat.toFixed(6), +p.lng.toFixed(6)]);
function renderRoutes() {
  const km = totalMeters() / 1000;
  $("saveRouteBox").hidden = !(km > 0);
  $("routeList").innerHTML = routes.length ? "" : `<li class="empty">Henüz kayıtlı rota yok. Haritada bir rota çiz, sonra burada ad verip kaydet.</li>`;
  routes.forEach(r => {
    const li = document.createElement("li");
    const load = document.createElement("button"); load.className = "opt";
    load.innerHTML = `${r.name.replace(/[<>&]/g, "")}<small>${fmtKm(r.km)} km${r.laps ? ` · ${r.laps} tur pist` : ""}</small>`;
    load.onclick = () => {
      routeToken++;
      wps = r.wps.map(p => L.latLng(p[0], p[1])); segs = r.segs.map(sg => sg.map(p => L.latLng(p[0], p[1]))); laps = r.laps || 0;
      drawRoute(); closeSheets(); if (map && !wps.length && laps) map.setView(DEVRIM, 16); if (map && wps.length) map.fitBounds(L.latLngBounds(flatRoute()), { padding: [30, 30] });
      note(`"${r.name}" yüklendi`);
    };
    const del = document.createElement("button"); del.className = "del"; del.textContent = "Sil";
    del.onclick = () => {
      if (del.dataset.armed) { routes = routes.filter(x => x.id !== r.id); store.set("st_routes_v1", routes); renderRoutes(); }
      else { del.dataset.armed = "1"; del.textContent = "Emin misin?"; setTimeout(() => { if (del.isConnected) { delete del.dataset.armed; del.textContent = "Sil"; } }, 3000); }
    };
    li.append(load, del); $("routeList").append(li);
  });
}
$("routeSave").onclick = () => {
  const name = $("routeName").value.trim(); const km = totalMeters() / 1000;
  if (!name) { $("routeName").focus(); $("routeName").placeholder = "Önce bir ad yaz"; return; }
  if (!(km > 0)) return;
  routes.unshift({ id: Date.now().toString(36), name, km: Math.round(km * 100) / 100, laps, wps: ser(wps), segs: segs.map(ser) });
  store.set("st_routes_v1", routes); $("routeName").value = ""; renderRoutes();
};

// ---------- Dinlenme günü (Özet) ----------
document.querySelectorAll("[data-rest]").forEach(b => b.onclick = () => {
  const date = ist(+b.dataset.rest), label = b.dataset.rest === "0" ? "Bugün" : "Dün";
  const same = entries.filter(e => e.date === date);
  const st = $("restStatus"); st.className = "status";
  if (same.some(e => e.types.includes("dinlenme"))) st.textContent = `${label} zaten dinlenme günü.`;
  else if (same.some(e => e.types.includes("gym") || e.types.includes("kosu"))) { st.className = "status err"; st.textContent = `${label} için spor kaydı var.`; }
  else { window.ST.addEntry({ date, types: ["dinlenme"] }); st.textContent = `${label} dinlenme günü olarak işaretlendi.`; }
  setTimeout(() => { st.textContent = ""; }, 3000);
});

// ---------- Yedek ----------
$("bkCopy").onclick = async () => {
  const txt = JSON.stringify({ app: "SportTrack", v: 1, exportedAt: new Date().toISOString(), entries });
  try { await navigator.clipboard.writeText(txt); $("bkStatus").textContent = `${entries.length} kayıt panoya kopyalandı.`; }
  catch (e) { $("bkBox").hidden = false; $("bkText").value = txt; $("bkText").select(); $("bkStatus").textContent = "Otomatik kopyalanamadı, metni seçip kopyala."; }
};
$("bkShow").onclick = () => { $("bkBox").hidden = !$("bkBox").hidden; $("bkText").value = ""; };
$("bkLoad").onclick = () => {
  try {
    const data = JSON.parse($("bkText").value);
    const list = Array.isArray(data) ? data : data.entries;
    if (!Array.isArray(list)) throw 0;
    const ids = new Set(entries.map(e => e.id)); let added = 0;
    list.forEach(e => { if (e && e.date && Array.isArray(e.types) && !ids.has(e.id)) { entries.push(e); added++; } });
    saveEntries(); renderToday();
    $("bkStatus").className = "status"; $("bkStatus").textContent = `${added} kayıt eklendi.`;
  } catch (e) { $("bkStatus").className = "status err"; $("bkStatus").textContent = "Yedek metni okunamadı."; }
};

// ---------- Service worker + güncelleme bildirimi ----------
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").then(reg => {
    const notify = w => { $("updateToast").hidden = false; $("updateBtn").onclick = () => w.postMessage("skip"); };
    if (reg.waiting && navigator.serviceWorker.controller) notify(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      w && w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) notify(w); });
    });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
}

// Gym modülünün kullandığı ortak fonksiyonlar
window.ST = {
  ist,
  // Kronometreden gelen süreyi koşu formuna yaz
  setTime(sec) { sec = Math.max(0, Math.round(sec)); $("tH").value = String(Math.min(9, Math.floor(sec / 3600))); $("tM").value = String(Math.floor(sec % 3600 / 60)); $("tS").value = String(sec % 60); renderForm(); },
  refreshMap() { initMap(); },
  goPage(i) { goPage(i); },
  removeGymEntry(sid) { const n = entries.length; entries = entries.filter(x => x.gymSession !== sid); if (entries.length !== n) { saveEntries(); renderToday(); } },
  addEntry(e) { entries.push(Object.assign({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), savedAt: new Date().toISOString() }, e)); saveEntries(); renderToday(); }
};

// iOS: sayfa çapında iki parmak / çift dokunma yakınlaştırmasını engelle (harita hariç)
["gesturestart", "gesturechange"].forEach(t => document.addEventListener(t, e => { if (!e.target.closest || !e.target.closest("#map")) e.preventDefault(); }, { passive: false }));

// ---------- Kayan seçim göstergeleri ----------
const tabBtn = t => document.querySelector(`#tabs button[data-tab="${t}"]`);
const segBtn = m => document.querySelector(`#runSeg button[data-mode="${m}"]`);
// Kapsülün içine düğme yazılarının koyu kopyasını, düğmelerle aynı yere koy
function buildIndLabels(ind) {
  const box = ind.parentElement, key = box.offsetWidth + "x" + box.offsetHeight;
  if (!box.offsetWidth || ind.dataset.built === key) return;
  ind.dataset.built = key;
  let labs = ind.querySelector(".ind-labs"); if (!labs) { labs = document.createElement("span"); labs.className = "ind-labs"; ind.appendChild(labs); }
  labs.innerHTML = "";
  box.querySelectorAll("button:not(.nub)").forEach(b => {
    const l = document.createElement("span"); l.className = "ind-lab"; l.textContent = b.textContent;
    Object.assign(l.style, { left: b.offsetLeft + "px", top: (b.offsetTop - ind.offsetTop) + "px", width: b.offsetWidth + "px", height: b.offsetHeight + "px" });
    labs.appendChild(l);
  });
}
window.buildIndLabels = buildIndLabels;
function placeInd(ind, a, b, p, dragging) {
  if (!ind || !a) return; b = b || a;
  buildIndLabels(ind);
  ind.classList.toggle("drag", !!dragging);
  const left = a.offsetLeft + (b.offsetLeft - a.offsetLeft) * p;
  ind.style.setProperty("--l", left + "px");
  ind.style.left = left + "px";
  ind.style.width = (a.offsetWidth + (b.offsetWidth - a.offsetWidth) * p) + "px";
  if (a !== b) { a.classList.toggle("cold", p > 0.5); b.classList.toggle("hot", p > 0.5); }
}
function clearHot() { document.querySelectorAll(".hot,.cold").forEach(e => e.classList.remove("hot", "cold")); }
function syncInd() {
  if (drag && drag.d && !drag.busy) return;
  clearHot();
  const t = document.querySelector("#tabs [aria-current]"); if (t) placeInd($("tabInd"), t, t, 0);
  const m = document.querySelector("#runSeg [aria-selected=true]"); if (m && m.offsetWidth) placeInd($("segInd"), m, m, 0);
}
window.addEventListener("resize", syncInd);

// ---------- Kaydırarak sayfa geçişi ----------
// Sıra: Özet → Koşu (Kronometre) → Koşu (Rota) → Gym. Harita, kadran, paneller ve giriş alanları kendi kaydırmasını korur.
const PAGES = [["bugun"], ["kayit", "watch"], ["kayit", "route"], ["gym"]];
function pageIndex() {
  const tab = document.querySelector("#tabs [aria-current]")?.dataset.tab;
  if (tab === "kayit") return window.STWatch && window.STWatch.getMode() === "route" ? 2 : 1;
  return tab === "gym" ? 3 : 0;
}
// Yumuşak geçiş: çıkan sayfa bulanıklaşıp silinirken gelen sayfa bulanıktan netleşir
const reduceMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
function pageEl(i, sameTab) { return sameTab ? (i === 2 ? $("runRoute") : $("runWatch")) : views[PAGES[i][0]]; }
function goPage(i, dir) {
  const from = pageIndex();
  if (i < 0 || i >= PAGES.length || i === from) return;
  if (dir == null) dir = i > from ? 1 : -1;
  const [tab, mode] = PAGES[i], sameTab = PAGES[from][0] === tab;
  const oldEl = pageEl(from, sameTab);
  let ghost = null;
  if (!reduceMotion && oldEl && !sameTab) {
    // FoodTrack gibi: çıkan sayfa kendi yerinde (kaydırması korunarak) bulanıklaşıp kayar
    showTab(tab); if (mode && window.STWatch) window.STWatch.setMode(mode);
    oldEl.hidden = false; oldEl.style.zIndex = "4"; oldEl.style.pointerEvents = "none";
    oldEl.style.setProperty("--dx", (dir > 0 ? -1 : 1) * window.innerWidth + "px"); oldEl.classList.add("xfade-out");
    setTimeout(() => { oldEl.classList.remove("xfade-out"); oldEl.style.zIndex = ""; oldEl.style.pointerEvents = ""; if (oldEl !== views[PAGES[pageIndex()][0]]) oldEl.hidden = true; }, 420);
    const el = views[tab]; el.style.setProperty("--dx", (dir > 0 ? 1 : -1) * window.innerWidth + "px");
    el.classList.remove("xfade-in"); void el.offsetWidth; el.classList.add("xfade-in"); setTimeout(() => el.classList.remove("xfade-in"), 450);
    return;
  }
  if (!reduceMotion && oldEl) {
    const r = oldEl.getBoundingClientRect();
    ghost = oldEl.cloneNode(true);
    ghost.removeAttribute("id"); ghost.querySelectorAll("[id]").forEach(e => e.removeAttribute("id"));
    Object.assign(ghost.style, { position: "fixed", top: r.top + "px", left: r.left + "px", width: r.width + "px", margin: "0", zIndex: "50", pointerEvents: "none" });
    ghost.style.setProperty("--dx", (dir > 0 ? -1 : 1) * window.innerWidth + "px");
    ghost.classList.add("xfade-out"); ghost.hidden = false;
    document.body.appendChild(ghost);
  }
  if (!sameTab) showTab(tab);
  if (mode && window.STWatch) window.STWatch.setMode(mode);
  const newEl = pageEl(i, sameTab);
  if (!reduceMotion && newEl) {
    newEl.style.setProperty("--dx", (dir > 0 ? 1 : -1) * window.innerWidth + "px");
    newEl.classList.remove("xfade-in"); void newEl.offsetWidth; newEl.classList.add("xfade-in");
    setTimeout(() => newEl.classList.remove("xfade-in"), 450);
  }
  if (ghost) setTimeout(() => ghost.remove(), 420);
}
// ---------- Parmağı takip eden sürükleme geçişi ----------
// Özet ⇄ Koşu ⇄ Gym: sürüklerken iki sayfa üst üste; ilk yarıda mevcut sayfa net, gelen bulanık, ikinci yarıda tersi.
// Kronometre ⇄ Rota: bulanıklık yok, sayfalar yan yana kayar.
const NO_SWIPE = "#map, .carousel, .sheet, .cal-car, input, select, textarea, .leaflet-container, .nub";
let drag = null, suppressClick = 0;
const validPage = i => i >= 0 && i < PAGES.length;
const TAB_ORDER = ["bugun", "kayit", "gym"];
// zone: "page" (sayfada kaydırma), "tabs" (alt menü kapsülü), "seg" (Kronometre/Rota düğmesi)
function targetFor(zone, from, dx) {
  if (zone === "page") return from + (dx < 0 ? 1 : -1);
  if (zone === "seg") { if (from !== 1 && from !== 2) return -1; const to = dx > 0 ? 2 : 1; return to === from ? -1 : to; }
  const ti = TAB_ORDER.indexOf(PAGES[from][0]) + (dx > 0 ? 1 : -1), t = TAB_ORDER[ti];
  if (!t) return -1;
  return t === "bugun" ? 0 : t === "gym" ? 3 : (window.STWatch && window.STWatch.getMode() === "route" ? 2 : 1);
}
function startDrag(dx, zone) {
  const from = pageIndex(), to = targetFor(zone, from, dx), dir = to > from ? 1 : -1;
  const same = validPage(to) && PAGES[to][0] === PAGES[from][0];
  const cur = pageEl(from, same);
  const d = { zone, from, to, dir, same, cur, tgt: null, W: window.innerWidth, span: window.innerWidth, prevMode: window.STWatch ? window.STWatch.getMode() : null };
  if (validPage(to)) {
    const tgt = pageEl(to, same);
    if (!same && PAGES[to][0] === "kayit" && window.STWatch) window.STWatch.prepMode(PAGES[to][1]);
    const r = cur.getBoundingClientRect(), head = document.querySelector(".top").getBoundingClientRect().bottom;
    tgt.hidden = false;
    const sm = document.querySelector("#runSeg [aria-selected=true]"); if (sm && sm.offsetWidth) placeInd($("segInd"), sm, sm, 0, true);
    if (same) Object.assign(tgt.style, { position: "fixed", top: r.top + "px", left: r.left + "px", width: r.width + "px", zIndex: "5", pointerEvents: "none", margin: "0" });
    else { tgt.scrollTop = 0; Object.assign(tgt.style, { zIndex: "5", pointerEvents: "none" }); } // gelen sayfa hep en üstten
    d.tgt = tgt;
    // Menüde kaydırırken: kapsül parmağın altında kalsın (mesafe = iki düğme arası)
    if (zone !== "page") {
      const a = same ? segBtn(PAGES[from][1]) : tabBtn(PAGES[from][0]), b2 = same ? segBtn(PAGES[to][1]) : tabBtn(PAGES[to][0]);
      d.span = Math.max(40, Math.abs((b2.offsetLeft + b2.offsetWidth / 2) - (a.offsetLeft + a.offsetWidth / 2)));
    }
  }
  [cur, d.tgt].forEach(el => el && (el.style.willChange = "transform, filter, opacity", el.style.transition = "none"));
  return d;
}
// prog: 0 = mevcut sayfa, 1 = hedef sayfa
function rawProgress(d, dx) { const sgn = d.zone === "page" ? -d.dir : d.dir; return (dx * sgn) / d.span; }
function progressOf(d, dx) { return Math.max(0, Math.min(1, rawProgress(d, dx))); }
// Menüde zincirleme: hedefe ulaşınca anında geç ve bir sonrakine devam et; başlangıcın gerisine çekilince ters yöne dön
function parkInd() { const t = document.querySelector("#tabs [aria-current]"); if (t) { clearHot(); placeInd($("tabInd"), t, t, 0, true); } }
function commitInstant(d) {
  clearStyles(d.cur); clearStyles(d.tgt);
  const [tab, mode] = PAGES[d.to];
  if (!d.same) showTab(tab);
  if (mode && window.STWatch) window.STWatch.setMode(mode);
}
function cancelInstant(d) {
  clearStyles(d.cur); clearStyles(d.tgt);
  if (d.tgt) { d.tgt.hidden = true; if (!d.same && PAGES[d.to][0] === "kayit" && window.STWatch) window.STWatch.prepMode(d.prevMode); }
}
function paint(d, prog, dragging = true) {
  const p = prog, x = -d.dir * p * d.W;
  if (d.same) placeInd($("segInd"), segBtn(PAGES[d.from][1]), segBtn(PAGES[d.to][1]), p, dragging);
  else placeInd($("tabInd"), tabBtn(PAGES[d.from][0]), tabBtn(PAGES[d.to][0]), p, dragging);
  if (d.same) {
    d.cur.style.transform = `translateX(${x}px)`;
    d.tgt.style.transform = `translateX(${d.dir * d.W + x}px)`;
  } else {
    // Eğri: ilk yarıda mevcut sayfa belirgin şekilde net kalır, ikinci yarıda gelen sayfa netleşir
    const pc = p * p * (3 - 2 * p);
    d.cur.style.transform = `translateX(${x}px)`;
    d.cur.style.filter = `blur(${(12 * pc).toFixed(1)}px)`;
    d.cur.style.opacity = (1 - 0.4 * pc).toFixed(3);
    d.tgt.style.transform = `translateX(${(d.dir * d.W + x).toFixed(1)}px)`;
    d.tgt.style.filter = `blur(${(12 * (1 - pc)).toFixed(1)}px)`;
    d.tgt.style.opacity = (0.6 + 0.4 * pc).toFixed(3);
  }
}
function rubber(d, dx) { if (d.zone === "page") d.cur.style.transform = `translateX(${dx * 0.25}px)`; }
function clearStyles(el) { if (!el) return; ["transform", "filter", "opacity", "transition", "willChange", "position", "top", "left", "right", "width", "zIndex", "pointerEvents", "margin"].forEach(k => el.style[k] = ""); }
function endDrag(d, prog, vprog) {
  const done = !!d.tgt && (prog > 0.4 || vprog > 0.45 / (d.span / d.W) && prog > 0.05);
  const ease = "transform .28s cubic-bezier(.2,.8,.2,1), filter .28s ease, opacity .28s ease";
  [d.cur, d.tgt].forEach(el => el && (el.style.transition = ease));
  requestAnimationFrame(() => { if (d.tgt) paint(d, done ? 1 : 0, false); else d.cur.style.transform = ""; });
  setTimeout(() => {
    clearStyles(d.cur); clearStyles(d.tgt);
    if (done) {
      const [tab, mode] = PAGES[d.to];
      if (!d.same) showTab(tab);
      if (mode && window.STWatch) window.STWatch.setMode(mode);
      syncInd();
    } else if (d.tgt) {
      clearHot(); syncInd();
      d.tgt.hidden = true;
      if (!d.same && PAGES[d.to][0] === "kayit" && window.STWatch) window.STWatch.prepMode(d.prevMode);
    }
  }, 290);
}
document.addEventListener("touchstart", e => {
  if (drag && drag.busy) return;
  const tg = e.target.closest ? e.target : null;
  if (e.touches.length !== 1 || document.body.classList.contains("sheet-open") || (tg && tg.closest(NO_SWIPE)) || (tg && tg.closest(".tabs.away"))) { drag = null; return; }
  const zone = tg && tg.closest("#tabs") ? "tabs" : tg && tg.closest("#runSeg") ? "seg" : "page";
  const t = e.touches[0]; drag = { zone, x0: t.clientX, y0: t.clientY, lx: t.clientX, lt: Date.now(), vx: 0, d: null, dead: false };
}, { passive: true });
document.addEventListener("touchmove", e => {
  if (!drag || drag.dead) return;
  const t = e.touches[0], dx = t.clientX - drag.x0, dy = t.clientY - drag.y0;
  if (!drag.d) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag.dead = true; return; }
    if (Math.abs(dx) < 10) return;
    const d = startDrag(dx, drag.zone);
    if (!d.tgt && drag.zone !== "page") { clearStyles(d.cur); drag.dead = true; return; }
    drag.d = d;
  }
  e.preventDefault();
  const now = Date.now(); drag.vx = (t.clientX - drag.lx) / Math.max(1, now - drag.lt); drag.lx = t.clientX; drag.lt = now;
  if (drag.zone === "tabs" && (drag.d.tgt || drag.d.parked)) {
    let guard = 0;
    while (guard++ < 4) {
      const d = drag.d; if (d.parked) break;
      const raw = rawProgress(d, t.clientX - drag.x0);
      if (raw >= 1) {
        // Hedef sekmeye ulaşıldı: geç, yeni başlangıç noktası buradan
        const sgn = d.dir; drag.x0 += sgn * d.span; commitInstant(d);
        const ndx = t.clientX - drag.x0; if (Math.abs(ndx) < 1) { drag.d = { tgt: null, cur: pageEl(pageIndex(), false), zone: "tabs", parked: true }; parkInd(); break; }
        const nd = startDrag(ndx, "tabs"); if (!nd.tgt) { clearStyles(nd.cur); drag.d = { tgt: null, cur: nd.cur, zone: "tabs", parked: true }; parkInd(); break; }
        drag.d = nd; continue;
      }
      if (raw < 0 && !d.parked) {
        // Başlangıcın gerisine çekildi: ters yöndeki sekmeye dön
        cancelInstant(d);
        const nd = startDrag(t.clientX - drag.x0, "tabs"); if (!nd.tgt) { clearStyles(nd.cur); drag.d = { tgt: null, cur: nd.cur, zone: "tabs", parked: true }; parkInd(); break; }
        drag.d = nd; continue;
      }
      break;
    }
    if (drag.d.parked) {
      // Uçtaki sekmede: parmak tekrar hareket edince yeni hedef ara
      const ndx = t.clientX - drag.x0;
      if (Math.abs(ndx) >= 8) { const nd = startDrag(ndx, "tabs"); if (nd.tgt) drag.d = nd; else clearStyles(nd.cur); }
    }
  }
  drag.dx = t.clientX - drag.x0;
  if (drag.d.tgt) { drag.prog = progressOf(drag.d, drag.dx); paint(drag.d, drag.prog); } else rubber(drag.d, drag.dx);
}, { passive: false });
function finishTouch(cancel) {
  if (!drag || !drag.d) { drag = null; return; }
  if (drag.d.parked && !drag.d.tgt) { suppressClick = Date.now(); drag = null; syncInd(); return; }
  const g = drag; g.busy = true; suppressClick = Date.now();
  const sgn = g.d.zone === "page" ? -g.d.dir : g.d.dir;
  endDrag(g.d, cancel ? 0 : (g.prog || 0), cancel ? 0 : g.vx * sgn);
  setTimeout(() => { if (drag === g) drag = null; }, 300);
}
document.addEventListener("touchend", () => finishTouch(false), { passive: true });
document.addEventListener("touchcancel", () => finishTouch(true), { passive: true });
// Sürüklemeden sonra gelen tıklamayı yut (menüde kaydırınca yanlışlıkla sekme seçilmesin)
document.addEventListener("click", e => { if (Date.now() - suppressClick < 400) { e.stopPropagation(); e.preventDefault(); } }, true);

// Sabit başlığın yüksekliği: sayfa içerikleri bunun altından başlar
function setHeadH() { const t = document.querySelector(".top"); if (t) document.documentElement.style.setProperty("--headH", t.offsetHeight + "px"); }
setHeadH(); window.addEventListener("resize", setHeadH);

// ---------- Başlat ----------
$("version").textContent = "SportTrack sürüm " + VERSION;
// Gerçek uygulama gibi: her açılışta Özet'ten başla, kısa açılış ekranı göster
showTab("bugun");
setTimeout(() => { const sp = $("splash"); sp.classList.add("hide"); setTimeout(() => sp.remove(), 450); }, 850);
}
