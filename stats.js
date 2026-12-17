// Visitor statistics shown quietly at the bottom of the page.
//
// Counters are kept by Abacus (https://abacus.jasoncameron.dev), a free counter service:
//   views              every page load, all time
//   views-YYYY-MM-DD   page loads on that Perth day (so "today" starts again at midnight Perth time)
//   visitors           browsers seen for the first time (remembered in localStorage)
//   visitors-YYYY-MM-DD browsers seen for the first time that Perth day
//
// Optional: set GOATCOUNTER_CODE to your GoatCounter site code (the "perthpulse" part of
// perthpulse.goatcounter.com) to also send each page view to your private GoatCounter
// dashboard, which shows countries, browsers, screen sizes and referring sites.
(() => {
  const GOATCOUNTER_CODE = "";

  const API = "https://abacus.jasoncameron.dev";
  const NS = "perthpulse-cyber-tracker"; // counter namespace on Abacus
  const REFRESH_MS = 15 * 60 * 1000;

  const box = document.getElementById("stats");
  const perthDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth" }).format(new Date());
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode: count every visit */ } },
  };
  const fmt = (n) => (n == null ? "—" : Number(n).toLocaleString("en-AU"));

  async function call(op, key) {
    const res = await fetch(`${API}/${op}/${NS}/${key}`, { cache: "no-store" });
    if (res.status === 404) return 0; // no counter yet (e.g. first view of a new day)
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()).value;
  }

  const vals = { views: null, viewsToday: null, visitors: null, visitorsToday: null };
  let day = perthDay();

  function render() {
    if (!box) return;
    if (Object.values(vals).every((v) => v == null)) { box.hidden = true; return; }
    box.hidden = false;
    box.textContent = "";
    const item = (label, total, today) => {
      const s = document.createElement("span");
      s.className = "stat";
      s.append(`${label} `);
      const b1 = document.createElement("b"); b1.textContent = fmt(total);
      const b2 = document.createElement("b"); b2.textContent = fmt(today);
      s.append(b1, " total, ", b2, " today");
      return s;
    };
    box.append(item("Page views", vals.views, vals.viewsToday), item("Visitors", vals.visitors, vals.visitorsToday));
    box.title = "Today counts from midnight Perth time. A visitor is a browser seeing the page for the first time.";
  }

  function apply(results) {
    Object.keys(vals).forEach((k, i) => { if (results[i].status === "fulfilled") vals[k] = results[i].value; });
    render();
  }

  // On page load: count this view (and this visitor, if new), then show the numbers.
  async function countView() {
    day = perthDay();
    const newVisitor = !store.get("ct26-visitor");
    const newToday = store.get("ct26-visitor-day") !== day;
    const results = await Promise.allSettled([
      call("hit", "views"),
      call("hit", `views-${day}`),
      call(newVisitor ? "hit" : "get", "visitors"),
      call(newToday ? "hit" : "get", `visitors-${day}`),
    ]);
    if (results[2].status === "fulfilled") store.set("ct26-visitor", "1");
    if (results[3].status === "fulfilled") store.set("ct26-visitor-day", day);
    apply(results);
  }

  // While the page stays open: re-read (never increment), so the numbers stay current
  // and "today" rolls over after midnight Perth time.
  async function refresh() {
    day = perthDay();
    apply(await Promise.allSettled([
      call("get", "views"), call("get", `views-${day}`),
      call("get", "visitors"), call("get", `visitors-${day}`),
    ]));
  }

  if (GOATCOUNTER_CODE) {
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://gc.zgo.at/count.js";
    s.dataset.goatcounter = `https://${GOATCOUNTER_CODE}.goatcounter.com/count`;
    document.head.appendChild(s);
  }

  countView();
  setInterval(refresh, REFRESH_MS);
})();
