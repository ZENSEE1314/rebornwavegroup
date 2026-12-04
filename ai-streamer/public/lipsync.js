// Turns speech into mouth shapes: {o: how open 0..1, w: -1 round (oo) .. +1 wide (ee)}.
// TextLipSync follows the words (browser voices give no audio to listen to);
// AudioLipSync listens to real audio (server voice) and is exact.
(function (root) {
  const SHAPES = {
    a: [0.92, 0.1], e: [0.55, 0.6], i: [0.3, 0.95], o: [0.78, -0.7], u: [0.42, -0.95],
    closed: [0.0, 0], fv: [0.16, 0.5], other: [0.32, 0.2], rest: [0.03, 0],
  };
  const CJK = /[㐀-鿿]/;

  function shapeOf(ch) {
    const c = ch.toLowerCase();
    if (CJK.test(c)) return ['a', 'o', 'e', 'i', 'u'][c.charCodeAt(0) % 5]; // no pinyin table: stable, varied shapes
    if ('aáà'.includes(c)) return 'a';
    if ('eéè'.includes(c)) return 'e';
    if ('iíy'.includes(c)) return 'i';
    if ('oó'.includes(c)) return 'o';
    if ('uú'.includes(c)) return 'u';
    if ('bmp'.includes(c)) return 'closed';
    if ('fv'.includes(c)) return 'fv';
    if (/[a-z]/.test(c)) return 'other';
    return 'rest';
  }

  class TextLipSync {
    constructor(text, lang, estimateMs) {
      this.text = text || '';
      this.cps = Math.max(2, this.text.length / Math.max(0.6, (estimateMs || (this.text.length * (lang === 'zh' ? 260 : 75))) / 1000));
      this.pos = 0; this.last = 0; this.boost = 0;
    }
    boundary(charIndex) { if (charIndex >= 0) this.pos = charIndex; this.boost = 1; }
    frame(now) {
      if (!this.last) this.last = now;
      const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
      this.pos += dt * this.cps;
      this.boost *= 0.94;
      const idx = Math.floor(this.pos);
      if (idx >= this.text.length) return { o: 0, w: 0, done: true };
      const sh = SHAPES[shapeOf(this.text[idx])];
      const frac = this.pos - idx;
      const swing = sh === SHAPES.rest || sh === SHAPES.closed ? 1 : 0.55 + 0.45 * Math.sin(Math.PI * frac); // open and close inside every sound
      return { o: Math.min(1, sh[0] * swing * (0.9 + 0.2 * this.boost)), w: sh[1], done: false };
    }
  }

  let ctx = null;
  class AudioLipSync {
    constructor(audioEl) {
      ctx = ctx || new (root.AudioContext || root.webkitAudioContext)();
      this.an = ctx.createAnalyser(); this.an.fftSize = 1024;
      const src = ctx.createMediaElementSource(audioEl);
      src.connect(this.an); this.an.connect(ctx.destination);
      this.time = new Uint8Array(this.an.fftSize); this.freq = new Uint8Array(this.an.frequencyBinCount);
      this.smooth = 0;
    }
    frame() {
      this.an.getByteTimeDomainData(this.time); this.an.getByteFrequencyData(this.freq);
      let sum = 0;
      for (let i = 0; i < this.time.length; i++) { const v = (this.time[i] - 128) / 128; sum += v * v; }
      const rms = Math.sqrt(sum / this.time.length);
      const o = Math.min(1, Math.max(0, (rms - 0.015) * 7));
      // spectral centre of the voice band: low = "oo/oh", high = "ee"
      const hz = ctx.sampleRate / this.an.fftSize;
      let num = 0, den = 0;
      for (let i = Math.floor(150 / hz); i < Math.min(this.freq.length, Math.floor(4000 / hz)); i++) { num += i * hz * this.freq[i]; den += this.freq[i]; }
      const centre = den > 0 ? num / den : 800;
      const w = Math.max(-1, Math.min(1, (centre - 1100) / 900));
      this.smooth += (o - this.smooth) * 0.5;
      return { o: this.smooth, w: o > 0.08 ? w : 0, done: false };
    }
    resume() { return ctx && ctx.state === 'suspended' ? ctx.resume() : Promise.resolve(); }
  }

  root.LipSync = { TextLipSync, AudioLipSync, shapeOf, SHAPES };
})(typeof window !== 'undefined' ? window : globalThis);
