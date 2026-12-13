import { T } from "./i18n.js";
import { extend } from "./i18n-gov.js";
extend(T);

const $ = (sel) => document.querySelector(sel);
const S = { lang: localStorage.getItem("ls.lang") || "en", token: localStorage.getItem("ls.token") || "", tab: "home", me: null, world: null, cat: null, shops: [], board: null, adminKey: "", admin: null, puzzle: null, gotMe: 0, gov: null, just: null, here: [], iv: null };
const L = () => T[S.lang] || T.en;
const fmt = (s, v = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ""));
const money = (n) => "$" + Number(n).toLocaleString(S.lang === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 2 });
const nm = (names) => (names && (names[S.lang] || names.en)) || "";

// tiny DOM builder: text always goes in as text, never as HTML
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.style.display = "block";
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.style.display = "none"), 3500);
}
const errText = (e) => fmt(L().err[String(e.error || "").replace(/^err\./, "")] || e.error || "Error", e.vars || {});

async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || (opts.body ? "POST" : "GET"),
    headers: { "content-type": "application/json", "x-token": S.token, ...(opts.admin ? { "x-admin-key": S.adminKey } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw data;
  return data;
}
async function act(name, body = {}, okMsg) {
  try {
    const r = await api("/api/do/" + name, { body });
    S.me = r.me;
    if (okMsg) toast(okMsg);
    await refreshShops();
    render();
    return r;
  } catch (e) {
    toast(errText(e));
    if (e.error === "err.login") { S.token = ""; localStorage.removeItem("ls.token"); }
    render();
    return null;
  }
}

async function refreshShops() { S.shops = await api("/api/businesses"); }
async function refresh() {
  try {
    const [world, me] = await Promise.all([api("/api/world"), S.token ? api("/api/me") : null]);
    S.world = world; S.me = me; S.gotMe = Date.now();
    if (!S.cat) S.cat = await api("/api/catalogue");
    if (S.token) await refreshShops();
    if (S.token && S.tab === "gov") await loadGov();
    if (S.token && S.tab === "justice") await loadJustice();
  } catch (e) {
    if (e.error === "err.login") { S.token = ""; localStorage.removeItem("ls.token"); }
  }
  render();
}

// ---------- helpers ----------
const good = (id) => S.cat.goods.find((g) => g.id === id);
const service = (id) => S.cat.services.find((g) => g.id === id);
const itemName = (id) => nm((good(id) || service(id))?.names);
const typeOf = (id) => S.cat.types.find((t) => t.id === id);
const placeName = (id) => nm(S.cat.places.find((p) => p.id === id)?.names);
const bizTitle = (b) => (b.adminRun ? nm(typeOf(b.type).names) + " · " + b.name.replace(/^.*?(\d+)$/, "#$1") : b.name + " — " + nm(typeOf(b.type).names));
const careerName = (id) => nm(S.cat.careers.find((c) => c.id === id)?.names);
const bar = (v, max = 100) => h("div", { class: "bar" + (v < max * 0.25 ? " low" : "") }, h("i", { style: `width:${Math.max(0, Math.min(100, (v / max) * 100))}%` }));
const rname = (x) => (L().g.role[x] || L().g.off[x] || x);
const eventText = (e) => {
  const i = e.text.indexOf(":");
  const k = i < 0 ? e.text : e.text.slice(0, i);
  const args = i < 0 ? [] : e.text.slice(i + 1).split("|");
  return fmt(L().ev[k] || k, { n: args[0], a: /^[a-z_]+$/.test(args[0] || "") ? rname(args[0]) : args[0], b: /^[a-z_]+$/.test(args[1] || "") ? rname(args[1]) : args[1] });
};
const newsText = (n) => fmt(L().g.news[n.key] || n.key, Object.fromEntries(n.args.map((x, i) => [i, /^[a-z]+$/.test(x) && (L().g.off[x] || L().g.crime[x] || L().g.role[x]) ? (L().g.off[x] || L().g.crime[x] || L().g.role[x]) : x])));
const msFmt = (ms) => { const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000); return `${m}:${String(s).padStart(2, "0")}`; };

// ---------- views ----------
function loginView() {
  const t = L();
  let name = "", band = "adult";
  return h("div", { class: "login card" },
    h("h2", {}, t.title),
    h("p", { class: "mute" }, t.loginFirst),
    h("div", { class: "row" }, h("label", {}, t.language + " "), langSelect()),
    h("p", {}, h("input", { placeholder: t.name, maxlength: 20, oninput: (e) => (name = e.target.value) })),
    h("p", {}, h("select", { onchange: (e) => (band = e.target.value) }, ...["adult", "teen", "child"].map((b) => h("option", { value: b }, t[b])))),
    h("button", { class: "btn", onclick: async () => {
      try {
        const r = await api("/api/register", { body: { name, ageBand: band } });
        S.token = r.token; localStorage.setItem("ls.token", r.token); toast(t.tokenSaved); await refresh();
      } catch (e) { toast(errText(e)); }
    } }, t.start));
}

function langSelect() {
  return h("select", { onchange: (e) => { S.lang = e.target.value; localStorage.setItem("ls.lang", S.lang); document.documentElement.lang = S.lang; render(); } },
    ...[["en", "English"], ["zh", "中文"], ["id", "Bahasa Indonesia"]].map(([v, l]) => h("option", { value: v, selected: v === S.lang }, l)));
}

function header() {
  const t = L(), me = S.me, w = S.world;
  const left = w ? Math.max(0, w.msToNext - (Date.now() - S.gotMe)) : 0;
  return h("header", {},
    h("b", {}, t.title),
    me && h("span", {}, me.name),
    me && h("span", { class: "cash" }, money(me.cash)),
    me && h("span", { class: "mute", style: "color:#adb5bd" }, t.worth + " " + money(me.netWorth)),
    w && h("span", { style: "color:#adb5bd" }, `${t.day} ${w.day} · ${t.next} ${msFmt(left)}`),
    h("span", { style: "margin-left:auto" }, langSelect()),
    me && h("button", { class: "btn alt", onclick: () => { S.token = ""; S.me = null; localStorage.removeItem("ls.token"); render(); } }, "↩"));
}

function homeView() {
  const t = L(), me = S.me, n = me.needs;
  const needs = [["fullness", n.fullness], ["energy", n.energy], ["fitness", n.fitness], ["health", n.health]];
  const inv = Object.entries(me.inventory).filter(([, q]) => q > 0);
  return h("div", { class: "grid" },
    h("div", { class: "card" }, h("h3", {}, t.home),
      ...needs.map(([k, v]) => h("div", {}, h("div", { class: "row" }, h("span", {}, t[k]), h("span", { class: "mute" }, Math.round(v))), bar(v))),
      h("div", { class: "mute" }, `${t.weight}: ${n.weight.toFixed(1)}  ·  ${t.reputation}: ${me.reputation}`),
      h("div", { class: "row", style: "margin-top:8px" },
        h("button", { class: "btn", onclick: () => act("rest") }, t.rest),
        h("button", { class: "btn alt", onclick: () => act("run") }, t.run))),
    h("div", { class: "card" }, h("h3", {}, t.inventory),
      inv.length ? h("table", {}, ...inv.map(([g, q]) => h("tr", {}, h("td", {}, itemName(g)), h("td", {}, "×" + q),
        h("td", {}, good(g)?.fullness ? h("button", { class: "btn", onclick: () => act("consume", { good: g, qty: 1 }) }, t.eat) : null)))) : h("p", { class: "mute" }, t.empty),
      me.vehicle && h("div", {}, h("h3", {}, t.car2), h("div", { class: "row" }, `${t.fuel}: ${me.vehicle.fuel}/${me.vehicle.tank}`,
        h("button", { class: "btn alt", onclick: () => act("refuel", { qty: Math.min(me.inventory.petrol || 0, me.vehicle.tank - me.vehicle.fuel) || 1 }) }, t.refuel)))),
    h("div", { class: "card" }, h("h3", {}, t.log),
      ...me.log.slice(0, 10).map((e) => h("div", { class: "mute" }, "· " + eventText(e))),
      h("h3", { style: "margin-top:10px" }, t.ledger),
      h("table", {}, ...me.ledger.slice(0, 10).map((e) => h("tr", {}, h("td", {}, L().why[e.reason] || e.reason), h("td", { style: `color:${e.amount < 0 ? "var(--bad)" : "var(--accent)"}` }, money(e.amount)))))));
}

function mapView() {
  const t = L(), me = S.me, w = S.world;
  const dests = S.cat.places.filter((p) => p.id !== me.from);
  const jam = (f) => (f < 1.15 ? "jam1" : f < 1.6 ? "jam2" : "jam3");
  return h("div", { class: "grid" },
    h("div", { class: "card" }, h("h3", {}, t.map),
      me.travel ? h("p", {}, `${t.traveling} ${placeName(me.travel.to)} · ${t[me.travel.mode]} · ${msFmt(me.travel.msLeft)}`) : h("p", {}, `${t.at}: `, h("b", {}, placeName(me.place))),
      h("div", { class: "row" }, h("span", {}, t.commute), ...["walk", "bus", "train", "car"].map((m) => h("button", { class: "btn " + (me.commuteMode === m ? "" : "alt"), onclick: () => act("commute", { mode: m }) }, t[m]))),
      h("table", {}, ...dests.map((d) => h("tr", {}, h("td", {}, nm(d.names)),
        h("td", {}, h("div", { class: "row" }, ...["walk", "bus", "train", "car"].map((m) => h("button", { class: "btn alt", disabled: !!me.travel, onclick: async () => { const r = await act("travel", { to: d.id, mode: m }); if (r) toast(`${t[m]} → ${nm(d.names)}: ${r.result.seconds}${t.seconds}`); } }, t[m])))))))),
    h("div", { class: "card" }, h("h3", {}, t.traffic),
      h("table", {}, ...w.traffic.map((r) => h("tr", {}, h("td", {}, `${placeName(r.a)} ↔ ${placeName(r.b)}`), h("td", { class: "mute" }, r.km + " km"),
        h("td", { class: jam(r.factor) }, `${t.jam} ×${r.factor}`), h("td", { class: "mute" }, `${r.vehicles}/${r.capacity}`))))));
}

function offerRow(b, o, withEat) {
  const t = L();
  let qty = 1;
  const g = good(o.id);
  return h("tr", {}, h("td", {}, itemName(o.id)), h("td", {}, money(o.price)), h("td", {}, o.stock === null ? "∞" : o.stock),
    h("td", {}, h("input", { class: "n", type: "number", min: 1, value: 1, oninput: (e) => (qty = Number(e.target.value)) })),
    h("td", {}, h("div", { class: "row" },
      h("button", { class: "btn", onclick: () => act(g ? "shop-buy" : "service", g ? { businessId: b.id, good: o.id, qty } : { businessId: b.id, service: o.id }) }, t.buy),
      withEat && g?.fullness ? h("button", { class: "btn alt", onclick: () => act("shop-buy", { businessId: b.id, good: o.id, qty, eat: true }) }, t.buyEat) : null)));
}

function shopsView() {
  const t = L(), me = S.me;
  const here = S.shops.filter((b) => b.place === me.place && ["retail", "service"].includes(b.kind));
  return h("div", { class: "grid" },
    h("div", { class: "card", style: "grid-column:1/-1" }, h("h3", {}, `${t.shops} — ${t.at} ${me.place ? placeName(me.place) : "…"}`), here.length ? null : h("p", { class: "mute" }, t.empty)),
    ...here.map((b) => h("div", { class: "card" },
      h("h3", {}, bizTitle(b)),
      h("div", { class: "row" }, h("span", { class: "tag " + (b.open ? "ok" : "no") }, b.open ? t.open : t.closed), b.owner ? h("span", { class: "mute" }, `${t.owned}: ${b.owner.name}`) : h("span", { class: "mute" }, t.adminRun)),
      h("table", {}, ...b.offers.map((o) => offerRow(b, o, true))))));
}

function workView() {
  const t = L(), me = S.me;
  const jobs = S.shops.filter((b) => b.vacancyWage && !b.owner || (b.vacancyWage && b.owner && b.owner.id !== me.id));
  const puz = S.puzzle;
  const renderPuz = () => {
    if (!puz) return null;
    const [kind, data] = puz.prompt.split(":");
    let ans = "";
    return h("div", {}, h("div", { class: "mute" }, t.pz[kind]), h("div", { class: "puz" }, kind === "math" ? data.replace("*", " × ") + " = ?" : data.split(",").join("  ")),
      h("div", { class: "row" }, h("input", { placeholder: t.answer, oninput: (e) => (ans = e.target.value) }),
        h("button", { class: "btn", onclick: async () => { const r = await act("puzzle-answer", { id: puz.id, answer: ans }); S.puzzle = null; if (r) toast(r.result === "win" ? t.won : t.lost); render(); } }, t.send)));
  };
  return h("div", { class: "grid" },
    h("div", { class: "card" }, h("h3", {}, t.job),
      me.job ? h("div", {}, h("p", {}, `${me.job.name} · ${money(me.job.wage)} / ${t.day}`),
        me.shiftToday ? h("p", { class: "tag " + (me.shiftToday === "win" ? "ok" : "no") }, me.shiftToday === "win" ? t.won : t.lost)
          : puz ? renderPuz() : h("button", { class: "btn", onclick: async () => { const r = await act("puzzle-get"); if (r) { S.puzzle = r.result; render(); } } }, t.getPuzzle),
        h("p", {}, h("button", { class: "btn alt", onclick: () => act("quit-job") }, t.quit))) : h("p", { class: "mute" }, t.noJob)),
    h("div", { class: "card" }, h("h3", {}, t.jobs),
      h("table", {}, ...jobs.slice(0, 40).map((b) => h("tr", {}, h("td", {}, bizTitle(b)), h("td", { class: "mute" }, careerName(b.career)), h("td", {}, money(b.vacancyWage)),
        h("td", {}, h("button", { class: "btn", disabled: !!me.job, onclick: () => act("apply-job", { businessId: b.id }) }, t.apply)))))));
}

function bizView() {
  const t = L(), me = S.me;
  const mine = me.businesses;
  const forSale = S.shops.filter((b) => b.adminRun).reduce((m, b) => (m.has(b.type) ? m : m.set(b.type, b)), new Map());
  const card = (b) => {
    const type = typeOf(b.type);
    let wage = 20, amt = 100, supply = { from: "", good: "", qty: 50 }, nameBuf = "";
    const sellers = (g) => S.shops.filter((x) => x.id !== b.id && x.offers.some((o) => o.id === g && (o.stock || 0) > 0));
    const needs = type.makes?.length ? [...new Set(type.makes.flatMap((g) => Object.keys(good(g).recipe.inputs)))] : (type.sells || []);
    return h("div", { class: "card" },
      h("h3", {}, `${b.name} — ${nm(type.names)} (${placeName(b.place)})`),
      h("div", { class: "row" }, h("span", { class: "tag " + (b.open ? "ok" : "no") }, b.open ? t.open : t.closed), h("span", {}, `${t.cashIn}: ${money(b.cash)}`), h("span", { class: "mute" }, `${t.upkeep}: ${money(b.upkeep)} · ${t.revenue}: ${money(b.periodRevenue)} · ${t.costs}: ${money(b.periodCosts)}`)),
      h("h4", {}, t.price), h("table", {}, ...b.offers.map((o) => { const g = good(o.id) || service(o.id); let p = o.price; return h("tr", {}, h("td", {}, itemName(o.id)), h("td", { class: "mute" }, `${t.wholesale} ${money(g.wholesale ?? g.ref)} · ${t.band} ${money(g.min)}–${money(g.max)}`), h("td", {}, o.stock === null ? "" : "×" + o.stock),
        h("td", {}, h("input", { class: "n", type: "number", step: "0.01", value: o.price, oninput: (e) => (p = Number(e.target.value)) })), h("td", {}, h("button", { class: "btn alt", onclick: () => act("set-price", { businessId: b.id, good: o.id, price: p }) }, t.setPrice)), h("td", { class: "mute" }, b.soldToday[o.id] ? `${t.sold}: ${b.soldToday[o.id]}` : "")); })),
      h("h4", {}, t.staff + ` (${b.staff.length}/${b.slots})`),
      h("table", {}, ...b.staff.map((s) => h("tr", {}, h("td", {}, s.kind === "npc" ? "NPC" : s.playerName), h("td", {}, money(s.wage)), h("td", {}, h("button", { class: "btn bad", onclick: () => act("fire", { businessId: b.id, staffId: s.id }) }, t.fire))))),
      h("div", { class: "row" }, h("input", { class: "n", type: "number", value: wage, oninput: (e) => (wage = Number(e.target.value)) }),
        h("button", { class: "btn", onclick: () => act("hire-npc", { businessId: b.id, wage }) }, t.hire),
        h("button", { class: "btn alt", onclick: () => act("vacancy", { businessId: b.id, wage: b.vacancyWage ? null : wage }) }, b.vacancyWage ? "✕ " + t.vacancy : t.vacancy)),
      h("h4", {}, t.cashIn),
      h("div", { class: "row" }, h("input", { class: "n", type: "number", value: amt, oninput: (e) => (amt = Number(e.target.value)) }),
        h("button", { class: "btn", onclick: () => act("deposit", { businessId: b.id, amount: amt }) }, t.deposit), h("button", { class: "btn alt", onclick: () => act("withdraw", { businessId: b.id, amount: amt }) }, t.withdraw)),
      h("h4", {}, t.supplies),
      h("div", { class: "mute" }, Object.entries(b.stock).map(([g, q]) => `${itemName(g)} ×${q}`).join(" · ")),
      h("div", { class: "row" },
        h("select", { onchange: (e) => { supply.good = e.target.value; supply.from = ""; render(); } }, h("option", { value: "" }, "—"), ...needs.map((g) => h("option", { value: g, selected: g === supply.good }, itemName(g)))),
        h("select", { onchange: (e) => (supply.from = e.target.value) }, ...sellers(supply.good).sort((x, y) => x.offers.find((o) => o.id === supply.good).price - y.offers.find((o) => o.id === supply.good).price).slice(0, 12).map((s) => h("option", { value: s.id }, `${bizTitle(s)} — ${money(s.offers.find((o) => o.id === supply.good).price)}`))),
        h("input", { class: "n", type: "number", value: supply.qty, oninput: (e) => (supply.qty = Number(e.target.value)) }),
        h("button", { class: "btn", onclick: () => { const sel = $("#sup-" + b.id); void sel; act("buy-supply", { businessId: b.id, from: supply.from || sellers(supply.good)[0]?.id, good: supply.good, qty: supply.qty }); } }, t.buy)),
      h("p", {}, h("button", { class: "btn bad", onclick: () => act("sell-business", { businessId: b.id }) }, t.sellBiz)));
  };
  return h("div", { class: "grid" },
    h("div", { class: "card", style: "grid-column:1/-1" }, h("h3", {}, t.myBiz), mine.length ? null : h("p", { class: "mute" }, t.none)),
    ...mine.map(card),
    h("div", { class: "card", style: "grid-column:1/-1" }, h("h3", {}, t.buyBiz),
      h("table", {}, ...[...forSale.values()].sort((a, b) => a.price - b.price).map((b) => { let nameBuf = ""; return h("tr", {}, h("td", {}, nm(typeOf(b.type).names)), h("td", { class: "mute" }, placeName(b.place)), h("td", {}, money(b.price)),
        h("td", {}, h("input", { placeholder: t.bizName, maxlength: 30, oninput: (e) => (nameBuf = e.target.value) })), h("td", {}, h("button", { class: "btn", disabled: b.price > me.cash, onclick: () => act("buy-business", { businessId: b.id, name: nameBuf }) }, t.buy))); })),
      h("p", { class: "mute" }, t.planned + ": " + S.cat.planned.join(", "))));
}

function lawView() {
  const t = L(), me = S.me, r = S.world.rules;
  return h("div", { class: "grid" },
    me.jail && h("div", { class: "card", style: "border-color:var(--bad)" }, h("h3", {}, t.jail), h("p", {}, `${me.jail.daysLeft} ${t.daysLeft}`), h("button", { class: "btn bad", onclick: () => act("bail") }, `${t.bail} ${money(me.jail.bail)}`)),
    h("div", { class: "card" }, h("h3", {}, t.bills), me.bills.length ? h("table", {}, ...me.bills.map((b) => h("tr", {}, h("td", {}, L().why["tax." + b.kind]), h("td", {}, money(b.total)), h("td", { class: "mute" }, `+${b.age}`), h("td", {}, h("button", { class: "btn", onclick: () => act("pay-tax", { billId: b.id }) }, t.pay))))) : h("p", { class: "mute" }, t.noBills),
      h("label", {}, h("input", { type: "checkbox", checked: me.autoPay, onchange: (e) => act("autopay", { on: e.target.checked }) }), " " + t.autopay), h("p", { class: "mute" }, `${t.offences}: ${me.offences}`)),
    h("div", { class: "card" }, h("h3", {}, t.rules),
      h("pre", { class: "mute", style: "white-space:pre-wrap;margin:0" }, JSON.stringify({ tax: r.tax, law: r.law, fares: r.fares, rent: r.homeRent, puzzle: r.puzzle }, null, 1))));
}

function rankView() {
  const t = L();
  const list = (rows, key) => h("table", {}, ...rows.map((r, i) => h("tr", {}, h("td", {}, i + 1), h("td", {}, r.name), h("td", {}, key === "netWorth" ? money(r.netWorth) : r.reputation))));
  return h("div", { class: "grid" }, h("div", { class: "card" }, h("h3", {}, t.richest), S.board ? list(S.board.richest, "netWorth") : null),
    h("div", { class: "card" }, h("h3", {}, t.rep), S.board ? list(S.board.reputation, "rep") : null));
}

function adminView() {
  const t = L();
  let patch = '{"tax":{"incomePct":5}}', pid = "petrol", pj = '{"ref":2.4}';
  return h("div", { class: "grid" },
    h("div", { class: "card" }, h("h3", {}, t.admin),
      h("div", { class: "row" }, h("input", { type: "password", placeholder: t.adminKey, oninput: (e) => (S.adminKey = e.target.value) }),
        h("button", { class: "btn", onclick: async () => { try { S.admin = await api("/api/admin/overview", { admin: true }); render(); } catch (e) { toast(errText(e)); } } }, t.load)),
      S.admin && h("pre", { class: "mute", style: "white-space:pre-wrap" }, JSON.stringify({ day: S.admin.day, players: S.admin.players, owned: S.admin.businessesOwned, jailed: S.admin.jailed, treasury: S.admin.treasury, npcSales: S.admin.npcSales }, null, 1))),
    S.admin && h("div", { class: "card" }, h("h3", {}, t.patch), h("textarea", { rows: 4, style: "width:100%", oninput: (e) => (patch = e.target.value) }, patch),
      h("button", { class: "btn", onclick: async () => { try { await api("/api/admin/settings", { method: "PUT", body: JSON.parse(patch), admin: true }); S.admin = await api("/api/admin/overview", { admin: true }); toast(t.ok); render(); } catch (e) { toast(e.error ? errText(e) : String(e)); } } }, t.apply2),
      h("h3", {}, t.priceFor), h("div", { class: "row" }, h("input", { value: pid, oninput: (e) => (pid = e.target.value) }), h("input", { value: pj, oninput: (e) => (pj = e.target.value) }),
        h("button", { class: "btn", onclick: async () => { try { await api("/api/admin/price/" + encodeURIComponent(pid), { method: "PUT", body: JSON.parse(pj), admin: true }); S.cat = await api("/api/catalogue"); toast(t.ok); } catch (e) { toast(e.error ? errText(e) : String(e)); } } }, t.apply2))),
    S.admin && h("div", { class: "card" }, h("pre", { class: "mute", style: "white-space:pre-wrap;margin:0" }, JSON.stringify(S.admin.settings, null, 1))));
}

async function loadGov() { try { S.gov = await api("/api/gov"); } catch { /* not ready */ } }
async function loadJustice() {
  try { [S.just, S.here] = await Promise.all([api("/api/justice"), api("/api/here")]); } catch { /* not ready */ }
}
const ofc = (o) => L().g.off[o];

function govView() {
  const t = L(), g = S.gov, me = S.me;
  if (!g) return h("p", { class: "mute" }, "…");
  const mine = new Set(g.myOffices);
  const e = g.election;
  const num = (v, set) => h("input", { class: "n", type: "number", step: "0.1", value: v, oninput: (ev) => set(Number(ev.target.value)) });
  let tax = { ...g.tax }, bud = { ...g.budget.salary }, patrol = g.budget.patrol;
  const doAct = async (n, b) => { const r = await act(n, b); await loadGov(); render(); return r; };
  return h("div", { class: "grid" },
    h("div", { class: "card" }, h("h3", {}, t.g.treasury), h("div", { class: "puz" }, money(g.treasury)), h("div", { class: "mute" }, `${t.g.collected}: ${money(g.collected)}`),
      g.daysToTermEnd !== null && h("div", { class: "mute" }, `${t.g.term} ${g.daysToTermEnd} ${t.g.days}`), !g.isAdult && h("p", { class: "tag w" }, t.g.adultOnly)),
    h("div", { class: "card" }, h("h3", {}, t.g.powers), h("table", {}, ...g.offices.map((o) => h("tr", {}, h("td", {}, h("b", {}, ofc(o.office))),
      h("td", {}, o.holder ? o.holder.name : h("span", { class: "mute" }, t.g.vacant)), h("td", { class: "mute" }, t.g.pw[o.office])))),
      g.myOffices.length ? h("p", { class: "tag ok" }, `${t.g.hold}: ${g.myOffices.map(ofc).join(", ")}`) : null),
    h("div", { class: "card" }, h("h3", {}, `${t.g.election} — ${t.g.phase[e.phase]}`),
      e.phase === "idle" && h("div", { class: "mute" }, `${t.g.nextNomination} ${e.daysToNomination} ${t.g.days}`),
      e.phase !== "idle" && h("div", { class: "mute" }, `${e.daysLeft} ${t.g.daysLeft}`),
      e.phase === "nomination" && g.isAdult && h("div", { class: "row" }, ...["president", "finance", "justice", "interior"].map((o) => h("button", { class: "btn alt", onclick: () => doAct("stand", { office: o }) }, `${t.g.stand}: ${ofc(o)}`))),
      ...["president", "finance", "justice", "interior"].map((o) => { const cs = e.candidates.filter((c) => c.office === o);
        return h("div", {}, h("h4", {}, ofc(o)), cs.length ? h("table", {}, ...cs.map((c) => h("tr", {}, h("td", {}, c.name), h("td", {}, e.phase === "voting" && g.canVote ? (e.myVoted.includes(o) ? h("span", { class: "tag ok" }, t.g.voted) : h("button", { class: "btn", onclick: () => doAct("vote", { office: o, candidate: c.playerId }) }, t.g.vote)) : null)))) : h("div", { class: "mute" }, t.g.noCandidates)); })),
    h("div", { class: "card" }, h("h3", {}, t.g.tax), h("div", { class: "mute" }, `${t.g.limits}: ${g.limits.maxIncomePct}% / ${g.limits.maxSalesPct}% / ${g.limits.maxPropertyPct}%`),
      mine.has("president") ? h("div", {}, h("div", { class: "row" }, h("span", {}, t.g.income), num(tax.incomePct, (v) => (tax.incomePct = v)), h("span", {}, t.g.sales), num(tax.salesPct, (v) => (tax.salesPct = v)), h("span", {}, t.g.property), num(tax.propertyPct, (v) => (tax.propertyPct = v))),
        h("button", { class: "btn", onclick: () => doAct("set-tax", tax) }, t.g.setTax)) : h("div", {}, `${t.g.income} ${g.tax.incomePct} · ${t.g.sales} ${g.tax.salesPct} · ${t.g.property} ${g.tax.propertyPct}`)),
    h("div", { class: "card" }, h("h3", {}, t.g.budget),
      mine.has("finance") ? h("div", {}, ...Object.keys(g.budget.salary).map((r) => h("div", { class: "row" }, h("span", { style: "width:140px" }, rname(r)), num(bud[r], (v) => (bud[r] = v)))),
        h("div", { class: "row" }, h("span", { style: "width:140px" }, t.g.patrol), num(patrol, (v) => (patrol = v))),
        h("button", { class: "btn", onclick: () => doAct("set-budget", { salary: bud, patrol }) }, t.g.setBudget))
        : h("table", {}, ...Object.entries(g.budget.salary).map(([r, v]) => h("tr", {}, h("td", {}, rname(r)), h("td", {}, money(v)))), h("tr", {}, h("td", {}, t.g.patrol), h("td", {}, money(g.budget.patrol))))),
    h("div", { class: "card" }, h("h3", {}, t.g.roles),
      g.myService ? h("p", {}, `${t.g.youServe}: `, h("b", {}, rname(g.myService.role)), " ", g.myService.status === "pending" ? h("span", { class: "tag w" }, t.g.pending) : null, " ", h("button", { class: "btn alt", onclick: () => doAct("resign-service", {}) }, t.g.resign)) : null,
      h("table", {}, ...g.roles.map((r) => h("tr", {}, h("td", {}, rname(r.role)), h("td", { class: "mute" }, `${r.active}/${r.cap} ${t.g.cap}`),
        h("td", {}, g.isAdult && !g.myService ? h("button", { class: "btn", onclick: () => doAct("apply-service", { role: r.role }) }, t.g.apply) : null)))),
      g.pending.length ? h("div", {}, h("h4", {}, t.g.applications), ...g.pending.map((a) => h("div", { class: "row" }, `${a.name} — ${rname(a.role)}`,
        h("button", { class: "btn", onclick: () => doAct("decide-service", { playerId: a.playerId, approve: true }) }, t.g.approve), h("button", { class: "btn bad", onclick: () => doAct("decide-service", { playerId: a.playerId, approve: false }) }, t.g.reject)))) : null),
    h("div", { class: "card" }, h("h3", {}, t.g.newsTitle), ...g.news.slice(0, 15).map((n) => h("div", { class: "mute" }, `· ${t.day} ${n.day}: ${newsText(n)}`))));
}

function justiceView() {
  const t = L(), j = S.just, me = S.me;
  if (!j) return h("p", { class: "mute" }, "…");
  const cname = (k) => t.g.crime[k];
  const doAct = async (n, b) => { const r = await act(n, b); await loadJustice(); render(); return r; };
  let kind = "pickpocket", target = "";
  const shopsHere = S.shops.filter((b) => b.place === me.place && b.owner?.id !== me.id);
  const evbar = (v) => h("div", { class: "bar", title: String(v) }, h("i", { style: `width:${v}%` }));
  const iv = S.iv;
  return h("div", { class: "grid" },
    h("div", { class: "card" }, h("h3", {}, t.j.crimeTitle), h("p", { class: "mute" }, t.j.crimeWarn),
      me.ageBand !== "adult" ? h("p", { class: "tag w" }, t.g.adultOnly) : h("div", {},
        h("div", { class: "row" }, h("select", { onchange: (e) => { kind = e.target.value; render(); } }, ...["pickpocket", "rob_shop", "embezzle"].map((k) => h("option", { value: k, selected: k === kind }, cname(k)))),
          h("select", { onchange: (e) => (target = e.target.value) }, h("option", { value: "" }, "—"), ...S.here.map((x) => h("option", { value: x.id }, `${t.j.pick}: ${x.name}`)), ...shopsHere.map((b) => h("option", { value: b.id }, `${t.j.pickShop}: ${b.name}`))),
          h("button", { class: "btn bad", disabled: !j.canCommit, onclick: async () => { const k = kind === "embezzle" ? "embezzle" : kind; const r = await doAct("crime", { kind: k, target: target || undefined }); if (r) toast(r.result.caught ? t.j.caught : fmt(t.j.success, [money(r.result.amount)])); } }, t.j.commit)))),
    h("div", { class: "card" }, h("h3", {}, t.j.youDid), j.mine.length ? h("table", {}, ...j.mine.map((c) => h("tr", {}, h("td", {}, cname(c.kind)), h("td", { class: "mute" }, `${t.day} ${c.day}`), h("td", {}, c.caught ? "🚨" : money(c.amount)), h("td", { class: "mute" }, t.g.outcome[c.outcome] || t.g.stage[c.status])))) : h("p", { class: "mute" }, t.j.none),
      h("h3", { style: "margin-top:10px" }, t.j.victim), j.victim.length ? h("table", {}, ...j.victim.map((c) => h("tr", {}, h("td", {}, cname(c.kind)), h("td", {}, money(c.amount)), h("td", {}, c.reported ? h("span", { class: "tag ok" }, t.j.reported) : h("button", { class: "btn alt", onclick: () => doAct("report-crime", { crimeId: c.id }) }, t.j.report)), h("td", { class: "mute" }, t.g.outcome[c.outcome] || t.g.stage[c.status])))) : h("p", { class: "mute" }, t.j.none)),
    j.role?.role === "police" && j.role.status === "active" ? h("div", { class: "card" }, h("h3", {}, t.j.policeWork), h("p", { class: "mute" }, t.pzi),
      iv ? h("div", {}, h("div", { class: "puz" }, iv.prompt.split(":")[1].split(",").join("  ") + "  ?"), (() => { let a = ""; return h("div", { class: "row" }, h("input", { placeholder: t.answer, oninput: (e) => (a = e.target.value) }),
        h("button", { class: "btn", onclick: async () => { const r = await doAct("investigate-answer", { id: iv.id, answer: a }); S.iv = null; if (r) toast(r.result === "found" ? t.j.found : t.j.little); await loadJustice(); render(); } }, t.send)); })()) : null,
      j.police.length ? h("table", {}, ...j.police.map((c) => h("tr", {}, h("td", {}, cname(c.kind), h("div", { class: "mute" }, `${placeName(c.place)} · ${t.day} ${c.day}`)), h("td", { style: "width:90px" }, evbar(c.evidence)),
        h("td", {}, h("div", { class: "row" }, h("button", { class: "btn alt", disabled: c.doneToday || !!iv, onclick: async () => { const r = await act("investigate-start", { crimeId: c.id }); if (r) { S.iv = { id: r.result.id, prompt: r.result.prompt }; render(); } } }, c.doneToday ? t.j.done : t.j.investigate),
          h("button", { class: "btn", disabled: !c.canRefer, onclick: () => doAct("refer-case", { crimeId: c.id }) }, t.j.refer)))))) : h("p", { class: "mute" }, t.j.none)) : null,
    j.charging.length ? h("div", { class: "card" }, h("h3", {}, t.j.prosecutorWork), ...j.charging.map((c) => h("div", {}, h("div", {}, h("b", {}, c.accused), ` — ${cname(c.kind)} · ${t.j.evidence}`), evbar(c.evidence),
      h("div", { class: "mute" }, `${c.voted}/${c.seats} ${t.j.votes} · ${c.daysLeft} ${t.g.daysLeft}`), h("div", { class: "row" }, h("button", { class: "btn bad", onclick: () => doAct("vote-charge", { caseId: c.id, vote: "charge" }) }, t.j.charge), h("button", { class: "btn alt", onclick: () => doAct("vote-charge", { caseId: c.id, vote: "drop" }) }, t.j.drop))))) : null,
    j.trials.length ? h("div", { class: "card" }, h("h3", {}, t.j.judgeWork), ...j.trials.map((c) => { let days = c.penal.min; return h("div", {}, h("div", {}, h("b", {}, c.accused), ` — ${cname(c.kind)} · ${t.j.evidence}`), evbar(c.evidence),
      h("div", { class: "mute" }, `${t.j.sentenceRange}: ${c.penal.min}–${c.penal.max} · ${c.voted}/${c.seats} ${t.j.votes} · ${c.daysLeft} ${t.g.daysLeft}`),
      h("div", { class: "row" }, h("input", { class: "n", type: "number", min: c.penal.min, max: c.penal.max, value: days, oninput: (e) => (days = Number(e.target.value)) }),
        h("button", { class: "btn bad", onclick: () => doAct("vote-verdict", { caseId: c.id, verdict: "guilty", days }) }, t.j.guilty), h("button", { class: "btn alt", onclick: () => doAct("vote-verdict", { caseId: c.id, verdict: "not_guilty" }) }, t.j.notGuilty))); })) : null,
    !j.role && me.ageBand === "adult" ? h("div", { class: "card" }, h("p", { class: "mute" }, t.j.join)) : null,
    h("div", { class: "card" }, h("h3", {}, t.j.recent), j.recent.length ? h("table", {}, ...j.recent.map((r) => h("tr", {}, h("td", {}, r.accused), h("td", {}, cname(r.kind)), h("td", {}, r.result === "guilty" ? `${t.j.resultGuilty} · ${r.sentence} ${t.g.days}` : t.j.resultNot)))) : h("p", { class: "mute" }, t.j.none),
      h("h4", {}, t.j.rules), h("div", { class: "mute" }, `${t.j.evidence}: ${j.rules.referMin} → ${j.rules.chargeMin} → ${j.rules.convictMin}`)));
}

const TABS = ["home", "map", "shops", "work", "business", "gov", "justice", "law", "ranking", "admin"];
function render() {
  const app = $("#app");
  const scroll = window.scrollY;
  app.replaceChildren();
  document.documentElement.lang = S.lang;
  if (!S.token || !S.me || !S.cat) { app.append(loginView()); return; }
  const t = L();
  const views = { home: homeView, map: mapView, shops: shopsView, work: workView, business: bizView, gov: govView, justice: justiceView, law: lawView, ranking: rankView, admin: adminView };
  app.append(header(),
    h("nav", {}, ...TABS.map((k) => h("button", { class: S.tab === k ? "on" : "", onclick: async () => { S.tab = k; if (k === "ranking") S.board = await api("/api/leaderboard"); if (k === "gov") await loadGov(); if (k === "justice") await loadJustice(); render(); } }, t[k] + (k === "law" && S.me.bills.length ? " ●" : "")))),
    h("main", {}, S.me.jail && S.tab !== "law" ? h("div", { class: "card", style: "border-color:var(--bad)" }, `${t.jail}: ${S.me.jail.daysLeft} ${t.daysLeft}`) : null, views[S.tab]()));
  window.scrollTo(0, scroll);
}

setInterval(() => { if (S.token && !document.hidden && !document.activeElement?.matches?.("input,select,textarea")) refresh(); }, 6000);
setInterval(() => { const el = document.querySelector("header span:nth-child(5)"); void el; }, 1000);
refresh();
