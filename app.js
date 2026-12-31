// Cyber Incident Tracker — loads everything from data.json in the perthpulse/cybertracker repo.
// Shows a rolling 12 months by default, or one calendar year; nothing here is tied to a particular year.
const DATA_URL = "https://raw.githubusercontent.com/perthpulse/cybertracker/main/data.json";
const LAND_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2/land-110m.json";

const $ = (id) => document.getElementById(id);
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const SEV_ORDER = { Critical: 0, High: 1, Medium: 2, Low: 3 };
const SEV_CLASS = { Critical: "crit", High: "high", Medium: "med", Low: "low" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Approximate centre points [lon, lat] used to place map markers.
const COORDS = {
  "United States": [-98.4, 39.5], "Canada": [-106, 56], "Mexico": [-102.5, 23.6], "Brazil": [-52.9, -10.8],
  "Argentina": [-63.6, -38], "Chile": [-71.5, -35.7], "Colombia": [-74, 4.6], "Peru": [-75, -9.2],
  "United Kingdom": [-2.5, 54], "Ireland": [-8.2, 53.4], "France": [2.2, 46.6], "Germany": [10.4, 51.2],
  "Netherlands": [5.3, 52.2], "Belgium": [4.6, 50.6], "Luxembourg": [6.1, 49.8], "Switzerland": [8.2, 46.8],
  "Austria": [14.5, 47.5], "Spain": [-3.7, 40.4], "Portugal": [-8.2, 39.4], "Italy": [12.6, 42.8],
  "Greece": [21.8, 39.1], "Poland": [19.4, 52], "Czechia": [15.5, 49.8], "Slovakia": [19.7, 48.7],
  "Hungary": [19.5, 47.2], "Romania": [25, 45.9], "Bulgaria": [25.5, 42.7], "Serbia": [21, 44],
  "Croatia": [15.2, 45.1], "Slovenia": [14.9, 46.1], "Denmark": [10, 56], "Norway": [8.5, 61],
  "Sweden": [15, 62], "Finland": [26, 64], "Iceland": [-18.6, 64.9], "Estonia": [25, 58.6],
  "Latvia": [24.6, 56.9], "Lithuania": [23.9, 55.2], "Ukraine": [32, 49], "Russia": [90, 60],
  "Turkey": [35, 39], "Israel": [35, 31], "Iran": [53, 32], "Saudi Arabia": [45, 24],
  "United Arab Emirates": [54, 24], "Qatar": [51.2, 25.3], "Egypt": [30.8, 26.8], "Nigeria": [8.7, 9],
  "Kenya": [38, 0], "South Africa": [22.9, -30.6], "India": [78, 21], "Pakistan": [70, 30],
  "Bangladesh": [90.4, 23.7], "China": [104.2, 35.9], "Hong Kong": [114.2, 22.3], "Taiwan": [121, 23.7],
  "Japan": [138.3, 36.2], "South Korea": [127.9, 36.5], "Singapore": [103.8, 1.35], "Malaysia": [102, 4.2],
  "Thailand": [101, 15.9], "Vietnam": [108, 14], "Philippines": [121.8, 12.9], "Indonesia": [118, -2.5],
  "Australia": [133.8, -25.3], "New Zealand": [174, -41], "Kazakhstan": [67, 48],
};

// ---------- helpers ----------
const fmtNum = (n) => n.toLocaleString("en-AU", { maximumFractionDigits: 1 });
const fmtMillions = (m) => (m >= 1000 ? fmtNum(m / 1000) + "B" : fmtNum(m) + "M");
const monthLabel = (ym) => MONTHS[Number(ym.split("-")[1]) - 1];
const monthYear = (ym) => `${monthLabel(ym)} ${ym.slice(0, 4)}`;

// The visitor's own date, as YYYY-MM-DD.
const localISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const currentYear = () => Number(localISO().slice(0, 4));

// Dates in the current year leave the year off ("2 Jan"); other years show it ("28 Dec 2026").
function dateLabel(iso, approx, alwaysYear = false) {
  const [y, m, d] = iso.split("-");
  if (approx) return `~${MONTHS[Number(m) - 1]} ${y}`;
  return `${Number(d)} ${MONTHS[Number(m) - 1]}` + (alwaysYear || Number(y) !== currentYear() ? ` ${y}` : "");
}

// ---------- time range: rolling 12 months (default) or a calendar year ----------
let RANGE = "12m";
// First day of the rolling 12 months. Incidents before this are culled from data.json.
function windowStart(today = localISO()) {
  const d = new Date(today + "T00:00:00Z");
  d.setUTCFullYear(d.getUTCFullYear() - 1);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
function rangeInfo() {
  const today = localISO();
  if (RANGE === "12m") {
    const from = windowStart(today);
    // no upper limit, so an incident dated "tomorrow" in another time zone still shows
    return { key: "12m", from, to: "9999-12-31", text: "in the past 12 months", today };
  }
  const y = Number(RANGE);
  return { key: RANGE, year: y, from: `${y}-01-01`, to: `${y}-12-31`, text: `in ${y}`, today };
}
const inRange = (r, R) => r.date >= R.from && r.date <= R.to;
const rangeRows = (rows, R = rangeInfo()) => rows.filter((r) => inRange(r, R));
const viewRows = () => rangeRows(DATA.incidents);
// Years to offer: every year in the data, plus the current year even before it has incidents.
function rangeYears() {
  const ys = new Set(DATA.incidents.map((r) => Number(r.date.slice(0, 4))));
  ys.add(currentYear());
  return [...ys].sort((a, b) => b - a);
}
// The months a chart should show for the current range, oldest first.
function rangeMonths(R, rows) {
  const dataMonths = rows.map((r) => r.month).sort();
  let start, end;
  if (R.key === "12m") {
    start = R.from.slice(0, 7);
    end = R.today.slice(0, 7);
  } else {
    const isCurrent = R.year === currentYear();
    const ws = windowStart(R.today);
    start = isCurrent ? `${R.year}-01` : (ws > `${R.year}-01-01` ? ws.slice(0, 7) : `${R.year}-01`);
    end = isCurrent ? R.today.slice(0, 7) : (dataMonths.at(-1) || `${R.year}-12`);
  }
  if (dataMonths.length && dataMonths.at(-1) > end) end = dataMonths.at(-1);
  const out = [];
  let [y, m] = start.split("-").map(Number);
  const [ey, em] = end.split("-").map(Number);
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : null);
function el(tag, attrs = {}, text) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}
const SVGNS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs = {}) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}
const byNewest = (a, b) => (a.date === b.date ? b.id.localeCompare(a.id) : b.date.localeCompare(a.date));
const daysAgo = (iso) => (Date.now() - Date.parse(iso + "T00:00:00Z")) / 86400000;

// ---------- tooltip ----------
const tip = $("tip");
function showTip(evt, nodes) {
  tip.textContent = "";
  nodes.forEach((n) => tip.appendChild(n));
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  const x = evt.clientX ?? evt.target.getBoundingClientRect().left;
  const y = evt.clientY ?? evt.target.getBoundingClientRect().top;
  tip.style.left = Math.max(8, Math.min(x + 14, window.innerWidth - r.width - 8)) + "px";
  tip.style.top = Math.max(8, Math.min(y + 14, window.innerHeight - r.height - 8)) + "px";
}
const hideTip = () => (tip.hidden = true);
function tipLines(title, lines) {
  const out = [el("b", {}, title)];
  lines.forEach((l) => { out.push(el("br")); out.push(document.createTextNode(l)); });
  return out;
}

// ---------- state ----------
let DATA = null;
let LAND = null;
let firstMapDraw = true;
let sortKey = "date", sortAsc = false;
const PAGE = 40;
let shown = PAGE;

// live refresh
const CHECK_MS = 60 * 60 * 1000;   // re-check data.json every hour
let lastText = null;          // raw text of the last data.json we drew
let MODIFIED = null;          // when data.json was last changed on GitHub (its latest commit)
let nextCheckAt = 0;
let checkFailed = false;
let NEW_IDS = new Set();      // incidents that appeared in the latest refresh
let CHANGED_IDS = new Set();  // incidents whose details changed in the latest refresh
let alertTimer = null;
const BASE_TITLE_TEXT = "Cyber Incident Tracker";
const baseTitle = () => `${BASE_TITLE_TEXT} ${currentYear()}`;

// ---------- clocks ----------
// The first clock shows the visitor's own local time, labelled with their time-zone city.
const LOCAL_TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { return ""; } })();
function localZoneLabel() {
  // Some browsers still report old zone names; show the current city names instead.
  const RENAMED = { Calcutta: "Kolkata", Saigon: "Ho Chi Minh", Rangoon: "Yangon", Katmandu: "Kathmandu", Kiev: "Kyiv", Godthab: "Nuuk", Ulan_Bator: "Ulaanbaatar" };
  let city = LOCAL_TZ.includes("/") ? LOCAL_TZ.split("/").pop() : "";
  city = (RENAMED[city] || city).replace(/_/g, " ");
  if (city && LOCAL_TZ !== "Etc/UTC" && !LOCAL_TZ.startsWith("Etc/")) return city;
  try {
    return new Intl.DateTimeFormat("en-AU", { timeZoneName: "short" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName").value;
  } catch (e) { return "Local"; }
}
let lastDay = null;
function tickClocks() {
  const now = new Date();
  // When the visitor's date changes (midnight, or New Year), redraw for the new date and year.
  const today = localISO();
  if (lastDay && today !== lastDay && DATA) drawAll(null, true);
  lastDay = today;
  const opts = { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false };
  $("clk-local").textContent = now.toLocaleTimeString("en-AU", opts);
  $("clk-utc").textContent = now.toLocaleTimeString("en-AU", { ...opts, timeZone: "UTC" });
}

// ---------- threat level ----------
function renderThreat(rows) {
  // Driven by how serious the past week's incidents were, not how many were logged.
  // Medium and low incidents never raise the level; they only count toward "Guarded".
  const recent = rows.filter((r) => !r.approx_date && daysAgo(r.date) <= 7);
  const crit = recent.filter((r) => r.severity === "Critical");
  const high = recent.filter((r) => r.severity === "High").length;
  const physical = crit.some((r) => ["Destructive / wiper", "Infrastructure (OT) tampering"].includes(r.attack_type));
  const C = crit.length;
  let level, word;
  if (C >= 4 || (C >= 1 && physical)) { level = 1; word = "Severe"; }
  else if (C >= 2 || (C === 1 && high >= 10)) { level = 2; word = "High"; }
  else if (C === 1 || high >= 5) { level = 3; word = "Elevated"; }
  else if (high >= 1 || recent.length) { level = 4; word = "Guarded"; }
  else { level = 5; word = "Low"; }

  document.querySelectorAll("#threat-scale span").forEach((s) => s.classList.toggle("on", Number(s.dataset.l) === level));
  const w = $("threat-word");
  w.textContent = `Level ${level} · ${word}`;
  w.style.color = level <= 2 ? "var(--alarm)" : level === 3 ? "var(--amber)" : "var(--ice)";
  let why = $("threat-why");
  if (!why) { why = el("div", { class: "threat-why", id: "threat-why" }); w.after(why); }
  why.textContent = `${C} critical, ${high} high in the past 7 days` + (physical ? " · incl. physical-impact attack" : "");
  w.title = "Severe: 4+ critical, or a critical attack with physical impact (wiper or industrial control tampering). " +
    "High: 2+ critical, or 1 critical and 10+ high. Elevated: 1 critical or 5+ high. Guarded: any other incidents. Low: none.";
}

// ---------- readouts (count up once on load) ----------
function countUp(node, target, fmt, delay = 0, from = 0, instant = false) {
  if (node._anim) cancelAnimationFrame(node._anim);
  if (REDUCED || instant) { node.textContent = fmt(target); return; }
  const dur = 1400, t0 = performance.now() + delay;
  const step = (t) => {
    const p = Math.min(1, Math.max(0, (t - t0) / dur));
    node.textContent = fmt(from + (target - from) * (1 - Math.pow(1 - p, 3)));
    if (p < 1) node._anim = requestAnimationFrame(step);
  };
  node._anim = requestAnimationFrame(step);
}
function totals(rows) {
  return {
    total: rows.length,
    crit: rows.filter((r) => r.severity === "Critical").length,
    records: rows.reduce((s, r) => s + (r.records_m || 0), 0),
    loss: rows.reduce((s, r) => s + (r.loss_usd_m || 0), 0),
  };
}
function renderReadouts(rows, prev, instant = false) {
  const now = totals(rows);
  const from = prev || { total: 0, crit: 0, records: 0, loss: 0 };
  const crit = now.crit;
  const delay = prev ? 0 : 1;
  countUp($("k-total"), now.total, (v) => Math.round(v), 200 * delay, from.total, instant);
  countUp($("k-critical"), now.crit, (v) => Math.round(v), 350 * delay, from.crit, instant);
  countUp($("k-records"), now.records, (v) => fmtMillions(v), 500 * delay, from.records, instant);
  countUp($("k-loss"), now.loss, (v) => "$" + fmtMillions(v), 650 * delay, from.loss, instant);
  if (prev) {
    [["k-total", "total"], ["k-critical", "crit"], ["k-records", "records"], ["k-loss", "loss"]].forEach(([id, k]) => {
      if (Math.abs(now[k] - prev[k]) > 1e-9) flash($(id).closest(".readout"));
    });
  }
  const R = rangeInfo();
  const dates = rows.map((r) => r.date).sort();
  let d0, d1;
  if (R.key === "12m") { d0 = R.from; d1 = R.today; }
  else if (R.year === currentYear()) { d0 = `${R.year}-01-01`; d1 = R.today; }
  else { const ws = windowStart(R.today); d0 = ws > R.from ? ws : R.from; d1 = R.to; }
  const sameYear = d0.slice(0, 4) === d1.slice(0, 4);
  const short = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
  $("k-range").textContent = sameYear ? `${short(d0)} – ${short(d1)} ${d1.slice(0, 4)}` : `${short(d0)} ${d0.slice(0, 4)} – ${short(d1)} ${d1.slice(0, 4)}`;
  $("k-critical-s").textContent = rows.length ? `${Math.round((crit / rows.length) * 100)}% of these incidents` : "no incidents yet";
  $("k-loss").title = "US dollars";
}

// ---------- map ----------
async function loadLand() {
  try {
    const topo = await (await fetch(LAND_URL)).json();
    LAND = topojson.feature(topo, topo.objects.land);
  } catch (e) {
    LAND = null;
  }
}

function groupByCountry(rows) {
  const g = new Map();
  rows.forEach((r) => {
    if (!COORDS[r.country]) return;
    if (!g.has(r.country)) g.set(r.country, []);
    g.get(r.country).push(r);
  });
  return [...g.entries()].map(([country, list]) => {
    list.sort(byNewest);
    const worst = list.reduce((w, r) => (SEV_ORDER[r.severity] < SEV_ORDER[w] ? r.severity : w), "Low");
    return { country, list, worst, recent: list.some((r) => daysAgo(r.date) <= 7), first: list.at(-1).date };
  });
}

// ---------- map ----------
// The map is drawn for the current zoom view (VIEW). While a zoom or drag is in progress the
// already-drawn layer is simply scaled/moved; once it settles, the land dots and grid are redrawn
// crisply for the new view. Markers stay the same size on screen, so clusters spread apart.
const MAX_ZOOM = 8;
let VIEW = { k: 1, x: 0, y: 0 };
let MAP = null;
let redrawTimer = null;

function viewProjection(v) {
  const [tx, ty] = MAP.proj0.translate();
  return d3.geoNaturalEarth1().scale(MAP.proj0.scale() * v.k).translate([tx * v.k + v.x, ty * v.k + v.y]);
}

function drawBase() {
  if (!MAP) return;
  const { W, H } = MAP;
  const proj = viewProjection(VIEW);
  const path = d3.geoPath(proj);
  MAP.grat.setAttribute("d", path(d3.geoGraticule10()));
  MAP.sphere.setAttribute("d", path({ type: "Sphere" }));
  if (LAND) {
    // dot-matrix land: rasterise land offscreen, then sample on a fixed screen-pixel grid
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    d3.geoPath(proj, ctx)(LAND);
    ctx.fill();
    const px = ctx.getImageData(0, 0, W, H).data;
    const gap = Math.max(5, Math.round(W / 150));
    const rr = Math.max(1, gap * 0.28);
    // keep the grid locked to the map as it pans, so dots don't shimmer
    const ox = (((VIEW.x % gap) + gap) % gap), oy = (((VIEW.y % gap) + gap) % gap);
    let d = "";
    for (let y = oy + gap / 2; y < H; y += gap) {
      for (let x = ox + gap / 2; x < W; x += gap) {
        if (px[(Math.floor(y) * W + Math.floor(x)) * 4 + 3] > 128) {
          d += `M${(x - rr).toFixed(1)} ${y.toFixed(1)}a${rr} ${rr} 0 1 0 ${2 * rr} 0a${rr} ${rr} 0 1 0 ${-2 * rr} 0`;
        }
      }
    }
    MAP.land.setAttribute("d", d);
  }
  MAP.drawn = { ...VIEW };
  MAP.layer.removeAttribute("transform");
}

function clampView() {
  const { W, H } = MAP;
  VIEW.k = Math.min(MAX_ZOOM, Math.max(1, VIEW.k));
  VIEW.x = Math.min(0, Math.max(W - W * VIEW.k, VIEW.x));
  VIEW.y = Math.min(0, Math.max(H - H * VIEW.k, VIEW.y));
}

function applyView(redraw = "later") {
  if (!MAP) return;
  const { k, x, y } = VIEW, d = MAP.drawn;
  const r = k / d.k;
  MAP.layer.setAttribute("transform", `translate(${(x - r * d.x).toFixed(2)},${(y - r * d.y).toFixed(2)}) scale(${r.toFixed(4)})`);
  MAP.pins.forEach((p) => p.node.setAttribute("transform", `translate(${(x + k * p.bx).toFixed(1)},${(y + k * p.by).toFixed(1)})`));
  const zoomed = k > 1.001;
  $("map").classList.toggle("zoomed", zoomed);
  $("zoom-level").textContent = zoomed ? `${k.toFixed(1)}×` : "";
  $("zoom-in").disabled = k >= MAX_ZOOM - 0.001;
  $("zoom-out").disabled = !zoomed;
  $("zoom-reset").hidden = !zoomed;
  clearTimeout(redrawTimer);
  if (redraw === "now") drawBase();
  else if (redraw === "later") redrawTimer = setTimeout(drawBase, 160);
}

function zoomAt(px, py, factor) {
  if (!MAP) return;
  const k = Math.min(MAX_ZOOM, Math.max(1, VIEW.k * factor));
  const r = k / VIEW.k;
  VIEW = { k, x: px - (px - VIEW.x) * r, y: py - (py - VIEW.y) * r };
  clampView();
  applyView();
}

function resetZoom() {
  VIEW = { k: 1, x: 0, y: 0 };
  applyView("now");
}

function setupMapZoom() {
  const box = $("map");
  const local = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  // Mouse wheel and trackpad pinch. At full size, scrolling out is left to the page.
  box.addEventListener("wheel", (e) => {
    if (!MAP) return;
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    const f = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0022));
    if ((f > 1 && VIEW.k >= MAX_ZOOM) || (f < 1 && VIEW.k <= 1)) return;
    e.preventDefault();
    hideTip();
    zoomAt(...local(e), f);
  }, { passive: false });

  // Double-click (or double-tap) empty map to zoom in; at maximum zoom it resets.
  box.addEventListener("dblclick", (e) => {
    if (e.target.closest(".pin, .map-zoom")) return;
    e.preventDefault();
    if (VIEW.k >= MAX_ZOOM - 0.001) resetZoom();
    else zoomAt(...local(e), 2);
  });

  // Drag to move (when zoomed in) and two-finger pinch to zoom.
  const pts = new Map();
  let start = null, dragging = false, pinch = null, suppressClick = false;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

  box.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target.closest(".map-zoom")) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { start = { x: e.clientX, y: e.clientY, vx: VIEW.x, vy: VIEW.y }; dragging = false; }
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: dist(a, b) || 1, mid: mid(a, b) };
      dragging = true;
      hideTip();
      try { [...pts.keys()].forEach((id) => box.setPointerCapture(id)); } catch (err) { /* ignore */ }
    }
  });
  box.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId) || !MAP) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const m = mid(a, b), nd = dist(a, b) || 1;
      const r = box.getBoundingClientRect();
      zoomAt(m.x - r.left, m.y - r.top, nd / pinch.d);
      VIEW.x += m.x - pinch.mid.x;
      VIEW.y += m.y - pinch.mid.y;
      clampView();
      applyView();
      pinch = { d: nd, mid: m };
      return;
    }
    if (!start || VIEW.k <= 1.001) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!dragging) {
      if (Math.hypot(dx, dy) < 5) return;
      dragging = true;
      hideTip();
      box.classList.add("dragging");
      try { box.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    VIEW.x = start.vx + dx;
    VIEW.y = start.vy + dy;
    clampView();
    applyView();
  });
  const end = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (pts.size === 1) {
      const p = [...pts.values()][0];
      start = { x: p.x, y: p.y, vx: VIEW.x, vy: VIEW.y };
    } else if (pts.size === 0) {
      if (dragging) { suppressClick = true; setTimeout(() => (suppressClick = false), 60); }
      dragging = false;
      start = null;
      box.classList.remove("dragging");
    }
  };
  box.addEventListener("pointerup", end);
  box.addEventListener("pointercancel", end);
  // A drag that ends on a marker shouldn't count as selecting it.
  box.addEventListener("click", (e) => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);

  const centre = () => [MAP.W / 2, MAP.H / 2];
  $("zoom-in").addEventListener("click", () => MAP && zoomAt(...centre(), 1.6));
  $("zoom-out").addEventListener("click", () => MAP && zoomAt(...centre(), 1 / 1.6));
  $("zoom-reset").addEventListener("click", resetZoom);
}

function renderMap() {
  const box = $("map");
  const W = box.clientWidth, H = box.clientHeight;
  if (!W || !H || typeof d3 === "undefined" || !d3.geoNaturalEarth1) return;
  box.querySelectorAll("svg").forEach((n) => n.remove());

  // Keep the zoomed view across redraws (filters, data refresh); scale it on resize.
  if (MAP && (MAP.W !== W || MAP.H !== H)) {
    VIEW.x *= W / MAP.W;
    VIEW.y *= H / MAP.H;
  }
  const sphere = { type: "Sphere" };
  const proj0 = d3.geoNaturalEarth1().fitExtent([[6, 6], [W - 6, H - 6]], sphere);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "World map with incident markers" });
  const layer = svgEl("g", { class: "map-layer" });
  const grat = svgEl("path", { class: "grat" });
  const sph = svgEl("path", { class: "grat edge" });
  const land = svgEl("path", { class: "land" });
  layer.append(grat, sph, land);
  const pinLayer = svgEl("g", { class: "pins" });
  svg.append(layer, pinLayer);
  MAP = { W, H, proj0, svg, layer, grat, sphere: sph, land, pins: [], drawn: { ...VIEW } };
  clampView();

  // markers
  const groups = groupByCountry(viewRows()).sort((a, b) => b.list.length - a.list.length);
  const scale = Math.max(0.45, Math.min(1.6, W / 900));
  const order = [...groups].sort((a, b) => a.first.localeCompare(b.first));
  const active = $("f-country").value;
  groups.forEach((g) => {
    const [bx, by] = proj0(COORDS[g.country]);
    const r = (4 + Math.sqrt(g.list.length) * 2.6) * scale;
    const pin = svgEl("g", {
      class: `pin ${SEV_CLASS[g.worst]}${g.country === active ? " active" : ""}`,
      tabindex: "0", role: "button",
      "aria-label": `${g.country}: ${g.list.length} incident${g.list.length > 1 ? "s" : ""}. Show in case files.`,
    });
    const body = svgEl("g", { class: "pin-body" });
    const fresh = g.list.filter((x) => NEW_IDS.has(x.id) || CHANGED_IDS.has(x.id));
    if (fresh.length) {
      pin.classList.add("fresh");
      if (!REDUCED) body.appendChild(svgEl("circle", { class: "alert-ring", r: r + 2 }));
    }
    if (g.recent && !REDUCED) body.appendChild(svgEl("circle", { class: "ring", r }));
    body.appendChild(svgEl("circle", { class: "core", r }));
    if (g.list.length > 1 && r >= 9) {
      const t = svgEl("text", { class: "count" });
      t.textContent = g.list.length;
      body.appendChild(t);
    }
    pin.appendChild(body);
    const counts = ["Critical", "High", "Medium", "Low"].map((s) => [s, g.list.filter((r) => r.severity === s).length]).filter(([, n]) => n);
    const lines = [
      `${g.list.length} incident${g.list.length > 1 ? "s" : ""}: ` + counts.map(([s, n]) => `${n} ${s.toLowerCase()}`).join(", "),
      `Latest: ${g.list[0].victim} (${dateLabel(g.list[0].date, g.list[0].approx_date)})`,
    ];
    if (fresh.length) lines.push(`New or updated in the last refresh: ${fresh.map((x) => x.victim).join(", ")}`);
    pin.addEventListener("mousemove", (e) => { if (!box.classList.contains("dragging")) showTip(e, tipLines(g.country, lines)); });
    pin.addEventListener("mouseleave", hideTip);
    pin.addEventListener("focus", (e) => showTip(e, tipLines(g.country, lines)));
    pin.addEventListener("blur", hideTip);
    const go = () => { hideTip(); setCountry(g.country); };
    pin.addEventListener("click", go);
    pin.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    if (firstMapDraw && !REDUCED) {
      const i = order.indexOf(g);
      body.animate([{ opacity: 0, transform: "scale(2.4)" }, { opacity: 1, transform: "scale(1)" }],
        { duration: 420, delay: 500 + i * (1500 / order.length), easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
    }
    pinLayer.appendChild(pin);
    MAP.pins.push({ node: pin, bx, by });
  });
  box.prepend(svg);
  firstMapDraw = false;
  drawBase();
  applyView("none");

  const global = viewRows().filter((r) => !COORDS[r.country]).length;
  const mg = $("map-global");
  mg.textContent = "";
  mg.appendChild(el("b", {}, String(global)));
  mg.appendChild(document.createTextNode("worldwide or multi-country"));
}

function setCountry(country) {
  $("f-country").value = country;
  shown = PAGE;
  renderTable();
  renderMap();
  $("cases").scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "start" });
}

// ---------- intercepts + ticker ----------
function renderIntercepts(rows) {
  const list = $("intercepts");
  list.textContent = "";
  const latest = [...rows].sort(byNewest).slice(0, 14);
  let prevYear = currentYear();
  if (!latest.length) list.appendChild(el("li", { class: "intercept dim" }, `No incidents recorded ${rangeInfo().text} yet.`));
  latest.forEach((r) => {
    const yr = Number(r.date.slice(0, 4));
    if (yr !== prevYear) { list.appendChild(el("li", { class: "year-cut-item", "aria-label": `Incidents from ${yr}` }, String(yr))); prevYear = yr; }
    const li = el("li", { class: "intercept" });
    const top = el("div", { class: "intercept-top" });
    const tagged = freshTag(r);
    const left = el("span");
    if (tagged) { li.classList.add("fresh"); left.appendChild(tagged); }
    left.appendChild(el("span", { class: "lvl " + r.severity }, r.severity));
    top.appendChild(left);
    top.appendChild(el("span", {}, `${dateLabel(r.date, r.approx_date)} · ${r.country}`));
    li.appendChild(top);
    li.appendChild(el("div", { class: "intercept-victim" }, r.victim));
    li.appendChild(el("p", { class: "intercept-sum" }, r.summary));
    list.appendChild(li);
  });
  const nNew = rows.filter((r) => NEW_IDS.has(r.id)).length;
  $("intercept-count").textContent = nNew ? `${nNew} new · newest ${latest.length}` : `newest ${latest.length}`;
  $("intercept-count").classList.toggle("hot", nNew > 0);

  const track = $("ticker");
  track.textContent = "";
  const items = [...rows].sort(byNewest).slice(0, 30);
  for (let pass = 0; pass < 2; pass++) {
    items.forEach((r) => {
      const s = el("span", { class: "ticker-item" });
      const tg = freshTag(r);
      if (tg) s.appendChild(tg);
      s.appendChild(el("span", { class: "lvl " + r.severity }, r.severity));
      s.appendChild(el("b", {}, r.victim));
      s.appendChild(document.createTextNode(` · ${r.attack_type.toLowerCase()} · ${r.country}`));
      track.appendChild(s);
    });
  }
}

// ---------- charts ----------
// Draws the year boundaries on a chart: a dashed line where a new year starts, and the year
// under the first month of each year.
function yearMarks(svg, months, xOf, H, pb, edgeX) {
  months.forEach((m, i) => {
    const first = i === 0, newYear = m.endsWith("-01") && i > 0;
    if (first || newYear) {
      const lab = svgEl("text", { class: "year-lab", x: xOf(i), y: H - 6, "text-anchor": first && !newYear ? "start" : "middle" });
      if (first) lab.setAttribute("x", Math.max(2, xOf(i) - 10));
      lab.textContent = m.slice(0, 4);
      svg.appendChild(lab);
    }
    if (newYear) {
      const x = edgeX(i);
      svg.appendChild(svgEl("line", { class: "year-cut", x1: x, x2: x, y1: 4, y2: H - pb + 4 }));
    }
  });
}

function monthsChart() {
  const box = $("c-months");
  box.textContent = "";
  const W = Math.max(box.clientWidth, 280), H = 226, pb = 36, pt = 16;
  const R = rangeInfo();
  const rows = viewRows();
  const months = rangeMonths(R, rows);
  const byMonth = {};
  months.forEach((m) => (byMonth[m] = { Critical: 0, High: 0, Medium: 0, Low: 0, total: 0 }));
  rows.forEach((r) => {
    if (!byMonth[r.month]) return;
    byMonth[r.month][r.severity]++;
    byMonth[r.month].total++;
  });
  const max = Math.max(1, ...months.map((m) => byMonth[m].total));
  const bw = W / months.length;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}` });
  svg.appendChild(svgEl("line", { class: "axis", x1: 0, x2: W, y1: H - pb + 0.5, y2: H - pb + 0.5 }));
  months.forEach((m, i) => {
    const d = byMonth[m];
    const g = svgEl("g", { class: "bar-g" });
    let y = H - pb;
    ["Low", "Medium", "High", "Critical"].forEach((s) => {
      const h = ((H - pb - pt) * d[s]) / max;
      if (!h) return;
      y -= h;
      g.appendChild(svgEl("rect", { class: "seg-" + s, x: i * bw + bw * 0.18, y, width: bw * 0.64, height: h }));
    });
    const v = svgEl("text", { class: "val", x: i * bw + bw / 2, y: y - 4, "text-anchor": "middle" });
    v.textContent = d.total;
    g.appendChild(v);
    const l = svgEl("text", { x: i * bw + bw / 2, y: H - pb + 14, "text-anchor": "middle" });
    l.textContent = monthLabel(m);
    g.appendChild(l);
    g.appendChild(svgEl("rect", { class: "hit", x: i * bw, y: 0, width: bw, height: H - pb }));
    const partial = i === 0 && R.key === "12m" && R.from.slice(8) !== "01" ? ` (from ${dateLabel(R.from, false, true)})` : "";
    g.addEventListener("mousemove", (e) => showTip(e, tipLines(monthYear(m) + partial, [`${d.total} incidents`, `${d.Critical} critical, ${d.High} high, ${d.Medium} medium, ${d.Low} low`])));
    g.addEventListener("mouseleave", hideTip);
    svg.appendChild(g);
  });
  yearMarks(svg, months, (i) => i * bw + bw / 2, H, pb, (i) => i * bw);
  box.appendChild(svg);
}

function ransomChart() {
  const box = $("c-ransom");
  box.textContent = "";
  const R = rangeInfo();
  const startMonth = R.from.slice(0, 7), endMonth = R.to.slice(0, 7);
  const rows = DATA.ransomware_monthly.filter((r) => r.month >= startMonth && r.month <= endMonth).sort((a, b) => a.month.localeCompare(b.month));
  if (!rows.length) {
    box.appendChild(el("p", { class: "dim" }, `No monthly ransomware figures ${R.text} yet.`));
    return;
  }
  const W = Math.max(box.clientWidth, 280), H = 226, pb = 36, pt = 20, px = 14;
  const max = Math.max(...rows.map((r) => r.attacks)) * 1.1;
  const step = (W - 2 * px) / Math.max(1, rows.length - 1);
  const pts = rows.map((r, i) => [px + i * step, H - pb - ((H - pb - pt) * r.attacks) / max]);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}` });
  const defs = svgEl("defs");
  const grad = svgEl("linearGradient", { id: "ransomGlow", x1: 0, x2: 0, y1: 0, y2: 1 });
  grad.appendChild(svgEl("stop", { offset: "0", "stop-color": "#ff3b30", "stop-opacity": "0.35" }));
  grad.appendChild(svgEl("stop", { offset: "1", "stop-color": "#ff3b30", "stop-opacity": "0" }));
  defs.appendChild(grad);
  svg.appendChild(defs);
  svg.appendChild(svgEl("line", { class: "axis", x1: 0, x2: W, y1: H - pb + 0.5, y2: H - pb + 0.5 }));
  const line = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("");
  svg.appendChild(svgEl("path", { class: "area", d: `${line}L${pts.at(-1)[0]} ${H - pb}L${pts[0][0]} ${H - pb}Z` }));
  svg.appendChild(svgEl("path", { class: "line", d: line }));
  rows.forEach((r, i) => {
    const [x, y] = pts[i];
    const l = svgEl("text", { x, y: H - pb + 14, "text-anchor": "middle" });
    l.textContent = monthLabel(r.month);
    svg.appendChild(l);
    svg.appendChild(svgEl("circle", { class: "dot", cx: x, cy: y, r: 3.5 }));
    if (i === rows.length - 1 || r.attacks === Math.max(...rows.map((q) => q.attacks))) {
      const v = svgEl("text", { class: "val", x, y: y - 9, "text-anchor": "middle" });
      v.textContent = fmtNum(r.attacks);
      svg.appendChild(v);
    }
    const hit = svgEl("rect", { class: "hit", x: x - step / 2, y: 0, width: step, height: H });
    hit.addEventListener("mousemove", (e) => showTip(e, tipLines(monthYear(r.month), [`${fmtNum(r.attacks)} claimed attacks`, r.cited_in || ""])));
    hit.addEventListener("mouseleave", hideTip);
    svg.appendChild(hit);
  });
  yearMarks(svg, rows.map((r) => r.month), (i) => pts[i][0], H, pb, (i) => (pts[i - 1][0] + pts[i][0]) / 2);
  box.appendChild(svg);
}

function hbarChart(id, items, red, unit) {
  const box = $(id);
  box.textContent = "";
  const W = Math.max(box.clientWidth, 260), row = 22, labelW = Math.min(150, W * 0.4);
  const H = items.length * row + 4;
  const max = Math.max(1, ...items.map((d) => d.value));
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}` });
  items.forEach((d, i) => {
    const y = i * row + 2, w = ((W - labelW - 40) * d.value) / max;
    const g = svgEl("g", { class: "bar-g" });
    const l = svgEl("text", { x: labelW - 8, y: y + 14, "text-anchor": "end" });
    l.textContent = d.label;
    g.appendChild(l);
    g.appendChild(svgEl("rect", { class: "hbar" + (red ? " red" : ""), x: labelW, y: y + 4, width: Math.max(w, 1), height: row - 9 }));
    const v = svgEl("text", { class: "val", x: labelW + w + 6, y: y + 14 });
    v.textContent = fmtNum(d.value);
    g.appendChild(v);
    g.addEventListener("mousemove", (e) => showTip(e, tipLines(d.label, [`${fmtNum(d.value)} ${unit}`])));
    g.addEventListener("mouseleave", hideTip);
    svg.appendChild(g);
  });
  box.appendChild(svg);
}

function renderCharts() {
  monthsChart();
  ransomChart();
  const bySector = {};
  viewRows().forEach((r) => (bySector[r.sector] = (bySector[r.sector] || 0) + 1));
  hbarChart("c-sector", Object.entries(bySector).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value })), false, "incidents");
  hbarChart("c-groups", [...DATA.ransomware_groups].sort((a, b) => b.claims - a.claims).map((g) => ({ label: g.group, value: g.claims })), true, "victims claimed");
}

// ---------- case files ----------
function fillSelect(id, values) {
  const s = $(id);
  const keep = s.value;
  while (s.options.length > 1) s.remove(1);
  values.forEach((v) => s.appendChild(el("option", { value: v }, v)));
  s.value = values.includes(keep) ? keep : "";
}
function fillSelects() {
  fillSelect("f-severity", ["Critical", "High", "Medium", "Low"]);
  const rows = viewRows();
  fillSelect("f-sector", [...new Set(rows.map((r) => r.sector))].sort());
  fillSelect("f-country", [...new Set(rows.map((r) => r.country))].sort());
}

// "New" / "Updated" tag for incidents from the latest refresh
function freshTag(r) {
  if (NEW_IDS.has(r.id)) return el("span", { class: "tag-new" }, "New");
  if (CHANGED_IDS.has(r.id)) return el("span", { class: "tag-new upd" }, "Updated");
  return null;
}
function flash(node) {
  if (!node || REDUCED) return;
  node.classList.remove("flash");
  void node.offsetWidth;
  node.classList.add("flash");
}
function filtered() {
  const q = $("f-search").value.trim().toLowerCase();
  const sev = $("f-severity").value, sec = $("f-sector").value, ctry = $("f-country").value;
  return viewRows().filter((r) =>
    (!sev || r.severity === sev) && (!sec || r.sector === sec) && (!ctry || r.country === ctry) &&
    (!q || [r.victim, r.actor, r.summary, r.country, r.attack_type, r.sector].join(" ").toLowerCase().includes(q)));
}
function renderTable() {
  const rows = filtered().sort((a, b) => {
    let x = a[sortKey], y = b[sortKey];
    if (sortKey === "severity") { x = SEV_ORDER[x]; y = SEV_ORDER[y]; }
    const c = x < y ? -1 : x > y ? 1 : 0;
    return (sortAsc ? c : -c) || byNewest(a, b);
  });
  const tb = document.querySelector("#t tbody");
  tb.textContent = "";
  // Year dividers when sorted by date, so the change of year is obvious.
  let prevYear = sortKey === "date" && !sortAsc ? currentYear() : null;
  rows.slice(0, shown).forEach((r) => {
    if (sortKey === "date") {
      const yr = Number(r.date.slice(0, 4));
      if (yr !== prevYear) {
        const yrow = el("tr", { class: "year-row" });
        yrow.appendChild(el("td", { colspan: "8" }, String(yr)));
        tb.appendChild(yrow);
        prevYear = yr;
      }
    }
    const tr = el("tr", { class: r.severity });
    const tg = freshTag(r);
    if (tg) tr.classList.add("fresh");
    tr.appendChild(el("td", { class: "nowrap" }, dateLabel(r.date, r.approx_date)));
    const sev = el("td", { class: "nowrap" });
    sev.appendChild(el("span", { class: "lvl " + r.severity }, r.severity));
    tr.appendChild(sev);
    const tgt = el("td", { class: "target" });
    if (tg) tgt.appendChild(tg);
    tgt.appendChild(document.createTextNode(r.victim));
    tr.appendChild(tgt);
    tr.appendChild(el("td", { class: "nowrap", "data-l": "Location" }, r.country));
    tr.appendChild(el("td", { "data-l": "Attack" }, r.attack_type));
    tr.appendChild(el("td", { "data-l": "Responsible" }, r.actor));
    tr.appendChild(el("td", { class: "brief" }, r.summary));
    const src = el("td");
    const u = safeUrl(r.source_url);
    if (u) src.appendChild(el("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, r.source));
    else src.textContent = r.source;
    tr.appendChild(src);
    tb.appendChild(tr);
  });
  if (!rows.length) {
    const tr = el("tr");
    const anyFilter = ["f-search", "f-severity", "f-sector", "f-country"].some((id) => $(id).value);
    tr.appendChild(el("td", { colspan: "8", class: "dim" }, anyFilter ? "No incidents match these filters. Clear filters to see all of them." : `No incidents recorded ${rangeInfo().text} yet.`));
    tb.appendChild(tr);
  }
  $("t-count").textContent = `${rows.length} of ${viewRows().length} incidents ${rangeInfo().text}`;
  const more = $("t-more");
  const left = rows.length - shown;
  more.hidden = left <= 0;
  more.textContent = `Show ${Math.min(PAGE, left)} more (${left} not shown)`;
  document.querySelectorAll("#t th[data-k]").forEach((th) => {
    th.classList.toggle("sorted", th.dataset.k === sortKey);
    th.classList.toggle("asc", th.dataset.k === sortKey && sortAsc);
    th.setAttribute("aria-sort", th.dataset.k === sortKey ? (sortAsc ? "ascending" : "descending") : "none");
  });
}

function renderMeta() {
  const f = $("meta");
  f.textContent = "";
  const dl = el("dl");
  (DATA.meta || []).forEach((m) => {
    dl.appendChild(el("dt", {}, m.label));
    dl.appendChild(el("dd", {}, m.value));
  });
  f.appendChild(dl);
}

// ---------- full screen ----------
function setupFullscreen() {
  const btn = $("fs-btn");
  if (!document.documentElement.requestFullscreen) { btn.remove(); return; }
  btn.addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  });
  document.addEventListener("fullscreenchange", () => {
    const on = !!document.fullscreenElement;
    btn.textContent = on ? "Exit full screen" : "Full screen";
    btn.setAttribute("aria-pressed", String(on));
  });
}

// ---------- boot ----------
function bootError(msg) {
  $("boot").classList.add("error");
  $("boot-line").textContent = "Uplink failed";
  const e = $("boot-err");
  e.hidden = false;
  e.textContent = msg + " Check your connection, then reload the page.";
}

async function fetchData() {
  const res = await fetch(DATA_URL + "?t=" + Date.now(), { cache: "no-store" });
  if (!res.ok) throw new Error(`Couldn't load data.json from GitHub (HTTP ${res.status}).`);
  const text = await res.text();
  const d = JSON.parse(text);
  if (!Array.isArray(d.incidents)) throw new Error("data.json isn't in the expected layout: incidents should be a list.");
  d.ransomware_monthly = d.ransomware_monthly || [];
  d.ransomware_groups = d.ransomware_groups || [];
  return { text, d };
}

// GitHub's raw files carry no modified date, so ask the GitHub API for the
// time of the latest commit that changed data.json.
const COMMITS_URL = "https://api.github.com/repos/perthpulse/cybertracker/commits?path=data.json&sha=main&per_page=1";
async function fetchModified() {
  try {
    const res = await fetch(COMMITS_URL, { cache: "no-store", headers: { Accept: "application/vnd.github+json" } });
    if (!res.ok) return;
    const c = await res.json();
    const t = c && c[0] && c[0].commit && (c[0].commit.committer || c[0].commit.author).date;
    if (t) MODIFIED = new Date(t);
  } catch (e) { /* keep the last known time */ }
}

function showModified() {
  const node = $("feed-updated");
  node.textContent = feedUpdatedLabel();
  node.classList.toggle("failed", checkFailed);
  node.title = checkFailed
    ? "The last hourly check couldn't reach GitHub. The page will try again next hour."
    : "When data.json was last changed on GitHub, in your local time. The page checks for new data every hour.";
}

function feedUpdatedLabel() {
  // Falls back to the time written inside data.json if GitHub's API can't be reached.
  return (MODIFIED || new Date(DATA.updated)).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
}

// ---------- live refresh ----------
function scheduleCheck(ms = CHECK_MS) {
  nextCheckAt = Date.now() + ms;
}

async function checkForUpdates() {
  scheduleCheck();
  let got;
  try {
    got = await fetchData();
    checkFailed = false;
  } catch (e) {
    checkFailed = true;  // keep showing the data we have; try again next time
    showModified();
    return;
  }
  if (got.text === lastText) { showModified(); return; }  // nothing changed: leave the page alone

  const old = DATA;
  const oldById = new Map(old.incidents.map((r) => [r.id, JSON.stringify(r)]));
  NEW_IDS = new Set(got.d.incidents.filter((r) => !oldById.has(r.id)).map((r) => r.id));
  CHANGED_IDS = new Set(got.d.incidents.filter((r) => oldById.has(r.id) && oldById.get(r.id) !== JSON.stringify(r)).map((r) => r.id));
  const ransomChanged = JSON.stringify([old.ransomware_monthly, old.ransomware_groups]) !== JSON.stringify([got.d.ransomware_monthly, got.d.ransomware_groups]);
  const prevTotals = totals(rangeRows(old.incidents));

  lastText = got.text;
  DATA = got.d;
  await fetchModified();
  drawAll(prevTotals);
  showModified();
  flash($("feed-updated").closest(".clock-row"));
  if (NEW_IDS.size || CHANGED_IDS.size || ransomChanged) showAlert(ransomChanged);
}

function renderRange() {
  const years = rangeYears();
  if (RANGE !== "12m" && !years.includes(Number(RANGE))) RANGE = "12m";
  const box = $("range");
  box.textContent = "";
  const now = currentYear();
  const opts = [["12m", "Past 12 months"], ...years.map((y) => [String(y), String(y)])];
  opts.forEach(([key, label]) => {
    const b = el("button", { type: "button", "aria-pressed": String(RANGE === key) }, label);
    if (key === String(now)) {
      b.appendChild(el("span", { class: "now" }, "now"));
      b.title = `This year, ${now}`;
    }
    b.addEventListener("click", () => setRange(key));
    box.appendChild(b);
  });
  $("title-sub").textContent = `Major hacks, breaches and attacks reported worldwide ${rangeInfo().text}`;
  if (!/^\(/.test(document.title)) document.title = baseTitle();
}

function setRange(key) {
  if (key === RANGE) return;
  RANGE = key;
  try { history.replaceState(null, "", key === "12m" ? location.pathname + location.search : "#" + key); } catch (e) { /* file:// */ }
  shown = PAGE;
  drawAll(null, true);
}

function drawAll(prevTotals, rangeChanged = false) {
  renderRange();
  fillSelects();
  renderThreat(DATA.incidents);   // always the past 7 days, whatever range is shown
  renderIntercepts(viewRows());
  renderTable();
  renderMeta();
  renderMap();
  renderCharts();
  if (rangeChanged) renderReadouts(viewRows(), null, true);
  else renderReadouts(viewRows(), prevTotals);
}

function showAlert(ransomChanged) {
  const box = $("alert");
  const newRows = DATA.incidents.filter((r) => NEW_IDS.has(r.id)).sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || byNewest(a, b));
  const n = newRows.length, u = CHANGED_IDS.size;
  const parts = [];
  if (n) parts.push(`${n} new incident${n > 1 ? "s" : ""}`);
  if (u) parts.push(`${u} updated`);
  if (ransomChanged) parts.push("new ransomware figures");
  $("alert-title").textContent = parts.join(" · ");
  $("alert-time").textContent = `Data updated ${feedUpdatedLabel()} your time`;
  const list = $("alert-list");
  list.textContent = "";
  newRows.slice(0, 4).forEach((r) => {
    const li = el("li");
    li.appendChild(el("span", { class: "lvl " + r.severity }, r.severity));
    li.appendChild(el("b", {}, r.victim));
    li.appendChild(document.createTextNode(` · ${r.country}`));
    list.appendChild(li);
  });
  if (n > 4) list.appendChild(el("li", { class: "dim" }, `and ${n - 4} more`));
  $("alert-show").hidden = !(n || u);
  box.hidden = false;
  box.classList.remove("leaving");
  flash(box);
  document.title = n ? `(${n} new) ${baseTitle()}` : `(updated) ${baseTitle()}`;
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => { if (!document.hidden) hideAlert(); }, 3 * 60 * 1000);
}

function hideAlert() {
  clearTimeout(alertTimer);
  document.title = baseTitle();
  const box = $("alert");
  if (box.hidden) return;
  if (REDUCED) { box.hidden = true; return; }
  box.classList.add("leaving");
  setTimeout(() => { box.hidden = true; box.classList.remove("leaving"); }, 400);
}

function setupRefresh() {
  scheduleCheck();
  setInterval(() => { if (Date.now() >= nextCheckAt) checkForUpdates(); }, 5000);
  // Background tabs run timers slowly; check straight away when the tab comes back if a check is due.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() >= nextCheckAt) checkForUpdates();
  });
  $("alert-close").addEventListener("click", hideAlert);
  $("alert-show").addEventListener("click", () => {
    ["f-search", "f-severity", "f-sector", "f-country"].forEach((id) => ($(id).value = ""));
    sortKey = "date"; sortAsc = false; shown = PAGE;
    renderTable();
    renderMap();
    hideAlert();
    $("cases").scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "start" });
  });
}

async function load() {
  const landPromise = loadLand();
  const modifiedPromise = fetchModified();
  try {
    const got = await fetchData();
    DATA = got.d;
    lastText = got.text;
  } catch (e) {
    bootError(e instanceof SyntaxError ? "data.json on GitHub isn't valid JSON." : e.message.startsWith("Couldn't") || e.message.startsWith("data.json") ? e.message : "Couldn't reach GitHub to load data.json.");
    return;
  }
  $("boot-line").textContent = `Decrypting ${DATA.incidents.length} case files`;
  await Promise.all([landPromise, modifiedPromise]);

  $("app").hidden = false;
  showModified();
  const zoneLabel = localZoneLabel();
  $("clk-local-label").textContent = zoneLabel;
  $("clk-local-label").title = LOCAL_TZ ? `Your local time (${LOCAL_TZ})` : "Your local time";
  // A visitor whose computer is set to plain UTC would otherwise see two identical UTC clocks.
  if (/^(Etc\/)?(UTC|GMT|Universal|Zulu)$/.test(LOCAL_TZ) || zoneLabel === "UTC") $("clk-local").closest(".clock-row").hidden = true;
  setupRefresh();
  setupMapZoom();
  tickClocks();
  setInterval(tickClocks, 1000);
  setupFullscreen();
  const h = decodeURIComponent(location.hash.slice(1));
  if (/^\d{4}$/.test(h)) RANGE = h;
  renderRange();
  fillSelects();

  renderThreat(DATA.incidents);
  renderIntercepts(viewRows());
  renderTable();
  renderMeta();
  // Lay out before measuring for the map and charts
  requestAnimationFrame(() => {
    renderMap();
    renderCharts();
    renderReadouts(viewRows());
    const boot = $("boot");
    boot.classList.add("done");
    setTimeout(() => boot.remove(), 700);
  });

  ["f-search", "f-severity", "f-sector"].forEach((id) => $(id).addEventListener("input", () => { shown = PAGE; renderTable(); }));
  $("f-country").addEventListener("input", () => { shown = PAGE; renderTable(); renderMap(); });
  $("t-more").addEventListener("click", () => { shown += PAGE; renderTable(); });
  $("f-clear").addEventListener("click", () => {
    ["f-search", "f-severity", "f-sector", "f-country"].forEach((id) => ($(id).value = ""));
    shown = PAGE;
    renderTable();
    renderMap();
  });
  document.querySelectorAll("#t th[data-k]").forEach((th) => {
    th.tabIndex = 0;
    const sort = () => {
      if (sortKey === th.dataset.k) sortAsc = !sortAsc;
      else { sortKey = th.dataset.k; sortAsc = !["date", "severity"].includes(th.dataset.k) ? true : th.dataset.k === "severity"; }
      renderTable();
    };
    th.addEventListener("click", sort);
    th.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sort(); } });
  });
  let t, lastW = window.innerWidth, lastH = window.innerHeight;
  window.addEventListener("resize", () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (window.innerWidth === lastW && Math.abs(window.innerHeight - lastH) < 120 && window.innerWidth < 1200) return; // ignore mobile URL-bar resizes
      lastW = window.innerWidth; lastH = window.innerHeight;
      renderMap();
      renderCharts();
    }, 150);
  });
}

load();
