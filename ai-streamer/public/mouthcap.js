// Captures real mouth shapes from a video of the person talking, so the lip sync can use real mouths.
// metrics() / pickCells() / neutralScore() are plain maths (tested); capture() runs in the browser.
(function (root) {
  const PW = 1.3, PH = 0.95; // a mouth patch is this many eye-distances wide / tall
  const CW = 200, CH = 146;  // pixels of one stored mouth
  const COLS = 6, ROWS = 3;  // 6 degrees of "open" x 3 of "wide"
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
    return {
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

  // lower = calmer, straighter, mouth shut: the best still picture of her
  function neutralScore(m) { return m.open * 4 + Math.abs(m.angle) * 2 + Math.abs(m.yaw) * 2; }

  async function capture(file, { onProgress = () => {}, maxSeconds = 60 } = {}) {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.src = url;
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('That video cannot be read. Try an mp4 or webm file.')); });
    const W = v.videoWidth, H = v.videoHeight;
    const frames = [];
    let neutral = null, busy = false, tried = 0;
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
              frames.push({ open: m.open, wide: m.wide, angle: m.angle, yaw: m.yaw, patch: p });
              const sc = neutralScore(m);
              if (!neutral || sc < neutral.score) {
                wctx.drawImage(v, 0, 0, W, H);
                const k = Math.min(1, 1024 / Math.max(W, H));
                const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
                c.getContext('2d').drawImage(work, 0, 0, c.width, c.height);
                neutral = { score: sc, canvas: c, pts };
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

    const cells = pickCells(frames);
    const sheet = document.createElement('canvas'); sheet.width = COLS * CW; sheet.height = ROWS * CH;
    const sg = sheet.getContext('2d');
    cells.forEach((c, n) => sg.drawImage(frames[c.frame].patch, (n % COLS) * CW, Math.floor(n / COLS) * CH));
    const meta = { cw: CW, ch: CH, cols: COLS, rows: ROWS, pw: PW, ph: PH, cells: cells.map((c) => ({ open: +c.open.toFixed(3), wide: +c.wide.toFixed(3) })) };
    const face = root.FaceFind.fromLandmarks(neutral.pts, neutral.canvas.width, neutral.canvas.height);
    return { frames: frames.length, sheet, meta, neutral: { canvas: neutral.canvas, face } };
  }

  root.MouthCap = { metrics, pickCells, neutralScore, capture, PW, PH, CW, CH, COLS, ROWS };
})(typeof window !== 'undefined' ? window : globalThis);
