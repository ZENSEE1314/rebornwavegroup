// Counter (bill) printer choice. Bills must NEVER fall back to the new Wi-Fi printer,
// but a stale saved name (driver renamed / USB re-plugged as "(Copy 1)") must not
// dead-block the counter either: auto-pick the best real USB/receipt printer and say so.
const VIRTUAL = /pdf|xps|onenote|fax|send to|microsoft print/i;
function isWifiPrinterName(name, wifiIp) {
  const n = String(name || "").toLowerCase();
  if (!n) return false;
  if (wifiIp && n.includes(String(wifiIp).toLowerCase())) return true;
  if (n.includes("192.168.1.108") || n.includes("192.168.1.79")) return true;
  if (/hf-?lpt230|lpt230|printer003/.test(n)) return true;
  return false;
}
const norm = (s) => String(s || "").toLowerCase().replace(/\(copy \d+\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();
function score(p) {
  const n = String(p.name || "").toLowerCase();
  let s = 0;
  if (/e11|n32/.test(n)) s += 50;
  if (/pos|receipt|thermal|80mm|xp-|gp-|rp\d|tm-|usb/.test(n)) s += 20;
  if (p.isDefault) s += 10;
  return s;
}
function bestReal(list, wifiIp) {
  const real = list.filter((p) => !isWifiPrinterName(p.name, wifiIp));
  return real.sort((a, b) => score(b) - score(a))[0] || null;
}
function chooseCounterPrinter(printers, savedName, wifiIp) {
  const list = (printers || []).filter((p) => p && p.name && !VIRTUAL.test(p.name));
  const saved = String(savedName || "").trim();
  if (saved && !isWifiPrinterName(saved, wifiIp)) {
    const hit = list.find((p) => p.name === saved) || (norm(saved) ? list.find((p) => norm(p.name) === norm(saved)) : null);
    if (hit) return { name: hit.name, source: hit.name === saved ? "saved" : "saved-renamed", status: hit.status };
    if (!list.length) return { name: saved, source: "saved-unlisted" };
    const pick = bestReal(list, wifiIp);
    if (pick) return { name: pick.name, source: "saved-missing-autopick", status: pick.status, warning: `saved counter printer "${saved}" not found in Windows — auto-picked "${pick.name}". Check picker in POS card` };
  }
  if (saved && isWifiPrinterName(saved, wifiIp)) {
    const pick = bestReal(list, wifiIp);
    if (pick) return { name: pick.name, source: "saved-wifi-autopick", status: pick.status, warning: `saved counter printer "${saved}" is the Wi-Fi printer — auto-picked "${pick.name}" for bills` };
    return { error: `saved counter printer "${saved}" is the Wi-Fi printer and no USB counter printer found — bill blocked, not sent to Wi-Fi` };
  }
  const pick = bestReal(list, wifiIp);
  if (pick) {
    const def = list.find((p) => p.isDefault);
    return { name: pick.name, source: def && isWifiPrinterName(def.name, wifiIp) ? "auto-not-wifi-default" : (pick.isDefault ? "windows-default" : "auto-best"), status: pick.status };
  }
  if (list.length) return { error: `only Wi-Fi/virtual printer found (${list.map((p) => p.name).join(", ")}) — bill blocked, not sent to Wi-Fi. Connect USB counter printer (main printer self-test OK = check USB cable/Windows queue)` };
  return { error: "no Windows printer found — bill blocked, not sent to Wi-Fi printer. Main printer self-test OK = check USB cable + Windows Printers list" };
}
// Windows printer status bitmask (PRINTER_STATUS_*): only states that cannot print paper.
function printerStatusProblem(status) {
  const n = Number(status) || 0;
  const bad = [[1, "PAUSED"], [128, "OFFLINE"], [16, "PAPER OUT"], [8, "PAPER JAM"], [64, "PAPER PROBLEM"], [4096, "NOT AVAILABLE"], [4194304, "DOOR OPEN"], [2, "ERROR"]];
  const hit = bad.filter(([bit]) => n & bit).map(([, label]) => label);
  return hit.length ? hit.join(" + ") : "";
}
module.exports = { chooseCounterPrinter, isWifiPrinterName, printerStatusProblem };
