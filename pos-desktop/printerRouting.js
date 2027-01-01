// Counter (bill) printer choice. Bills must NEVER fall back to the new Wi-Fi printer:
// if Windows default / saved name is that Wi-Fi printer, pick another real printer or fail loudly.
const VIRTUAL = /pdf|xps|onenote|fax|send to|microsoft print/i;
function isWifiPrinterName(name, wifiIp) {
  const n = String(name || "").toLowerCase();
  if (!n) return false;
  if (wifiIp && n.includes(String(wifiIp).toLowerCase())) return true;
  if (n.includes("192.168.1.108") || n.includes("192.168.1.79")) return true;
  if (/hf-?lpt230|lpt230|printer003/.test(n)) return true;
  return false;
}
// printers: [{name,isDefault}] -> {name, source} or {error}
function chooseCounterPrinter(printers, savedName, wifiIp) {
  const list = (printers || []).filter((p) => p && p.name && !VIRTUAL.test(p.name));
  const saved = String(savedName || "").trim();
  if (saved) {
    if (isWifiPrinterName(saved, wifiIp)) return { error: `saved counter printer "${saved}" is the Wi-Fi printer — choose the USB counter printer in POS card` };
    const hit = list.find((p) => p.name === saved);
    if (hit) return { name: hit.name, source: "saved" };
    if (list.length) return { error: `saved counter printer "${saved}" not found. Windows printers: ${list.map((p) => p.name).join(", ")}` };
    return { name: saved, source: "saved-unlisted" };
  }
  const real = list.filter((p) => !isWifiPrinterName(p.name, wifiIp));
  const def = list.find((p) => p.isDefault);
  if (def && real.includes(def)) return { name: def.name, source: "windows-default" };
  if (real.length) return { name: real[0].name, source: def ? "auto-not-wifi-default" : "auto-first" };
  if (list.length) return { error: `only Wi-Fi/virtual printer found (${list.map((p) => p.name).join(", ")}) — bill blocked, not sent to Wi-Fi. Connect/choose USB counter printer` };
  return { error: "no Windows printer found — bill blocked, not sent to Wi-Fi printer" };
}
module.exports = { chooseCounterPrinter, isWifiPrinterName };
