// "Cut from the video": her own clip is kept as a bank of frames, each with its measured mouth, eyes and head pose.
// While she talks, the frames are re-sequenced to match the words: the frame whose mouth fits the sound is chosen, but
// the head must not jump, so neighbours in the clip are preferred and any jump is faded. Blinks are the clip's own.
(function (root) {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pct = (arr, p) => { const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * (a.length - 1)))]; };
  const rand = (a, b) => a + Math.random() * (b - a);

  // meta.frames: [{ o: lip gap, w: mouth width, e: eye gap (all in eye-distances), x, y: face centre, l: log size, a: roll, yw: turn }]
  function prepare(meta) {
    const fr = meta.frames, n = fr.length;
    const maxOpen = Math.max(0.02, pct(fr.map((f) => f.o), 0.95));
    const lo = pct(fr.map((f) => f.w), 0.1), hi = Math.max(lo + 0.02, pct(fr.map((f) => f.w), 0.9));
    const rel = fr.map((f) => ({ o: clamp(f.o / maxOpen, 0, 1), w: clamp((f.w - lo) / (hi - lo), 0, 1) }));
    const eyes = fr.map((f) => f.e).filter((v) => v > 0);
    const usual = eyes.length ? pct(eyes, 0.6) : 0;
    const part = fr.map((f) => usual > 0 && f.e > 0 && f.e < usual * 0.8);
    const runs = [];
    for (let i = 0; i < n;) {
      if (!part[i]) { i++; continue; }
      let j = i; while (j + 1 < n && part[j + 1]) j++;
      const lowest = Math.min(...fr.slice(i, j + 1).map((f) => f.e));
      if (lowest < usual * 0.5) runs.push({ s: Math.max(0, i - 1), e: Math.min(n - 1, j + 1) }); // a real blink, with a frame either side
      i = j + 1;
    }
    const inRun = new Uint8Array(n); runs.forEach((r) => { for (let i = r.s; i <= r.e; i++) inRun[i] = 1; });
    return { n, rel, runs, inRun, frames: fr, fps: meta.fps || 24, neutral: clamp(meta.neutral | 0, 0, n - 1) };
  }

  // how different two head poses are (eye-distance units): position, size, roll, turn
  function poseDist(a, b) {
    return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (3 * (a.l - b.l)) ** 2 + (2 * (a.a - b.a)) ** 2 + (a.yw - b.yw) ** 2;
  }

  // The next frame to show. to / tw: the wanted mouth (open 0..1, wide 0..1). dir: the way the clip was playing; held: steps on one frame.
  function choose(bank, cur, to, tw, { dir = 1, held = 0 } = {}) {
    let best = cur, bc = Infinity;
    const here = bank.frames[cur];
    for (let i = 0; i < bank.n; i++) {
      if (bank.inRun[i]) continue; // blinks are only played on purpose
      const mouth = (bank.rel[i].o - to) ** 2 * 4 + (bank.rel[i].w - tw) ** 2;
      const pose = poseDist(here, bank.frames[i]) * 25;
      const d = i - cur;
      const move = d === dir ? 0 : d === -dir ? 0.05 : d === 0 ? 0.06 + 0.03 * Math.min(held, 8) : 0.3;
      const c = mouth * 1.5 + pose + move;
      if (c < bc) { bc = c; best = i; }
    }
    return best;
  }

  class FrameBankPlayer {
    constructor(bank) { this.b = bank; this.active = false; this.reset(0); }
    reset(now) { this.cur = this.b.neutral; this.prev = -1; this.fade = 1; this.dir = 1; this.held = 0; this.acc = 0; this.run = null; this.last = now; this.nextBlink = now + rand(1500, 3500); this.jumps = 0; this.steps = 0; }
    start(now) { this.reset(now); this.active = true; }
    stop() { this.active = false; }
    update(now, to, tw) {
      const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)); this.last = now;
      if (this.fade < 1) this.fade = Math.min(1, this.fade + dt / 0.1);
      this.acc += dt;
      const step = 1 / this.b.fps;
      while (this.acc >= step) { this.acc -= step; this._step(now, to, tw); }
    }
    _step(now, to, tw) {
      this.steps++;
      if (this.run) { this.run.pos++; if (this.run.pos <= this.run.e) return this._go(this.run.pos); this.run = null; }
      if (now >= this.nextBlink && this.b.runs.length) {
        const here = this.b.frames[this.cur];
        const run = this.b.runs.reduce((m, r) => (poseDist(here, this.b.frames[r.s]) < poseDist(here, this.b.frames[m.s]) ? r : m));
        this.run = { ...run, pos: run.s }; this.nextBlink = now + rand(2200, 5500);
        return this._go(run.s);
      }
      this._go(choose(this.b, this.cur, to, tw, { dir: this.dir, held: this.held }));
    }
    _go(i) {
      const c = this.cur;
      if (i === c) { this.held++; return; }
      this.held = 0;
      if (i === c + 1) this.dir = 1; else if (i === c - 1) this.dir = -1;
      const jump = Math.abs(i - c) > 1;
      this.prev = c; this.cur = i; this.fade = jump ? 0 : 1;
      if (jump) this.jumps++;
    }
    // the frames come from one sheet: cols x rows cells of cw x ch
    draw(ctx, sheet, meta, W, H, alpha) {
      if (alpha <= 0.01) return;
      const cell = (i, a) => { ctx.globalAlpha = a; ctx.drawImage(sheet, (i % meta.cols) * meta.cw, Math.floor(i / meta.cols) * meta.ch, meta.cw, meta.ch, 0, 0, W, H); };
      if (this.fade < 1 && this.prev >= 0) cell(this.prev, alpha);
      cell(this.cur, alpha * (this.prev >= 0 ? this.fade : 1));
      ctx.globalAlpha = 1;
    }
  }

  root.FrameBank = { prepare, choose, poseDist, FrameBankPlayer };
})(typeof window !== 'undefined' ? window : globalThis);
