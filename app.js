// 2026 Cyber Incident Tracker — loads everything from data.json in the perthpulse/cybertracker repo.
const DATA_URL = "https://raw.githubusercontent.com/perthpulse/cybertracker/main/data.json";

const $ = (id) => document.getElementById(id);
const SEV_ORDER = { Critical: 0, High: 1, Medium: 2 };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmtNum(n) {
  return n.toLocaleString("en-AU", { maximumFractionDigits: 1 });
}
function fmtMillions(m) {
  if (m >= 1000) return fmtNum(m / 1000) + "B";
  return fmtNum(m) + "M";
}
function monthLabel(ym) {
  const [y, m] = ym.split("-");
  return MONTHS[Number(m) - 1];
}
function dateLabel(iso, approx) {
  const [y, m, d] = iso.split("-");
  return approx ? `~${MONTHS[Number(m) - 1]} ${y}` : `${Number(d)} ${MONTHS[Number(m) - 1]}`;
}
function safeUrl(u) {
  return /^https?:\/\//i.test(u || "") ? u : null;
}
function el(tag, attrs = {}, text) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}

// ---------- tooltip ----------
const tip = $("tip");
function showTip(evt, text) {
  tip.textContent = text;
  tip.hidden = false;
  tip.style.left = Math.min(evt.clientX + 12, window.innerWidth - 270) + "px";
  tip.style.top = evt.clientY + 12 + "px";
}
function hideTip() { tip.hidden = true; }

// ---------- charts (plain SVG) ----------
const SVGNS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

function columnChart(container, items, tipFmt) {
  container.textContent = "";
  const W = Math.max(container.clientWidth, 300), H = 220, pad = { t: 18, r: 6, b: 22, l: 6 };
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
  const max = Math.max(1, ...items.map((d) => d.value));
  const bw = (W - pad.l - pad.r) / items.length;
  items.forEach((d, i) => {
    const h = ((H - pad.t - pad.b) * d.value) / max;
    const x = pad.l + i * bw + bw * 0.15, y = H - pad.b - h;
    const r = svgEl("rect", { class: "bar", x, y, width: bw * 0.7, height: Math.max(h, 1), rx: 2 });
    r.addEventListener("mousemove", (e) => showTip(e, tipFmt(d)));
    r.addEventListener("mouseleave", hideTip);
    svg.appendChild(r);
    const v = svgEl("text", { class: "val", x: x + bw * 0.35, y: y - 4, "text-anchor": "middle" });
    v.textContent = fmtNum(d.value);
    svg.appendChild(v);
    const l = svgEl("text", { x: x + bw * 0.35, y: H - 6, "text-anchor": "middle" });
    l.textContent = d.label;
    svg.appendChild(l);
  });
  container.appendChild(svg);
}

function barChart(container, items, tipFmt) {
  container.textContent = "";
  const W = Math.max(container.clientWidth, 300), row = 24, labelW = Math.min(170, W * 0.38);
  const H = items.length * row + 8;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
  const max = Math.max(1, ...items.map((d) => d.value));
  items.forEach((d, i) => {
    const y = i * row + 4, w = ((W - labelW - 44) * d.value) / max;
    const l = svgEl("text", { x: labelW - 8, y: y + 15, "text-anchor": "end" });
    l.textContent = d.label;
    svg.appendChild(l);
    const r = svgEl("rect", { class: "bar", x: labelW, y: y + 3, width: Math.max(w, 1), height: row - 8, rx: 2 });
    r.addEventListener("mousemove", (e) => showTip(e, tipFmt(d)));
    r.addEventListener("mouseleave", hideTip);
    svg.appendChild(r);
    const v = svgEl("text", { class: "val", x: labelW + w + 6, y: y + 15 });
    v.textContent = fmtNum(d.value);
    svg.appendChild(v);
  });
  container.appendChild(svg);
}

// ---------- render ----------
let DATA = null;
let sortKey = "date", sortAsc = false;

function renderKpis(rows) {
  const crit = rows.filter((r) => r.severity === "Critical").length;
  const records = rows.reduce((s, r) => s + (r.records_m || 0), 0);
  const loss = rows.reduce((s, r) => s + (r.loss_usd_m || 0), 0);
  const last = rows.map((r) => r.date).sort().at(-1);
  $("k-total").textContent = rows.length;
  $("k-range").textContent = `Jan – ${dateLabel(last)} 2026`;
  $("k-critical").textContent = crit;
  $("k-critical-s").textContent = `${Math.round((crit / rows.length) * 100)}% of incidents`;
  $("k-records").textContent = fmtMillions(records);
  $("k-loss").textContent = "US$" + fmtMillions(loss);
}

function renderCharts() {
  const rows = DATA.incidents;
  const byMonth = {};
  rows.forEach((r) => (byMonth[r.month] = (byMonth[r.month] || 0) + 1));
  const months = Object.keys(byMonth).sort();
  columnChart($("c-months"), months.map((m) => ({ label: monthLabel(m), value: byMonth[m], m })),
    (d) => `${d.label} 2026: ${d.value} incidents`);

  columnChart($("c-ransom"), DATA.ransomware_monthly.map((r) => ({ label: monthLabel(r.month), value: r.attacks, cited: r.cited_in })),
    (d) => `${d.label} 2026: ${fmtNum(d.value)} claimed attacks (${d.cited})`);

  const bySector = {};
  rows.forEach((r) => (bySector[r.sector] = (bySector[r.sector] || 0) + 1));
  const sectors = Object.entries(bySector).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
  barChart($("c-sector"), sectors, (d) => `${d.label}: ${d.value} incidents`);

  const groups = [...DATA.ransomware_groups].sort((a, b) => b.claims - a.claims).map((g) => ({ label: g.group, value: g.claims }));
  barChart($("c-groups"), groups, (d) => `${d.label}: ${d.value} victims claimed`);
}

function fillSelect(id, values) {
  const s = $(id);
  values.forEach((v) => s.appendChild(el("option", { value: v }, v)));
}

function filtered() {
  const q = $("f-search").value.trim().toLowerCase();
  const sev = $("f-severity").value, sec = $("f-sector").value, reg = $("f-region").value;
  return DATA.incidents.filter((r) =>
    (!sev || r.severity === sev) && (!sec || r.sector === sec) && (!reg || r.region === reg) &&
    (!q || [r.victim, r.actor, r.summary, r.country, r.attack_type].join(" ").toLowerCase().includes(q)));
}

function renderTable() {
  const rows = filtered().sort((a, b) => {
    let x = a[sortKey], y = b[sortKey];
    if (sortKey === "severity") { x = SEV_ORDER[x]; y = SEV_ORDER[y]; }
    const c = x < y ? -1 : x > y ? 1 : 0;
    return sortAsc ? c : -c;
  });
  const tb = document.querySelector("#t tbody");
  tb.textContent = "";
  rows.forEach((r) => {
    const tr = document.createElement("tr");
    tr.appendChild(el("td", { class: "nowrap" }, dateLabel(r.date, r.approx_date)));
    tr.appendChild(el("td", {}, r.victim));
    tr.appendChild(el("td", { class: "nowrap" }, r.country));
    tr.appendChild(el("td", {}, r.sector));
    tr.appendChild(el("td", {}, r.attack_type));
    const sevTd = el("td");
    sevTd.appendChild(el("span", { class: "sev " + r.severity }, r.severity));
    tr.appendChild(sevTd);
    tr.appendChild(el("td", {}, r.actor));
    tr.appendChild(el("td", { class: "summary" }, r.summary));
    const srcTd = el("td");
    const u = safeUrl(r.source_url);
    if (u) {
      const a = el("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, r.source);
      srcTd.appendChild(a);
    } else srcTd.textContent = r.source;
    tr.appendChild(srcTd);
    tb.appendChild(tr);
  });
  $("t-count").textContent = `Showing ${rows.length} of ${DATA.incidents.length} incidents`;
  document.querySelectorAll("#t th[data-k]").forEach((th) => {
    th.classList.toggle("sorted", th.dataset.k === sortKey);
    th.classList.toggle("asc", th.dataset.k === sortKey && sortAsc);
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

function setStatus(kind, text) {
  $("status").className = "status " + kind;
  $("status-text").textContent = text;
}

async function load() {
  try {
    const res = await fetch(DATA_URL + "?t=" + Date.now(), { cache: "no-store" });
    if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status}`);
    const d = await res.json();
    if (!Array.isArray(d.incidents)) throw new Error("data.json has an unexpected layout (incidents is not a list)");
    d.ransomware_monthly = d.ransomware_monthly || [];
    d.ransomware_groups = d.ransomware_groups || [];
    DATA = d;
  } catch (e) {
    setStatus("err", "Couldn't load data from GitHub — " + e.message);
    return;
  }
  const upd = new Date(DATA.updated);
  setStatus("ok", "Data updated " + upd.toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" }));
  $("app").hidden = false;

  renderKpis(DATA.incidents);
  fillSelect("f-severity", ["Critical", "High", "Medium"]);
  fillSelect("f-sector", [...new Set(DATA.incidents.map((r) => r.sector))].sort());
  fillSelect("f-region", [...new Set(DATA.incidents.map((r) => r.region))].sort());
  renderCharts();
  renderTable();
  renderMeta();

  ["f-search", "f-severity", "f-sector", "f-region"].forEach((id) => $(id).addEventListener("input", renderTable));
  document.querySelectorAll("#t th[data-k]").forEach((th) =>
    th.addEventListener("click", () => {
      if (sortKey === th.dataset.k) sortAsc = !sortAsc;
      else { sortKey = th.dataset.k; sortAsc = th.dataset.k !== "date"; }
      renderTable();
    }));
  let t;
  window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(renderCharts, 150); });
}

load();
