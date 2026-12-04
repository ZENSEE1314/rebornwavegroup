// Turns speech into mouth shapes: {o: how open 0..1, w: -1 round (oo) .. +1 wide (ee)}.
// TextLipSync follows the words (browser voices give no audio to listen to);
// AudioLipSync listens to real audio (server voice) and is exact.
(function (root) {
  // Mouth shapes of the vowels: [how open, wide(+) / round(-)]. Real speech opens the jaw only a little.
  const SHAPES = {
    a: [0.62, 0.1], e: [0.42, 0.6], i: [0.28, 0.95], o: [0.5, -0.7], u: [0.3, -0.95],
    other: [0.22, 0.2], rest: [0.0, 0],
  };
  const CJK = /[㐀-鿿]/;
  const VOWEL = /[aeiouyàáâäèéêëìíîïòóôöùúûü]+/gi;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const hash = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };

  function shapeOf(ch) {
    const c = ch.toLowerCase();
    if (CJK.test(c)) return ['a', 'o', 'e', 'i', 'u'][c.charCodeAt(0) % 5]; // no pinyin table: stable, varied shapes
    if ('aáàâä'.includes(c)) return 'a';
    if ('eéèêë'.includes(c)) return 'e';
    if ('iíìîïy'.includes(c)) return 'i';
    if ('oóòôö'.includes(c)) return 'o';
    if ('uúùûü'.includes(c)) return 'u';
    if ('bmp'.includes(c)) return 'closed';
    if ('fv'.includes(c)) return 'fv';
    if (/[a-z]/.test(c)) return 'other';
    return 'rest';
  }

  // The text becomes a list of syllables and pauses. One syllable = one gentle open-and-close,
  // which is how people really talk (about 4 to 5 a second), not one flap per letter.
  function syllabify(text) {
    const items = [], charStart = new Array(text.length + 1).fill(0);
    let w = 0;
    const push = (item, from, to) => { for (let i = from; i < to; i++) charStart[i] = w; items.push({ ...item, start: w }); w += item.weight; };
    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (CJK.test(ch)) { push({ kind: 'syl', shape: shapeOf(ch), bil: false, weight: 1 }, i, i + 1); i++; continue; }
      if (/[A-Za-zÀ-ÿ']/.test(ch)) {
        let j = i; while (j < text.length && /[A-Za-zÀ-ÿ']/.test(text[j])) j++;
        const word = text.slice(i, j); const nuclei = [...word.matchAll(VOWEL)];
        if (!nuclei.length) push({ kind: 'syl', shape: 'other', bil: /^[bmp]/i.test(word), weight: 0.7 }, i, j);
        else nuclei.forEach((m, n) => {
          const from = n === 0 ? i : i + m.index, to = n === nuclei.length - 1 ? j : i + nuclei[n + 1].index;
          const before = word[m.index - 1];
          push({ kind: 'syl', shape: shapeOf(m[0][0]), bil: !!before && 'bmpBMP'.includes(before), weight: 1 }, from, to);
        });
        i = j; continue;
      }
      if (/\d/.test(ch)) { push({ kind: 'syl', shape: 'other', bil: false, weight: 0.8 }, i, i + 1); i++; continue; }
      const long = /[.!?。！？]/.test(ch), mid = /[,;:，；：、]/.test(ch);
      push({ kind: 'pause', weight: long ? 1.0 : mid ? 0.7 : 0.15 }, i, i + 1); i++;
    }
    charStart[text.length] = w;
    return { items, charStart, total: Math.max(w, 0.001) };
  }

  class TextLipSync {
    constructor(text, lang, estimateMs) {
      this.text = text || '';
      const sy = syllabify(this.text);
      this.items = sy.items; this.charStart = sy.charStart; this.total = sy.total;
      const secs = Math.max(0.6, (estimateMs || (this.text.length * (lang === 'zh' ? 260 : 75))) / 1000);
      this.rate = this.total / secs; // weight units per second
      this.pos = 0; this.last = 0; this.k = 0;
    }
    // the voice just started the word at charIndex: stay in step with it
    boundary(charIndex) {
      if (charIndex >= 0 && charIndex <= this.text.length) { this.pos = this.charStart[charIndex]; this.k = 0; }
    }
    frame(now) {
      if (!this.last) this.last = now;
      const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
      this.pos += dt * this.rate;
      if (this.pos >= this.total || !this.items.length) return { o: 0, w: 0, done: true };
      while (this.k > 0 && this.items[this.k].start > this.pos) this.k--;
      while (this.k < this.items.length - 1 && this.items[this.k + 1].start <= this.pos) this.k++;
      const it = this.items[this.k];
      if (it.kind === 'pause') return { o: 0, w: 0, done: false };
      const frac = clamp((this.pos - it.start) / it.weight, 0, 1);
      let env = 0.2 + 0.8 * Math.pow(Math.sin(Math.PI * frac), 0.7); // never fully shut between syllables of a phrase
      if (it.bil && frac < 0.22) env *= frac / 0.22;                // lips meet for b / m / p, then pop open
      const sh = SHAPES[it.shape] || SHAPES.other;
      const amp = 0.8 + 0.2 * hash(this.k + 1);                      // no two syllables are identical
      return { o: sh[0] * amp * env, w: sh[1] * env, done: false };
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

  root.LipSync = { TextLipSync, AudioLipSync, shapeOf, syllabify, SHAPES };
})(typeof window !== 'undefined' ? window : globalThis);
