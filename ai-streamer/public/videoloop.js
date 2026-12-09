// Plays her own video in a loop with no visible jump: two copies, the second starts and fades in
// while the first one is ending. Silent (the voice is the computer's), drawn onto the canvas.
(function (root) {
  const FADE = 0.45; // seconds of overlap at the loop point

  // pure: how far the next copy has faded in, given where the playing copy is
  function loopFade(t, duration, fade = FADE) {
    if (!(duration > fade * 2)) return 0;
    const left = duration - t;
    return left >= fade ? 0 : Math.min(1, Math.max(0, (fade - left) / fade));
  }

  class VideoLoop {
    constructor(url, startT = 0) {
      this.startT = startT; this.ready = false; this.playing = false; this.next = null;
      const mk = () => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.loop = false; v.src = url; return v; };
      this.a = mk(); this.b = mk(); this.cur = this.a;
      this.a.addEventListener('loadeddata', () => { this.ready = true; });
      this.a.load(); this.b.load();
    }
    start() { // begin where the calmest frame is, so the fade from her still picture is invisible
      if (!this.ready || this.playing) return;
      this.playing = true; this.next = null;
      try { this.a.currentTime = Math.min(this.startT, Math.max(0, (this.a.duration || 1) - 0.6)); } catch { /* not ready */ }
      this.cur = this.a; this.a.play().catch(() => {});
    }
    stop() { if (!this.playing) return; this.playing = false; this.a.pause(); this.b.pause(); this.next = null; }
    draw(ctx, w, h, alpha) {
      if (!this.playing || alpha <= 0.01) return;
      const cur = this.cur, dur = cur.duration || 0, f = loopFade(cur.currentTime, dur);
      if (f > 0 && !this.next) { this.next = cur === this.a ? this.b : this.a; try { this.next.currentTime = 0; } catch { /* seeking */ } this.next.play().catch(() => {}); }
      if (cur.readyState >= 2) { ctx.globalAlpha = alpha; ctx.drawImage(cur, 0, 0, w, h); }
      if (this.next && this.next.readyState >= 2) { ctx.globalAlpha = alpha * f; ctx.drawImage(this.next, 0, 0, w, h); }
      ctx.globalAlpha = 1;
      if (this.next && (f >= 1 || cur.ended)) { cur.pause(); this.cur = this.next; this.next = null; }
    }
  }
  root.VideoLoop = VideoLoop; root.loopFade = loopFade;
})(typeof window !== 'undefined' ? window : globalThis);
