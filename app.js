// SportTrack® — uygulama mantığı. Veriler localStorage'da (sadece bu cihazda).
{
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const VERSION = "1.9";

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
  if (name === "kayit") renderForm();
  if (name === "bugun") renderToday();
  if (name === "gym" && window.STGym) window.STGym.render();
  if (window.STGym) window.STGym.setRail();
  store.set("st_tab", name);
  window.scrollTo(0, 0); showNav();
}
$("tabs").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; if (b.id === "nub") { showNav(); return; } showTab(b.dataset.tab); });
// Menü: aşağı kaydırınca sola çekilir (ucu görünür), yukarı kaydırınca, en üst/en altta ya da uca dokununca geri gelir
const nav = $("tabs"); let lastY = window.scrollY;
function showNav() { nav.classList.remove("away"); }
window.addEventListener("scroll", () => {
  const y = window.scrollY, dy = y - lastY, atEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 4;
  if (y < 40 || atEnd || dy < -6) showNav(); else if (dy > 6) nav.classList.add("away");
  if (Math.abs(dy) > 6) lastY = y;
}, { passive: true });

// ---------- BUGÜN ----------
function typeLabel(t) {
  if (t.includes("dinlenme")) return "Dinlenme";
  if (t.includes("gym") && t.includes("kosu")) return "Gym + Koşu";
  return t.includes("gym") ? "Gym" : "Koşu";
}
function summary(e) {
  const p = [];
  if (e.program) p.push(e.program);
  if (e.runType) p.push(e.runType + (e.quality ? " (" + e.quality + ")" : ""));
  if (e.km) p.push(fmtKm(e.km) + " km" + (e.seconds ? ", " + fmtDur(e.seconds) + ", " + fmtPace(e.paceSec || e.seconds / e.km) + "/km" : "") + (e.kcal ? ", " + e.kcal + " kcal" : ""));
  if (e.extra && e.extra !== "Yok") p.push(e.extra);
  if (e.note) p.push("“" + e.note + "”");
  return p.join(" · ") || "Dinlenme";
}
function fmtDur(sec) { const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = Math.round(sec % 60); return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`; }

function renderToday() {
  const today = ist(0);
  const dow = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7;
  const dates = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(today, i - dow));
  const a = dates[0].split("-"), b = dates[6].split("-");
  $("weekRange").textContent = a[1] === b[1] ? `${+a[2]}–${+b[2]} ${AYLAR[+b[1] - 1]}` : `${+a[2]} ${AYLAR[+a[1] - 1]} – ${+b[2]} ${AYLAR[+b[1] - 1]}`;
  const byDate = {};
  entries.forEach(e => (byDate[e.date] = byDate[e.date] || []).push(e));
  let gym = 0, run = 0, km = 0, sec = 0, kmTimed = 0;
  $("weekDays").innerHTML = dates.map((iso, i) => {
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
  $("wGym").textContent = gym; $("wRun").textContent = run;
  $("wKm").textContent = (Math.round(km * 10) / 10).toString().replace(".", ",");
  $("wPace").textContent = kmTimed ? fmtPace(sec / kmTimed) : "–";
  const sorted = entries.slice().sort((x, y) => y.date.localeCompare(x.date) || y.savedAt.localeCompare(x.savedAt)).slice(0, 15);
  $("list").innerHTML = sorted.length ? "" : `<li class="empty">Henüz kayıt yok. Ekle sekmesinden ilkini ekle.</li>`;
  sorted.forEach(e => {
    const li = document.createElement("li");
    const box = document.createElement("div");
    const d = document.createElement("div"); d.className = "d"; d.textContent = trDate(e.date) + " · " + typeLabel(e.types);
    const t = document.createElement("div"); t.className = "t"; t.textContent = summary(e);
    box.append(d, t);
    const del = document.createElement("button"); del.className = "del"; del.textContent = "Sil";
    del.onclick = () => {
      if (del.dataset.armed) { entries = entries.filter(x => x.id !== e.id); saveEntries(); if (e.gymSession && window.STGym) window.STGym.removeSession(e.gymSession); renderToday(); }
      else { del.dataset.armed = "1"; del.textContent = "Emin misin?"; setTimeout(() => { delete del.dataset.armed; del.textContent = "Sil"; }, 3000); }
    };
    li.append(box, del); $("list").append(li);
  });
  const todays = byDate[today];
  $("topSub").textContent = todays ? "Bugün: " + typeLabel([...new Set(todays.flatMap(e => e.types))]) : "Bugün kayıt yok";
}

// ---------- EKLE ----------
const S = { day: 0, customDate: null, types: new Set(), program: null, extra: "Yok", runType: null, quality: null };
function press(group, btn) { group.querySelectorAll(".opt").forEach(b => b.setAttribute("aria-pressed", b === btn ? "true" : "false")); }
function chosenDate() { return S.day === "custom" ? S.customDate : ist(S.day); }

$("dayChips").addEventListener("click", e => {
  const b = e.target.closest(".opt"); if (!b) return;
  S.day = b.dataset.day === "custom" ? "custom" : +b.dataset.day; press($("dayChips"), b);
  if (S.day === "custom") $("customDate").max = ist(0);
  renderForm();
});
$("customDate").addEventListener("input", () => { const v = $("customDate").value; S.customDate = v && v <= ist(0) ? v : null; renderForm(); });
$("typeGrid").addEventListener("click", e => {
  const b = e.target.closest(".opt"); if (!b) return; const v = b.dataset.v;
  if (v === "dinlenme") S.types = S.types.has(v) ? new Set() : new Set([v]);
  else { S.types.delete("dinlenme"); S.types.has(v) ? S.types.delete(v) : S.types.add(v); }
  renderForm();
});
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
  if (!S.types.size) return false;
  if (S.types.has("gym") && !S.program) return false;
  if (S.types.has("kosu")) {
    if (!S.runType) return false; if (S.runType === "Kalite" && !S.quality) return false;
    if (!(routeMeters() > 0) || !(pickerSeconds() > 0)) return false;
  }
  return true;
}
function renderForm() {
  $("typeGrid").querySelectorAll(".opt").forEach(b => b.setAttribute("aria-pressed", S.types.has(b.dataset.v) ? "true" : "false"));
  $("customDate").hidden = S.day !== "custom";
  $("typeQ").textContent = S.day === 0 ? "Bugün ne spor yaptın?" : S.day === 1 ? "Dün ne spor yaptın?" : "O gün ne spor yaptın?";
  $("gymStep").hidden = !S.types.has("gym");
  $("runStep").hidden = !S.types.has("kosu");
  $("qualStep").hidden = S.runType !== "Kalite";
  $("noteStep").hidden = !S.types.size;
  if (!$("runStep").hidden && !$("v-kayit").hidden) initMap();
  calcRoute();
  $("save").disabled = !valid();
}
$("save").onclick = () => {
  if (!valid()) return;
  const t = [...S.types];
  const e = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), date: chosenDate(), types: t, note: $("note").value.trim(), savedAt: new Date().toISOString() };
  if (t.includes("gym")) { e.program = S.program; e.extra = S.extra; }
  if (t.includes("kosu")) {
    const km = routeMeters() / 1000, kg = parseFloat($("rKg").value) || 0;
    e.runType = S.runType; e.quality = S.runType === "Kalite" ? S.quality : null;
    e.km = Math.round(km * 100) / 100; e.seconds = pickerSeconds();
    e.kcal = kg > 0 ? Math.round(kg * km) : null; e.paceSec = Math.round(e.seconds / km);
    e.route = pts.map(p => [+p.lat.toFixed(6), +p.lng.toFixed(6)]);
  }
  entries.push(e);
  const ok = saveEntries();
  $("status").className = "status" + (ok ? "" : " err");
  $("status").textContent = ok ? trDate(e.date) + " kaydedildi." : "Kaydedilemedi: depolama dolu ya da kapalı.";
  if (ok) {
    if (t.includes("kosu")) { pts = []; drawRoute(); }
    resetForm();
    setTimeout(() => { $("status").textContent = ""; showTab("bugun"); }, 900);
  }
};
function resetForm() {
  S.types = new Set(); S.program = null; S.extra = "Yok"; S.runType = null; S.quality = null;
  document.querySelectorAll("[data-group] .opt").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === "Yok" ? "true" : "false"));
  $("note").value = ""; resetPickers();
  renderForm();
}

// ---------- Rota çizimi (Ekle > Koşu) ----------
let pts = store.get("st_route", []).map(p => L.latLng(p[0], p[1]));
let line, marks;
function initMap() {
  if (map) { setTimeout(() => map.invalidateSize(), 60); return; }
  map = L.map("map", { zoomControl: true }).setView([39.8913, 32.7830], 15);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
  line = L.polyline([], { color: "#1c1512", weight: 5, opacity: .9 }).addTo(map);
  marks = L.layerGroup().addTo(map);
  map.on("click", e => { pts.push(e.latlng); drawRoute(); });
  if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [30, 30] });
  drawRoute();
  setTimeout(() => map.invalidateSize(), 60);
}
function routeMeters() { let d = 0; for (let i = 1; i < pts.length; i++) d += pts[i - 1].distanceTo(pts[i]); return d; }
function drawRoute() {
  if (line) {
    line.setLatLngs(pts); marks.clearLayers();
    pts.forEach((p, i) => {
      const first = i === 0, last = i === pts.length - 1 && i > 0;
      L.circleMarker(p, { radius: first || last ? 8 : 4, color: "#1c1512", weight: 2, fillColor: first ? "#d98a64" : last ? "#1c1512" : "#f6ebe2", fillOpacity: 1 }).addTo(marks);
    });
  }
  store.set("st_route", pts.map(p => [p.lat, p.lng]));
  calcRoute();
  $("save").disabled = !valid();
}
function calcRoute() {
  const km = routeMeters() / 1000, sec = pickerSeconds(), kg = parseFloat($("rKg").value) || 0;
  $("rDist").textContent = fmtKm(km);
  $("rPace").textContent = km > 0 && sec > 0 ? fmtPace(sec / km) : "–";
  $("rKcal").textContent = km > 0 && kg > 0 ? Math.round(kg * km) : "–";
  $("rUndo").disabled = $("rClear").disabled = !pts.length; $("rLoop").disabled = pts.length < 2;
}
$("rUndo").onclick = () => { pts.pop(); drawRoute(); };
$("rLoop").onclick = () => { if (pts.length > 1) { pts.push(pts[0]); drawRoute(); } };
$("rClear").onclick = () => {
  const b = $("rClear");
  if (b.dataset.armed) { pts = []; drawRoute(); delete b.dataset.armed; b.textContent = "Temizle"; }
  else { b.dataset.armed = "1"; b.textContent = "Emin misin?"; setTimeout(() => { delete b.dataset.armed; b.textContent = "Temizle"; }, 3000); }
};
const savedKg = store.get("st_kg", null); if (savedKg) $("rKg").value = savedKg;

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
  removeGymEntry(sid) { const n = entries.length; entries = entries.filter(x => x.gymSession !== sid); if (entries.length !== n) { saveEntries(); renderToday(); } },
  addEntry(e) { entries.push(Object.assign({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), savedAt: new Date().toISOString() }, e)); saveEntries(); renderToday(); }
};

// iOS: sayfa çapında iki parmak / çift dokunma yakınlaştırmasını engelle (harita hariç)
["gesturestart", "gesturechange"].forEach(t => document.addEventListener(t, e => { if (!e.target.closest || !e.target.closest("#map")) e.preventDefault(); }, { passive: false }));

// ---------- Başlat ----------
$("version").textContent = "SportTrack sürüm " + VERSION;
const lastTab = store.get("st_tab", "bugun");
showTab(lastTab === "kosu" ? "kayit" : lastTab);
}
