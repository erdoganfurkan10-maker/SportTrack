// SportTrack® — uygulama mantığı. Veriler localStorage'da (sadece bu cihazda).
{
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const VERSION = "3.2";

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
  window.scrollTo(0, 0); showNav();
}
$("tabs").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return; if (b.id === "nub") { showNav(); return; }
  const t = b.dataset.tab, i = t === "bugun" ? 0 : t === "gym" ? 3 : (window.STWatch && window.STWatch.getMode() === "route" ? 2 : 1);
  if (typeof goPage === "function" && i !== pageIndex()) goPage(i); else showTab(t);
});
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
  if (e.program) p.push(e.program + (e.gymCount ? " · " + e.gymCount + " hareket" : ""));
  if (e.runType) p.push(e.runType + (e.quality ? " (" + e.quality + ")" : "") + (e.laps ? " · " + e.laps + " tur pist" : ""));
  if (e.km) p.push(fmtKm(e.km) + " km" + (e.seconds ? ", " + fmtDur(e.seconds) + ", " + fmtPace(e.paceSec || e.seconds / e.km) + "/km" : "") + (e.kcal ? ", " + e.kcal + " kcal" : ""));
  if (e.extra && e.extra !== "Yok") p.push(e.extra);
  if (e.note) p.push("“" + e.note + "”");
  return p.join(" · ") || (e.types.includes("dinlenme") ? "Spor yok, toparlanma günü" : "");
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
  $("list").innerHTML = sorted.length ? "" : `<li class="empty">Henüz kayıt yok. Koşu ya da Gym sekmesinden ilkini ekle.</li>`;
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
  if (!reduceMotion && oldEl) {
    const r = oldEl.getBoundingClientRect();
    ghost = oldEl.cloneNode(true);
    ghost.removeAttribute("id"); ghost.querySelectorAll("[id]").forEach(e => e.removeAttribute("id"));
    Object.assign(ghost.style, { position: "fixed", top: r.top + "px", left: r.left + "px", width: r.width + "px", margin: "0", zIndex: "50", pointerEvents: "none" });
    ghost.style.setProperty("--dx", (dir > 0 ? -40 : 40) + "px");
    ghost.classList.add("xfade-out"); ghost.hidden = false;
    document.body.appendChild(ghost);
  }
  if (!sameTab) showTab(tab);
  if (mode && window.STWatch) window.STWatch.setMode(mode);
  const newEl = pageEl(i, sameTab);
  if (!reduceMotion && newEl) {
    newEl.style.setProperty("--dx", (dir > 0 ? 40 : -40) + "px");
    newEl.classList.remove("xfade-in"); void newEl.offsetWidth; newEl.classList.add("xfade-in");
    setTimeout(() => newEl.classList.remove("xfade-in"), 450);
  }
  if (ghost) setTimeout(() => ghost.remove(), 420);
}
let sw = null;
const NO_SWIPE = "#map, .faces, .sheet, input, select, textarea, .leaflet-container, .tabs";
document.addEventListener("touchstart", e => {
  if (e.touches.length !== 1 || document.body.classList.contains("sheet-open") || (e.target.closest && e.target.closest(NO_SWIPE))) { sw = null; return; }
  const t = e.touches[0]; sw = { x: t.clientX, y: t.clientY, t: Date.now() };
}, { passive: true });
document.addEventListener("touchend", e => {
  if (!sw) return;
  const t = e.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y, dt = Date.now() - sw.t; sw = null;
  if (dt > 700 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
  const i = pageIndex(); goPage(dx < 0 ? i + 1 : i - 1, dx < 0 ? 1 : -1);
}, { passive: true });

// ---------- Başlat ----------
$("version").textContent = "SportTrack sürüm " + VERSION;
// Gerçek uygulama gibi: her açılışta Özet'ten başla, kısa açılış ekranı göster
showTab("bugun");
setTimeout(() => { const sp = $("splash"); sp.classList.add("hide"); setTimeout(() => sp.remove(), 450); }, 850);
}
