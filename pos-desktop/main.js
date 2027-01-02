// Reborn POS for Windows (7 and newer): opens the POS full screen, prints receipts silently on the chosen printer and opens the cash drawer
// straight over the network. Everything else is the normal web POS (rebornwave.group/pos): the same login, the same screens.
const { app, BrowserWindow, Menu, ipcMain, powerSaveBlocker, screen, shell } = require("electron");
const fs = require("fs");
const net = require("net");
const path = require("path");
const { printDirect, renderEscPosBytes, sendRawToWindowsPrinter } = require("./escpos");
const { chooseCounterPrinter, isWifiPrinterName, printerStatusProblem } = require("./printerRouting");
const APP_VERSION = "1.3.10"; // bills counter-only forced; keep in step with package.json + preload printerRouting
const { createSongBridge } = require("./songBridge");

const DEFAULT_URL = "https://rebornwave.group/pos";
const PRINTER_PORT = 9100; // raw printing port of a network receipt printer
// ESC p m t1 t2 = "open the cash drawer": a pulse of t1 x 2 ms on the drawer socket's pin m (0 = pin 2, 1 = pin 5). Drawers are wired to one or the other and many need a
// pulse longer than the 50 ms default, so both pins get a 100 ms pulse.
const DRAWER_PULSE = 0x32;
const DRAWER_KICK = Buffer.from([0x1b, 0x70, 0x00, DRAWER_PULSE, 0xfa, 0x1b, 0x70, 0x01, DRAWER_PULSE, 0xfa]);
const DRAWER_TIMEOUT_MS = 3000;
const PRINT_WINDOW_MS = 20000;

const configFile = () => path.join(app.getPath("userData"), "config.json");
const DEFAULTS = { url: DEFAULT_URL, printerName: "", counterPrinterIp: "", wifiPrinterIp: "192.168.1.108", drawerIp: "192.168.1.108", fullScreen: true, directPrint: true, printWidthMm: 72, mainPrintWidthMm: 48, printLeftMm: 0 }; // counter = USB/default Windows (or counterPrinterIp); new HF-LPT230 Wi-Fi = wifiPrinterIp
const cleanPrivateIp = (value) => { const ip = String(value ?? "").trim(); const parts = ip.split("."); const valid = parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255) && (Number(parts[0]) === 10 || (Number(parts[0]) === 172 && Number(parts[1]) >= 16 && Number(parts[1]) <= 31) || (Number(parts[0]) === 192 && Number(parts[1]) === 168)); return valid ? parts.map((part) => String(Number(part))).join(".") : ""; };
const readConfig = () => { try { const c = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(configFile(), "utf8")) }; c.wifiPrinterIp = cleanPrivateIp(c.wifiPrinterIp) || cleanPrivateIp(c.drawerIp) || DEFAULTS.wifiPrinterIp; c.drawerIp = c.wifiPrinterIp; c.counterPrinterIp = cleanPrivateIp(c.counterPrinterIp); if (c.counterPrinterIp === c.wifiPrinterIp) c.counterPrinterIp = ""; return c; } catch { return { ...DEFAULTS }; } };
const writeConfig = (next) => { fs.mkdirSync(path.dirname(configFile()), { recursive: true }); fs.writeFileSync(configFile(), JSON.stringify({ ...readConfig(), ...next }, null, 2)); };
// One-time move to the venue Wi-Fi printer: old installs saved an empty address / direct print off /
// 58 mm width, which would otherwise override the new defaults forever. A later deliberate change sticks.
function migrateNetworkPrinter() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(configFile(), "utf8")); } catch { /* first start */ }
  if (saved.networkPrinterV6) return;
  writeConfig({
    networkPrinterV1: true,
    networkPrinterV2: true,
    networkPrinterV3: true,
    networkPrinterV4: true,
    networkPrinterV5: true,
    networkPrinterV6: true,
    mainPrintWidthMm: Number(saved.mainPrintWidthMm) >= 20 && Number(saved.mainPrintWidthMm) <= 72 ? Number(saved.mainPrintWidthMm) : 48,
    printerName: isWifiPrinterName(saved.printerName, saved.wifiPrinterIp || DEFAULTS.wifiPrinterIp) ? "" : (saved.printerName || ""),
    counterPrinterIp: cleanPrivateIp(saved.counterPrinterIp) !== (cleanPrivateIp(saved.wifiPrinterIp) || DEFAULTS.wifiPrinterIp) ? cleanPrivateIp(saved.counterPrinterIp) : "",
    // .79 was the first DHCP address; the printer now lives at .108 on Reborn wave house.
    wifiPrinterIp: !saved.wifiPrinterIp || saved.wifiPrinterIp === "192.168.1.79" || saved.drawerIp === "192.168.1.79" ? DEFAULTS.wifiPrinterIp : saved.wifiPrinterIp,
    drawerIp: !saved.drawerIp || saved.drawerIp === "192.168.1.79" ? DEFAULTS.drawerIp : saved.drawerIp,
    directPrint: saved.directPrint === true ? true : DEFAULTS.directPrint,
    printWidthMm: Number(saved.printWidthMm) > 48 ? Number(saved.printWidthMm) : DEFAULTS.printWidthMm,
  });
}

let main = null;
let settings = null;
let songBridge = null;
let sleepBlocker = null;

const posOrigin = () => new URL(readConfig().url || DEFAULT_URL).origin;
// Only the POS site itself may link or read the song system, not another page that ends up in a window.
const isFromPos = (event) => { try { return new URL(event.senderFrame.url).origin === posOrigin(); } catch { return false; } };

// On: the song program runs and the PC is kept awake (a sleeping PC stops the songs). The link is remembered, so it starts again with Windows.
function runSongSystem() {
  const { song } = readConfig();
  if (sleepBlocker !== null) { powerSaveBlocker.stop(sleepBlocker); sleepBlocker = null; }
  if (!song) { songBridge.stop(); return; }
  sleepBlocker = powerSaveBlocker.start("prevent-app-suspension");
  Promise.resolve().then(() => songBridge.start({ ...song, cloudUrl: posOrigin() })).catch((error) => console.error("song system", error));
}

function openMain() {
  const config = readConfig();
  main = new BrowserWindow({
    width: 1280, height: 800, fullscreen: !!config.fullScreen, autoHideMenuBar: true, backgroundColor: "#0a0714", title: "Reborn POS",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  main.loadURL(config.url || DEFAULT_URL);
  // Links to other sites (a map, WhatsApp) open in the normal browser, not inside the cash register.
  main.webContents.setWindowOpenHandler(({ url }) => {
    // The Install / Update POS app button: download the installer in the normal browser, never inside the register.
    // ("/pos-app" also starts with the POS url ".../pos", so this check must come first.)
    try { const u = new URL(url); if (u.pathname === "/pos-app" || (u.hostname === "github.com" && u.pathname.endsWith("/RebornPOS-Setup.exe"))) { shell.openExternal(url); return { action: "deny" }; } } catch { /* fall through */ }
    if (!url.startsWith(config.url || DEFAULT_URL)) { shell.openExternal(url); return { action: "deny" }; }
    // The customer screen goes full screen on the second monitor (the one facing the customer); with one monitor it is a normal window.
    if (new URL(url).pathname === "/customer") {
      const others = screen.getAllDisplays().filter((display) => display.id !== screen.getDisplayMatching(main.getBounds()).id);
      const target = others[0];
      return { action: "allow", overrideBrowserWindowOptions: target
        ? { x: target.bounds.x, y: target.bounds.y, width: target.bounds.width, height: target.bounds.height, fullscreen: true, autoHideMenuBar: true, backgroundColor: "#05030c" }
        : { width: 1024, height: 768, autoHideMenuBar: true, backgroundColor: "#05030c" } };
    }
    return { action: "allow" };
  });
  // Belt-and-braces: an installer download started inside the register is handed to the normal browser instead of being swallowed.
  main.webContents.session.on("will-download", (event, item) => { const u = item.getURL(); if (u.includes("RebornPOS-Setup.exe")) { event.preventDefault(); shell.openExternal(u); } });
  main.webContents.on("did-fail-load", (_event, _code, _text, _url, isMainFrame) => { if (isMainFrame) setTimeout(() => main && main.loadURL(readConfig().url || DEFAULT_URL), 5000); });
  main.on("closed", () => { main = null; });
}

function openSettings() {
  if (settings) { settings.focus(); return; }
  settings = new BrowserWindow({ width: 520, height: 560, parent: main || undefined, modal: !!main, autoHideMenuBar: true, title: "Reborn POS settings", webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false } });
  settings.loadFile(path.join(__dirname, "settings.html"));
  settings.on("closed", () => { settings = null; });
}

// A receipt: loaded into a hidden window and printed with no dialog on the chosen printer (the default one when none is chosen).
async function printHtml(html, target = "counter") {
  const config = readConfig();
  const wifiIp = config.wifiPrinterIp || config.drawerIp;
  const counterIp = config.counterPrinterIp && config.counterPrinterIp !== wifiIp ? config.counterPrinterIp : "";
  if (target === "wifi") {
    if (!wifiIp) return { ok: false, error: "no Wi-Fi printer address set", target, version: APP_VERSION };
    const r = await printDirect(html, { host: wifiIp, widthMm: Number(config.printWidthMm) || 48, leftMm: Number(config.printLeftMm) || 0 }).catch((e) => ({ ok: false, error: String(e.message || e) }));
    return { ...r, target, printer: `Wi-Fi ${wifiIp}:9100`, version: APP_VERSION };
  }
  // COUNTER / BILL: never Wi-Fi IP, never Wi-Fi-named Windows printer, no silent fallback.
  let ipWarning = "";
  if (counterIp && config.directPrint) {
    const r = await printDirect(html, { host: counterIp, widthMm: Number(config.mainPrintWidthMm) || 48, leftMm: 0 }).catch((e) => ({ ok: false, error: String(e.message || e) }));
    if (r.ok) return { ...r, target, printer: `Counter IP ${counterIp}:9100`, version: APP_VERSION };
    ipWarning = `counter IP ${counterIp}:9100 failed (${r.error || "no answer"}) — fell back to USB counter printer; clear Counter IP in POS card if main printer is USB`;
  }
  let printers = [];
  try { printers = main ? (await main.webContents.getPrintersAsync()).map((p) => ({ name: p.name, isDefault: !!p.isDefault, status: p.status })) : []; } catch { /* chooseCounterPrinter errors loudly */ }
  const choice = chooseCounterPrinter(printers, config.printerName, wifiIp);
  if (choice.error) return { ok: false, error: choice.error, target, version: APP_VERSION, printers: printers.map((p) => p.name) };
  const statusProblem = printerStatusProblem(choice.status);
  if (statusProblem) return { ok: false, error: `front printer "${choice.name}" is ${statusProblem} in Windows — open Windows Printers, resume/clear queue, check USB/paper, then Test main printer`, target, printer: choice.name, printerStatus: choice.status, version: APP_VERSION };
  if (choice.name !== config.printerName) writeConfig({ printerName: choice.name }); // persist auto-pick so picker shows it
  // Front paper is narrower than kitchen 80mm: same clean ESC/POS raster as kitchen,
  // at front width (48mm print area for 58mm paper), raw through spooler bypassing driver N-up.
  try {
    const bytes = await renderEscPosBytes(html, { widthMm: Number(config.mainPrintWidthMm) || 48, leftMm: 0 });
    const raw = await sendRawToWindowsPrinter(choice.name, bytes);
    if (raw.ok) return { ok: true, target, printer: `${choice.name} (raw ESC/POS ${Number(config.mainPrintWidthMm) || 48}mm)`, source: choice.source, warning: [ipWarning, choice.warning].filter(Boolean).join("; "), printerStatus: choice.status, version: APP_VERSION };
    // Raw bytes may already have printed even when spooler reports error/timeout:
    // NEVER fall back to driver HTML after a raw send attempt (Zen got raw bill + duplicated HTML bill).
    return { ok: false, error: `raw front print sent but not confirmed (${raw.error}) — check paper before reprinting, no second copy sent`, target, printer: choice.name, source: choice.source, warning: [ipWarning, choice.warning].filter(Boolean).join("; "), printerStatus: choice.status, version: APP_VERSION };
  } catch (e) { ipWarning = [ipWarning, `raw front render failed before sending (${e.message || e}) — fell back to driver print`].filter(Boolean).join("; "); }
  return new Promise((resolve) => {
    const win = new BrowserWindow({ show: false, webPreferences: { offscreen: false, sandbox: true } });
    const timer = setTimeout(() => { win.destroy(); resolve({ ok: false, error: "timeout", target, printer: choice.name, version: APP_VERSION }); }, PRINT_WINDOW_MS);
    win.webContents.on("did-fail-load", (_e, code, desc) => { clearTimeout(timer); win.destroy(); resolve({ ok: false, error: `print page failed to load (${desc || code})`, target, printer: choice.name, version: APP_VERSION }); });
    win.webContents.on("did-finish-load", async () => {
      try { await win.webContents.executeJavaScript("Promise.race([Promise.all([...document.images].map(i=>i.complete?1:new Promise(r=>{i.onload=i.onerror=r}))),new Promise(r=>setTimeout(r,4000))])"); } catch {}
      const done = (ok, reason, retried) => { clearTimeout(timer); win.destroy(); resolve({ ok, error: ok ? "" : `${reason || "printer refused"} on "${choice.name}"${retried ? " (also retried with driver paper size)" : ""} — check Windows Printers queue (paused/offline/stuck jobs), USB cable, paper`, target, printer: choice.name, source: choice.source, warning: [ipWarning, choice.warning, retried && ok ? "driver rejected 80x297mm page, printed with driver paper size" : ""].filter(Boolean).join("; "), printerStatus: choice.status, version: APP_VERSION }); };
      // Force ONE page per sheet, one copy, simplex: a driver preference saved as
      // 2 pages/sheet (N-up) shrank the whole bill into two duplicated columns side by side.
      const oneUp = { silent: true, printBackground: true, deviceName: choice.name, margins: { marginType: "none" }, landscape: false, pagesPerSheet: 1, copies: 1, collate: false, duplexMode: "simplex" };
      win.webContents.print(oneUp, (ok, reason) => done(ok, reason, false));
    });
    win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  });
}

function openDrawer() {
  const { drawerIp } = readConfig();
  return new Promise((resolve) => {
    if (!drawerIp) { resolve({ ok: false, error: "no printer address set" }); return; }
    const socket = net.connect({ host: drawerIp, port: PRINTER_PORT, timeout: DRAWER_TIMEOUT_MS });
    socket.on("connect", () => socket.end(DRAWER_KICK, () => resolve({ ok: true })));
    socket.on("timeout", () => { socket.destroy(); resolve({ ok: false, error: "the printer did not answer" }); });
    socket.on("error", (error) => resolve({ ok: false, error: error.code || String(error) }));
  });
}

ipcMain.handle("reborn:print", (_event, html, target) => printHtml(String(html || ""), target === "wifi" ? "wifi" : "counter"));
ipcMain.handle("reborn:drawer", () => openDrawer());
// The song system key stays inside the app: pages get the settings without it.
const publicConfig = () => { const { song, ...config } = readConfig(); return { ...config, appVersion: APP_VERSION, printerRouting: 6 }; };
ipcMain.handle("reborn:config:get", () => publicConfig());
ipcMain.handle("reborn:song:status", (event) => (isFromPos(event) ? songBridge.status() : null));
ipcMain.handle("reborn:song:set", (event, link) => {
  if (!isFromPos(event)) return null;
  const isLink = !!link && typeof link.token === "string" && !!link.token;
  writeConfig({ song: isLink ? { token: link.token, tenantSlug: String(link.tenantSlug || "") } : null });
  runSongSystem();
  return songBridge.status();
});
ipcMain.handle("reborn:config:set", (_event, next) => {
  const clean = {};
  if (typeof next.url === "string" && /^https?:\/\//.test(next.url.trim())) clean.url = next.url.trim();
  if (typeof next.printerName === "string") clean.printerName = next.printerName;
  for (const key of ["drawerIp", "wifiPrinterIp", "counterPrinterIp"]) if (typeof next[key] === "string") {
    const ip = cleanPrivateIp(next[key]);
    if (key === "counterPrinterIp") clean[key] = ip; // non-IP text = USB main printer, blank
    else if (ip) clean[key] = ip;
  }
  if (clean.wifiPrinterIp) clean.drawerIp = clean.wifiPrinterIp;
  const nextWifi = clean.wifiPrinterIp || clean.drawerIp || readConfig().wifiPrinterIp || readConfig().drawerIp;
  if (clean.counterPrinterIp && clean.counterPrinterIp === nextWifi) clean.counterPrinterIp = "";
  if (clean.drawerIp && !clean.wifiPrinterIp) clean.wifiPrinterIp = clean.drawerIp;
  if (typeof next.fullScreen === "boolean") clean.fullScreen = next.fullScreen;
  if (typeof next.directPrint === "boolean") clean.directPrint = next.directPrint;
  if (Number(next.printWidthMm) >= 20 && Number(next.printWidthMm) <= 80) clean.printWidthMm = Number(next.printWidthMm);
  if (Number(next.mainPrintWidthMm) >= 20 && Number(next.mainPrintWidthMm) <= 72) clean.mainPrintWidthMm = Number(next.mainPrintWidthMm);
  if (Number(next.printLeftMm) >= 0 && Number(next.printLeftMm) <= 40) clean.printLeftMm = Number(next.printLeftMm);
  const before = readConfig();
  writeConfig(clean);
  const after = readConfig();
  // Saving the printer address from the POS card must not reload the till mid-service.
  if (main && (before.url !== after.url || before.fullScreen !== after.fullScreen)) { main.setFullScreen(after.fullScreen); main.loadURL(after.url); }
  return publicConfig();
});
ipcMain.handle("reborn:printers", async () => (main ? (await main.webContents.getPrintersAsync()).map((p) => ({ name: p.name, isDefault: !!p.isDefault, status: p.status, description: p.description || "" })) : []));
ipcMain.handle("reborn:testDrawer", () => openDrawer());
// A test slip with a frame, a ruler and the widest lines a receipt has, to see at once whether anything is cut.
ipcMain.handle("reborn:testPrint", (_event, target) => {
  const ruler = Array.from({ length: 9 }, (_, i) => `<span style="position:absolute;left:${i * 10}mm;top:0;border-left:2px solid #000;height:${i % 2 ? 4 : 7}mm"></span>${i % 2 === 0 ? `<span style="position:absolute;left:${i * 10}mm;top:8mm;font-size:11px">${i * 10}</span>` : ""}`).join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0;box-sizing:border-box;font-family:'Courier New',monospace;font-weight:700} body{padding:4mm 1.5mm} .row{display:flex;justify-content:space-between;font-size:12px;line-height:1.5} .box{border:2px solid #000;padding:2mm;margin:2mm 0}</style></head><body><div class="box"><div class="row"><span>LEFT EDGE</span><span>RIGHT EDGE</span></div><div class="row"><span>1x Heineken Beer PINT</span><span>RP 300,000</span></div><div class="row"><span>TOTAL</span><span>RP 2,016,000</span></div></div><div style="position:relative;height:13mm;margin-top:2mm">${ruler}</div><div class="row"><span>TARGET: ${target === "wifi" ? "WI-FI" : "COUNTER / BILL"} v${APP_VERSION}</span></div><div class="row"><span>If the box is whole,</span></div><div class="row"><span>nothing is cut.</span></div></body></html>`;
  return printHtml(html, target === "wifi" ? "wifi" : "counter");
});

if (!app.requestSingleInstanceLock()) { app.quit(); }
else {
  app.on("second-instance", () => { if (main) { if (main.isMinimized()) main.restore(); main.focus(); } });
  app.whenReady().then(() => {
    app.setLoginItemSettings({ openAtLogin: true }); // starts with Windows
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: "Reborn POS", submenu: [
        { label: "Settings", accelerator: "CommandOrControl+Shift+S", click: openSettings },
        { label: "Reload", accelerator: "F5", click: () => main && main.reload() },
        { label: "Full screen", accelerator: "F11", click: () => main && main.setFullScreen(!main.isFullScreen()) },
        { type: "separator" },
        { label: "Quit", accelerator: "CommandOrControl+Q", click: () => app.quit() },
      ] },
    ]));
    migrateNetworkPrinter();
    songBridge = createSongBridge({ folder: path.join(app.getPath("userData"), "song") });
    openMain();
    runSongSystem();
    if (!readConfig().drawerIp && !readConfig().printerName) setTimeout(openSettings, 1500); // first start with no printer at all: choose one
  });
  app.on("window-all-closed", () => app.quit());
  app.on("will-quit", () => songBridge && songBridge.stop());
}
