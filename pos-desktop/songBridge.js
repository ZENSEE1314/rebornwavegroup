// The song system connector inside the POS app: the same program the venue PC setup file runs, but with nothing to install.
// It is fetched from our own site (the saved copy is used when the site cannot be reached) and run with the Node.js that is built into the app.
const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const https = require("https");
const path = require("path");

const BRIDGE_PATH = "/api/karaoke/bridge-legacy.cjs"; // written for old Node.js, so it also runs on the Node.js inside Electron 22 (Windows 7)
const BRIDGE_FILE = "karaoke-bridge-legacy.cjs";
const RESTART_MS = 15000;
const ALREADY_RUNNING_MS = 60000; // another copy (setup file / autostart) holds the one-copy lock: check back later, do not spin
const DOWNLOAD_TIMEOUT_MS = 20000;
const KEPT_LINES = 20;

const isSafeSite = (url) => url.protocol === "https:" || ["localhost", "127.0.0.1"].includes(url.hostname);

function download(address) {
  return new Promise((resolve, reject) => {
    const url = new URL(address);
    const request = (url.protocol === "https:" ? https : http).get(url, { timeout: DOWNLOAD_TIMEOUT_MS }, (response) => {
      if (response.statusCode !== 200) { response.resume(); reject(new Error(`the site answered ${response.statusCode}`)); return; }
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve(Buffer.concat(chunks)));
      response.on("error", reject);
    });
    request.on("timeout", () => request.destroy(new Error("the site did not answer")));
    request.on("error", reject);
  });
}

function createSongBridge({ folder, execPath = process.execPath, restartMs = RESTART_MS }) {
  let child = null;
  let wanted = null; // the link to keep running; null = switched off
  let restartTimer = null;
  let lines = [];

  const note = (text) => { lines = lines.concat(String(text).split(/\r?\n/).filter(Boolean)).slice(-KEPT_LINES); };

  async function fetchProgram(site) {
    const file = path.join(folder, BRIDGE_FILE);
    try {
      const program = await download(new URL(BRIDGE_PATH, site).href);
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(file, program);
    } catch (error) {
      if (!fs.existsSync(file)) throw error;
      note(`Could not get the latest song program, using the saved one (${error.message}).`);
    }
    return file;
  }

  function retryLater(delayMs = restartMs) {
    clearTimeout(restartTimer);
    if (wanted) restartTimer = setTimeout(() => void run(wanted), delayMs);
  }

  async function run(link) {
    let file;
    try { file = await fetchProgram(link.cloudUrl); }
    catch (error) { note(`Could not get the song program: ${error.message}`); retryLater(); return; }
    if (wanted !== link || child) return;
    const started = spawn(execPath, [file], {
      cwd: folder,
      windowsHide: true,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", CLOUD_URL: link.cloudUrl, KARAOKE_TOKEN: link.token, TENANT_SLUG: link.tenantSlug || "" },
    });
    child = started;
    started.stdout.on("data", note);
    started.stderr.on("data", note);
    const ended = (reason) => {
      if (child !== started) return;
      child = null;
      // The one-copy lock stopped this copy because the song system already runs on this PC (setup file / autostart).
      // That is fine — songs still work — so wait longer before checking again instead of restarting every few seconds.
      if (lines.some((line) => line.includes("already running on this PC"))) {
        note("The song system is already running on this PC, so the POS copy waits.");
        retryLater(ALREADY_RUNNING_MS);
        return;
      }
      note(`The song program stopped (${reason}).`);
      retryLater();
    };
    started.on("error", (error) => ended(error.message));
    started.on("exit", (code) => ended(`code ${code}`));
  }

  function stop() {
    wanted = null;
    clearTimeout(restartTimer);
    const running = child;
    child = null;
    if (running) running.kill();
  }

  function start(link) {
    stop();
    if (!isSafeSite(new URL(link.cloudUrl))) throw new Error("the POS address must start with https://");
    wanted = link;
    lines = [];
    return run(link);
  }

  return { start, stop, status: () => ({ isOn: !!wanted, isRunning: !!child, lines: lines.slice() }) };
}

module.exports = { createSongBridge };
