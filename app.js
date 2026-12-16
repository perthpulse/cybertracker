// 2026 Cyber Incident Tracker — loads everything from data.json in the perthpulse/cybertracker repo.
const DATA_URL = "https://raw.githubusercontent.com/perthpulse/cybertracker/main/data.json";
const LAND_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2/land-110m.json";

const $ = (id) => document.getElementById(id);
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const SEV_ORDER = { Critical: 0, High: 1, Medium: 2 };
const SEV_CLASS = { Critical: "crit", High: "high", Medium: "med" };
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
function dateLabel(iso, approx) {
  const [y, m, d] = iso.split("-");
  return approx ? `~${MONTHS[Number(m) - 1]} ${y}` : `${Number(d)} ${MONTHS[Number(m) - 1]}`;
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

// ---------- clocks ----------
function tickClocks() {
  const now = new Date();
  const opts = { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false };
  $("clk-perth").textContent = now.toLocaleTimeString("en-AU", { ...opts, timeZone: "Australia/Perth" });
  $("clk-utc").textContent = now.toLocaleTimeString("en-AU", { ...opts, timeZone: "UTC" });
}

// ---------- threat level ----------
function renderThreat(rows) {
  const recent = rows.filter((r) => !r.approx_date && daysAgo(r.date) <= 7);
  const score = recent.reduce((s, r) => s + ({ Critical: 3, High: 2, Medium: 1 }[r.severity] || 0), 0);
  const levels = [[40, 1, "Severe"], [25, 2, "High"], [12, 3, "Elevated"], [5, 4, "Guarded"], [0, 5, "Low"]];
  const [, level, word] = levels.find(([min]) => score >= min);
  document.querySelectorAll("#threat-scale span").forEach((s) => s.classList.toggle("on", Number(s.dataset.l) === level));
  const w = $("threat-word");
  w.textContent = `Level ${level} · ${word}`;
  w.style.color = level <= 2 ? "var(--alarm)" : level === 3 ? "var(--amber)" : "var(--ice)";
  w.title = `${recent.length} incidents in the past 7 days (score ${score})`;
}

// ---------- readouts (count up once on load) ----------
function countUp(node, target, fmt, delay = 0) {
  if (REDUCED) { node.textContent = fmt(target); return; }
  const dur = 1400, t0 = performance.now() + delay;
  const step = (t) => {
    const p = Math.min(1, Math.max(0, (t - t0) / dur));
    node.textContent = fmt(target * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function renderReadouts(rows) {
  const crit = rows.filter((r) => r.severity === "Critical").length;
  const records = rows.reduce((s, r) => s + (r.records_m || 0), 0);
  const loss = rows.reduce((s, r) => s + (r.loss_usd_m || 0), 0);
  const last = rows.map((r) => r.date).sort().at(-1);
  countUp($("k-total"), rows.length, (v) => Math.round(v), 200);
  countUp($("k-critical"), crit, (v) => Math.round(v), 350);
  countUp($("k-records"), records, (v) => fmtMillions(v), 500);
  countUp($("k-loss"), loss, (v) => "$" + fmtMillions(v), 650);
  $("k-range").textContent = `1 Jan – ${dateLabel(last)} 2026`;
  $("k-critical-s").textContent = `${Math.round((crit / rows.length) * 100)}% of all incidents`;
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
    const worst = list.reduce((w, r) => (SEV_ORDER[r.severity] < SEV_ORDER[w] ? r.severity : w), "Medium");
    return { country, list, worst, recent: list.some((r) => daysAgo(r.date) <= 7), first: list.at(-1).date };
  });
}

function renderMap() {
  const box = $("map");
  box.textContent = "";
  const W = box.clientWidth, H = box.clientHeight;
  if (!W || !H || typeof d3 === "undefined" || !d3.geoNaturalEarth1) return;

  const sphere = { type: "Sphere" };
  const proj = d3.geoNaturalEarth1().fitExtent([[6, 6], [W - 6, H - 6]], sphere);
  const path = d3.geoPath(proj);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "World map with incident markers" });

  // graticule
  const grat = svgEl("path", { class: "grat", d: path(d3.geoGraticule10()) });
  svg.appendChild(grat);
  svg.appendChild(svgEl("path", { class: "grat", d: path(sphere), style: "stroke: var(--grid-hi)" }));

  // dot-matrix land: rasterise land offscreen, then sample on a pixel grid
  if (LAND) {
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
    let d = "";
    for (let y = gap / 2; y < H; y += gap) {
      for (let x = gap / 2; x < W; x += gap) {
        if (px[(Math.floor(y) * W + Math.floor(x)) * 4 + 3] > 128) {
          d += `M${(x - rr).toFixed(1)} ${y.toFixed(1)}a${rr} ${rr} 0 1 0 ${2 * rr} 0a${rr} ${rr} 0 1 0 ${-2 * rr} 0`;
        }
      }
    }
    svg.appendChild(svgEl("path", { class: "land", d }));
  }

  // markers
  const groups = groupByCountry(DATA.incidents).sort((a, b) => b.list.length - a.list.length);
  const scale = Math.max(0.45, Math.min(1.6, W / 900));
  const order = [...groups].sort((a, b) => a.first.localeCompare(b.first));
  const active = $("f-country").value;
  groups.forEach((g) => {
    const [x, y] = proj(COORDS[g.country]);
    const r = (4 + Math.sqrt(g.list.length) * 2.6) * scale;
    const pin = svgEl("g", {
      class: `pin ${SEV_CLASS[g.worst]}${g.country === active ? " active" : ""}`,
      transform: `translate(${x.toFixed(1)},${y.toFixed(1)})`,
      tabindex: "0", role: "button",
      "aria-label": `${g.country}: ${g.list.length} incident${g.list.length > 1 ? "s" : ""}. Show in case files.`,
    });
    if (g.recent && !REDUCED) pin.appendChild(svgEl("circle", { class: "ring", r }));
    pin.appendChild(svgEl("circle", { class: "core", r }));
    if (g.list.length > 1 && r >= 9) {
      const t = svgEl("text", { class: "count" });
      t.textContent = g.list.length;
      pin.appendChild(t);
    }
    const counts = ["Critical", "High", "Medium"].map((s) => [s, g.list.filter((r) => r.severity === s).length]).filter(([, n]) => n);
    const lines = [
      `${g.list.length} incident${g.list.length > 1 ? "s" : ""}: ` + counts.map(([s, n]) => `${n} ${s.toLowerCase()}`).join(", "),
      `Latest: ${g.list[0].victim} (${dateLabel(g.list[0].date, g.list[0].approx_date)})`,
    ];
    pin.addEventListener("mousemove", (e) => showTip(e, tipLines(g.country, lines)));
    pin.addEventListener("mouseleave", hideTip);
    pin.addEventListener("focus", (e) => showTip(e, tipLines(g.country, lines)));
    pin.addEventListener("blur", hideTip);
    const go = () => { hideTip(); setCountry(g.country); };
    pin.addEventListener("click", go);
    pin.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    if (firstMapDraw && !REDUCED) {
      pin.style.opacity = "0";
      const i = order.indexOf(g);
      pin.animate(
        [{ opacity: 0, transform: `translate(${x}px,${y}px) scale(2.4)` }, { opacity: 1, transform: `translate(${x}px,${y}px) scale(1)` }],
        { duration: 420, delay: 500 + i * (1500 / order.length), easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" }
      );
    }
    svg.appendChild(pin);
  });
  box.appendChild(svg);
  firstMapDraw = false;

  const global = DATA.incidents.filter((r) => !COORDS[r.country]).length;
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
  latest.forEach((r) => {
    const li = el("li", { class: "intercept" });
    const top = el("div", { class: "intercept-top" });
    top.appendChild(el("span", { class: "lvl " + r.severity }, r.severity));
    top.appendChild(el("span", {}, `${dateLabel(r.date, r.approx_date)} · ${r.country}`));
    li.appendChild(top);
    li.appendChild(el("div", { class: "intercept-victim" }, r.victim));
    li.appendChild(el("p", { class: "intercept-sum" }, r.summary));
    list.appendChild(li);
  });
  $("intercept-count").textContent = `newest ${latest.length}`;

  const track = $("ticker");
  track.textContent = "";
  const items = [...rows].sort(byNewest).slice(0, 30);
  for (let pass = 0; pass < 2; pass++) {
    items.forEach((r) => {
      const s = el("span", { class: "ticker-item" });
      s.appendChild(el("span", { class: "lvl " + r.severity }, r.severity));
      s.appendChild(el("b", {}, r.victim));
      s.appendChild(document.createTextNode(` · ${r.attack_type.toLowerCase()} · ${r.country}`));
      track.appendChild(s);
    });
  }
}

// ---------- charts ----------
function monthsChart() {
  const box = $("c-months");
  box.textContent = "";
  const W = Math.max(box.clientWidth, 280), H = 210, pb = 22, pt = 16;
  const byMonth = {};
  DATA.incidents.forEach((r) => {
    byMonth[r.month] = byMonth[r.month] || { Critical: 0, High: 0, Medium: 0, total: 0 };
    byMonth[r.month][r.severity]++;
    byMonth[r.month].total++;
  });
  const months = Object.keys(byMonth).sort();
  const max = Math.max(1, ...months.map((m) => byMonth[m].total));
  const bw = W / months.length;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}` });
  svg.appendChild(svgEl("line", { class: "axis", x1: 0, x2: W, y1: H - pb + 0.5, y2: H - pb + 0.5 }));
  months.forEach((m, i) => {
    const d = byMonth[m];
    const g = svgEl("g", { class: "bar-g" });
    let y = H - pb;
    ["Medium", "High", "Critical"].forEach((s) => {
      const h = ((H - pb - pt) * d[s]) / max;
      if (!h) return;
      y -= h;
      g.appendChild(svgEl("rect", { class: "seg-" + s, x: i * bw + bw * 0.18, y, width: bw * 0.64, height: h }));
    });
    const v = svgEl("text", { class: "val", x: i * bw + bw / 2, y: y - 4, "text-anchor": "middle" });
    v.textContent = d.total;
    g.appendChild(v);
    const l = svgEl("text", { x: i * bw + bw / 2, y: H - 6, "text-anchor": "middle" });
    l.textContent = monthLabel(m);
    g.appendChild(l);
    g.addEventListener("mousemove", (e) => showTip(e, tipLines(`${monthLabel(m)} 2026`, [`${d.total} incidents`, `${d.Critical} critical, ${d.High} high, ${d.Medium} medium`])));
    g.addEventListener("mouseleave", hideTip);
    svg.appendChild(g);
  });
  box.appendChild(svg);
}

function ransomChart() {
  const box = $("c-ransom");
  box.textContent = "";
  const rows = DATA.ransomware_monthly;
  if (!rows.length) return;
  const W = Math.max(box.clientWidth, 280), H = 210, pb = 22, pt = 20, px = 14;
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
    const l = svgEl("text", { x, y: H - 6, "text-anchor": "middle" });
    l.textContent = monthLabel(r.month);
    svg.appendChild(l);
    svg.appendChild(svgEl("circle", { class: "dot", cx: x, cy: y, r: 3.5 }));
    if (i === rows.length - 1 || r.attacks === Math.max(...rows.map((q) => q.attacks))) {
      const v = svgEl("text", { class: "val", x, y: y - 9, "text-anchor": "middle" });
      v.textContent = fmtNum(r.attacks);
      svg.appendChild(v);
    }
    const hit = svgEl("rect", { class: "hit", x: x - step / 2, y: 0, width: step, height: H });
    hit.addEventListener("mousemove", (e) => showTip(e, tipLines(`${monthLabel(r.month)} 2026`, [`${fmtNum(r.attacks)} claimed attacks`, r.cited_in || ""])));
    hit.addEventListener("mouseleave", hideTip);
    svg.appendChild(hit);
  });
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
  DATA.incidents.forEach((r) => (bySector[r.sector] = (bySector[r.sector] || 0) + 1));
  hbarChart("c-sector", Object.entries(bySector).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value })), false, "incidents");
  hbarChart("c-groups", [...DATA.ransomware_groups].sort((a, b) => b.claims - a.claims).map((g) => ({ label: g.group, value: g.claims })), true, "victims claimed");
}

// ---------- case files ----------
function fillSelect(id, values) {
  const s = $(id);
  values.forEach((v) => s.appendChild(el("option", { value: v }, v)));
}
function filtered() {
  const q = $("f-search").value.trim().toLowerCase();
  const sev = $("f-severity").value, sec = $("f-sector").value, ctry = $("f-country").value;
  return DATA.incidents.filter((r) =>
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
  rows.slice(0, shown).forEach((r) => {
    const tr = el("tr", { class: r.severity });
    tr.appendChild(el("td", { class: "nowrap" }, dateLabel(r.date, r.approx_date)));
    const sev = el("td", { class: "nowrap" });
    sev.appendChild(el("span", { class: "lvl " + r.severity }, r.severity));
    tr.appendChild(sev);
    tr.appendChild(el("td", { class: "target" }, r.victim));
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
    tr.appendChild(el("td", { colspan: "8", class: "dim" }, "No incidents match these filters. Clear filters to see all of them."));
    tb.appendChild(tr);
  }
  $("t-count").textContent = `${rows.length} of ${DATA.incidents.length} incidents`;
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

async function load() {
  const landPromise = loadLand();
  try {
    const res = await fetch(DATA_URL + "?t=" + Date.now(), { cache: "no-store" });
    if (!res.ok) throw new Error(`Couldn't load data.json from GitHub (HTTP ${res.status}).`);
    const d = await res.json();
    if (!Array.isArray(d.incidents)) throw new Error("data.json isn't in the expected layout: incidents should be a list.");
    d.ransomware_monthly = d.ransomware_monthly || [];
    d.ransomware_groups = d.ransomware_groups || [];
    DATA = d;
  } catch (e) {
    bootError(e instanceof SyntaxError ? "data.json on GitHub isn't valid JSON." : e.message.startsWith("Couldn't") || e.message.startsWith("data.json") ? e.message : "Couldn't reach GitHub to load data.json.");
    return;
  }
  $("boot-line").textContent = `Decrypting ${DATA.incidents.length} case files`;
  await landPromise;

  $("app").hidden = false;
  const upd = new Date(DATA.updated);
  $("feed-updated").textContent = upd.toLocaleString("en-AU", { timeZone: "Australia/Perth", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  tickClocks();
  setInterval(tickClocks, 1000);
  setupFullscreen();

  fillSelect("f-severity", ["Critical", "High", "Medium"]);
  fillSelect("f-sector", [...new Set(DATA.incidents.map((r) => r.sector))].sort());
  fillSelect("f-country", [...new Set(DATA.incidents.map((r) => r.country))].sort());

  renderThreat(DATA.incidents);
  renderIntercepts(DATA.incidents);
  renderTable();
  renderMeta();
  // Lay out before measuring for the map and charts
  requestAnimationFrame(() => {
    renderMap();
    renderCharts();
    renderReadouts(DATA.incidents);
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
