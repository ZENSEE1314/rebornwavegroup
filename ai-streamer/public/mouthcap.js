// Captures real mouth shapes from a video of the person talking, so the lip sync can use real mouths.
// metrics() / pickCells() / neutralScore() are plain maths (tested); capture() runs in the browser.
(function (root) {
  const PW = 1.3, PH = 0.95; // a mouth patch is this many eye-distances wide / tall
  const CW = 200, CH = 146;  // pixels of one stored mouth
  const COLS = 6, ROWS = 3;  // 6 degrees of "open" x 3 of "wide"
  const EPW = 1.9, EPH = 0.7; // an eye strip (both eyes) is this many eye-distances wide / tall
  const EW = 380, EH = 140;   // pixels of one stored eye strip: open, half shut, shut
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pct = (arr, p) => { const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * (a.length - 1)))]; };

  // Everything in eye-distance units, so it does not matter how big the face is in the video.
  function metrics(pts, W, H) {
    const P = (i) => ({ x: pts[i].x * W, y: pts[i].y * H });
    const mid = (a, b) => ({ x: (P(a).x + P(b).x) / 2, y: (P(a).y + P(b).y) / 2 });
    let a = mid(33, 133), b = mid(362, 263);
    if (pts.length > 473) { a = P(468); b = P(473); }
    const [L, R] = a.x <= b.x ? [a, b] : [b, a];
    const eyeDist = Math.hypot(R.x - L.x, R.y - L.y) || 1;
    const cA = P(61), cB = P(291), top = P(13), bot = P(14), nose = P(1);
    const gap = (u, l) => Math.hypot(P(u).x - P(l).x, P(u).y - P(l).y);
    const eyeOpen = pts.length > 386 ? (gap(159, 145) + gap(386, 374)) / 2 / eyeDist : 0;
    return {
      eyeMid: { x: (L.x + R.x) / 2, y: (L.y + R.y) / 2 }, eyeOpen,
      eyeDist, angle: Math.atan2(R.y - L.y, R.x - L.x),
      center: { x: (cA.x + cB.x) / 2, y: (top.y + bot.y) / 2 },
      open: Math.hypot(bot.x - top.x, bot.y - top.y) / eyeDist,
      wide: Math.hypot(cB.x - cA.x, cB.y - cA.y) / eyeDist,
      yaw: (nose.x - (L.x + R.x) / 2) / eyeDist,
    };
  }

  // Which frames to keep: one for every (how open, how wide) the speaker actually showed.
  function pickCells(frames, cols = COLS, rows = ROWS) {
    if (!frames.length) return [];
    const maxOpen = Math.max(0.02, pct(frames.map((f) => f.open), 0.95));
    const lo = pct(frames.map((f) => f.wide), 0.1);
    const hi = Math.max(lo + 0.02, pct(frames.map((f) => f.wide), 0.9));
    const rel = frames.map((f) => ({ o: clamp(f.open / maxOpen, 0, 1), w: clamp((f.wide - lo) / (hi - lo), 0, 1) }));
    const cells = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const to = i / (cols - 1), tw = rows > 1 ? j / (rows - 1) : 0.5;
      let best = 0, bd = Infinity;
      rel.forEach((r, k) => { const d = (r.o - to) ** 2 * 4 + (r.w - tw) ** 2; if (d < bd) { bd = d; best = k; } });
      cells.push({ frame: best, open: rel[best].o, wide: rel[best].w });
    }
    return cells;
  }

  // Which captured frames show the eyes open, half shut and shut. Needs a real blink in the video:
  // the shut frame must be clearly more closed than the usual open eye, else null (the drawn lid is used).
  function pickBlink(frames) {
    const e = frames.map((f) => f.eyeOpen).filter((v) => v > 0);
    if (e.length < 8) return null;
    const usual = pct(e, 0.6), lowest = Math.min(...e);
    if (!(usual > 0.03) || lowest > usual * 0.45) return null;
    const near = (target) => { let best = -1, bd = Infinity; frames.forEach((f, k) => { if (!(f.eyeOpen > 0) || Math.abs(f.yaw) > 0.25) return; const d = Math.abs(f.eyeOpen - target); if (d < bd) { bd = d; best = k; } }); return best; };
    const shut = near(lowest), half = near((usual + lowest) / 2);
    return shut < 0 || half < 0 ? null : { half, shut };
  }

  // lower = calmer, straighter, mouth shut: the best still picture of her
  function neutralScore(m) { return m.open * 4 + Math.abs(m.angle) * 2 + Math.abs(m.yaw) * 2; }

  // The frames as one picture sheet + what was measured on each (in eye-distances), for re-sequencing while she talks.
  function buildBank(raw, neutralT, BW, BH) {
    if (raw.length < 12) return null;
    const eds = raw.map((r) => r.m.eyeDist).sort((a, b) => a - b), ed0 = eds[eds.length >> 1];
    const cols = 10, rows = Math.ceil(raw.length / cols);
    const sheet = document.createElement('canvas'); sheet.width = cols * BW; sheet.height = rows * BH;
    const g = sheet.getContext('2d');
    const r3 = (v) => Math.round(v * 1000) / 1000;
    let neutral = 0, nd = Infinity;
    const frames = raw.map((r, i) => {
      g.drawImage(r.bc, (i % cols) * BW, Math.floor(i / cols) * BH); r.bc = null;
      const d = Math.abs(r.t - neutralT); if (d < nd) { nd = d; neutral = i; }
      const m = r.m;
      return { o: r3(m.open), w: r3(m.wide), e: r3(m.eyeOpen), x: r3(m.center.x / ed0), y: r3(m.center.y / ed0), l: r3(Math.log(m.eyeDist / ed0)), a: r3(m.angle), yw: r3(m.yaw) };
    });
    const span = raw[raw.length - 1].t - raw[0].t;
    return { sheet, meta: { cw: BW, ch: BH, cols, fps: span > 0 ? Math.min(60, Math.max(8, (raw.length - 1) / span)) : 24, neutral, frames } };
  }

  async function capture(file, { onProgress = () => {}, maxSeconds = 60 } = {}) {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.src = url;
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('That video cannot be read. Try an mp4 or webm file.')); });
    const W = v.videoWidth, H = v.videoHeight;
    const frames = [];
    let neutral = null, busy = false, tried = 0;
    // the bank of frames ("cut from the video"): every frame up to ~200, smaller when the video is long
    const dur = v.duration || 0, many = dur * 24 > 150;
    const BW = many ? 288 : 360, BH = Math.round((BW * H) / W / 2) * 2;
    const keepEvery = dur * 24 > 200 ? dur / 200 : 0;
    const bankRaw = []; let lastKept = -1;
    const work = document.createElement('canvas'); work.width = W; work.height = H;
    const wctx = work.getContext('2d', { willReadFrequently: true });
    const done = new Promise((resolve) => {
      v.onended = resolve;
      setTimeout(resolve, maxSeconds * 2000 + 4000);
      const tick = async (_, meta) => {
        if (!busy) {
          busy = true; tried++;
          try {
            const pts = await root.FaceFind.rawLandmarks(v);
            if (pts) {
              const m = metrics(pts, W, H);
              const p = document.createElement('canvas'); p.width = CW; p.height = CH;
              const g = p.getContext('2d');
              g.translate(CW / 2, CH / 2); g.rotate(-m.angle);
              const s = CW / (PW * m.eyeDist); g.scale(s, s); g.translate(-m.center.x, -m.center.y);
              g.drawImage(v, 0, 0, W, H);
              const q = document.createElement('canvas'); q.width = EW; q.height = EH;
              const eg = q.getContext('2d');
              eg.translate(EW / 2, EH / 2); eg.rotate(-m.angle);
              const es = EW / (EPW * m.eyeDist); eg.scale(es, es); eg.translate(-m.eyeMid.x, -m.eyeMid.y);
              eg.drawImage(v, 0, 0, W, H);
              const tNow = meta && meta.mediaTime != null ? meta.mediaTime : v.currentTime;
              if (lastKept < 0 || tNow - lastKept >= keepEvery - 1e-3) {
                const bc = document.createElement('canvas'); bc.width = BW; bc.height = BH;
                bc.getContext('2d').drawImage(v, 0, 0, BW, BH);
                bankRaw.push({ t: tNow, m, bc }); lastKept = tNow;
              }
              frames.push({ open: m.open, wide: m.wide, angle: m.angle, yaw: m.yaw, eyeOpen: m.eyeOpen, patch: p, eyePatch: q });
              const sc = neutralScore(m);
              if (!neutral || sc < neutral.score) {
                wctx.drawImage(v, 0, 0, W, H);
                const k = Math.min(1, 1024 / Math.max(W, H));
                const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
                c.getContext('2d').drawImage(work, 0, 0, c.width, c.height);
                neutral = { score: sc, canvas: c, pts, t: meta && meta.mediaTime != null ? meta.mediaTime : v.currentTime };
              }
            }
          } catch (e) { console.error(e); }
          busy = false;
          onProgress(v.duration ? v.currentTime / v.duration : 0, frames.length);
        }
        if (!v.ended) v.requestVideoFrameCallback(tick);
      };
      v.requestVideoFrameCallback(tick);
    });
    v.playbackRate = 0.5; // slow, so the face finder keeps up with every frame
    await v.play();
    await done; v.pause(); URL.revokeObjectURL(url);
    if (frames.length < 8) throw new Error(`Only found a face in ${frames.length} frames. Use a clear, front-facing video of one person.`);

    const bank = buildBank(bankRaw, neutral.t, BW, BH);
    const cells = pickCells(frames);
    const blink = pickBlink(frames);
    const sheet = document.createElement('canvas'); sheet.width = Math.max(COLS * CW, 3 * EW); sheet.height = ROWS * CH + (blink ? EH : 0);
    const sg = sheet.getContext('2d');
    cells.forEach((c, n) => sg.drawImage(frames[c.frame].patch, (n % COLS) * CW, Math.floor(n / COLS) * CH));
    if (blink) [blink.half, blink.shut].forEach((k, n) => sg.drawImage(frames[k].eyePatch, n * EW, ROWS * CH));
    const meta = { cw: CW, ch: CH, cols: COLS, rows: ROWS, pw: PW, ph: PH, cells: cells.map((c) => ({ open: +c.open.toFixed(3), wide: +c.wide.toFixed(3) })) };
    if (blink) meta.eyes = { y: ROWS * CH, w: EW, h: EH, pw: EPW, ph: EPH };
    const face = root.FaceFind.fromLandmarks(neutral.pts, neutral.canvas.width, neutral.canvas.height);
    return { frames: frames.length, blink: !!blink, bank, sheet, meta, neutral: { canvas: neutral.canvas, face, t: neutral.t } };
  }

  root.MouthCap = { metrics, pickCells, pickBlink, neutralScore, capture, PW, PH, CW, CH, COLS, ROWS };
})(typeof window !== 'undefined' ? window : globalThis);
