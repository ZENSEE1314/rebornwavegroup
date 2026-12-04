// Brings any face picture to life on a canvas: the jaw drops with a real mouth inside,
// the eyes blink, the head sways. Landmarks are fractions of the picture (0..1).
(function (root) {
  class FacePuppet {
    constructor(canvas, img, face) {
      this.c = canvas; this.ctx = canvas.getContext('2d'); this.img = img;
      this.blinkAt = 0; this.blinkT = -1;
      this.setFace(face);
    }
    setFace(face) {
      const img = this.img, scale = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
      const W = (this.W = Math.round(img.naturalWidth * scale)), H = (this.H = Math.round(img.naturalHeight * scale));
      this.c.width = W; this.c.height = H;
      this.face = face;
      this.base = document.createElement('canvas'); this.base.width = W; this.base.height = H;
      this.base.getContext('2d').drawImage(img, 0, 0, W, H);
      this.mx = face.mouth[0] * W; this.my = face.mouth[1] * H; this.mw = face.mouthW * W;
      this.eyes = [face.eyeL, face.eyeR].map((e) => ({ x: e[0] * W, y: e[1] * H }));
      this.eyeDist = Math.abs(this.eyes[1].x - this.eyes[0].x) || W * 0.2;
      const es = face.eyeScale || 1;
      this.ew = this.eyeDist * 0.3 * es; this.eh = this.ew * 0.55;
      this.lip = this.sample(this.mx, this.my + this.mw * 0.07, 3);
      this.skin = this.eyes.map((e) => this.sample(e.x, e.y + this.eh * 2.4));
      // the lower lip + chin, cut out once, with soft edges, so it can slide down
      const bx0 = Math.max(0, Math.round(this.mx - this.mw * 0.85)), bx1 = Math.min(W, Math.round(this.mx + this.mw * 0.85));
      const by0 = Math.max(0, Math.round(this.my)), by1 = Math.min(H, Math.round(this.my + this.mw * 1.5));
      this.band = { x: bx0, y: by0, w: Math.max(2, bx1 - bx0), h: Math.max(2, by1 - by0) };
      const bc = (this.bandCanvas = document.createElement('canvas')); bc.width = this.band.w; bc.height = this.band.h;
      const b = bc.getContext('2d');
      b.drawImage(this.base, this.band.x, this.band.y, this.band.w, this.band.h, 0, 0, this.band.w, this.band.h);
      b.globalCompositeOperation = 'destination-in';
      const gy = b.createLinearGradient(0, 0, 0, this.band.h);
      gy.addColorStop(0, 'rgba(0,0,0,0.0)'); gy.addColorStop(0.09, 'rgba(0,0,0,1)'); gy.addColorStop(0.7, 'rgba(0,0,0,1)'); gy.addColorStop(1, 'rgba(0,0,0,0)');
      b.fillStyle = gy; b.fillRect(0, 0, this.band.w, this.band.h);
      const gx = b.createLinearGradient(0, 0, this.band.w, 0);
      gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(0.14, 'rgba(0,0,0,1)'); gx.addColorStop(0.86, 'rgba(0,0,0,1)'); gx.addColorStop(1, 'rgba(0,0,0,0)');
      b.fillStyle = gx; b.fillRect(0, 0, this.band.w, this.band.h);
    }
    sample(x, y, r = 4) {
      const g = this.base.getContext('2d');
      const d = g.getImageData(Math.max(0, Math.round(x - r)), Math.max(0, Math.round(y - r)), r * 2, r * 2).data;
      let R = 0, G = 0, B = 0; const n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; }
      return `rgb(${Math.round(R / n)},${Math.round(G / n)},${Math.round(B / n)})`;
    }
    // s: { open 0..1, wide -1..1, blush 0..1, tilt degrees, bob px, blink: allow blinking }
    draw(now, s) {
      const { ctx, W, H } = this;
      // blink timing
      if (this.face.blink) {
        if (!this.blinkAt) this.blinkAt = now + 2000;
        if (now > this.blinkAt && this.blinkT < 0) this.blinkT = now;
      }
      let lid = 0;
      if (this.blinkT >= 0) {
        const t = (now - this.blinkT) / 170;
        lid = t < 0.5 ? t * 2 : 1 - (t - 0.5) * 2;
        if (t >= 1) { this.blinkT = -1; lid = 0; this.blinkAt = now + 2200 + Math.random() * 3200; }
      }
      ctx.save();
      ctx.clearRect(0, 0, W, H);
      const px = W / 2, py = H * 0.92;
      ctx.translate(px, py + (s.bob || 0)); ctx.rotate(((s.tilt || 0) * Math.PI) / 180); ctx.scale(1.04, 1.04); ctx.translate(-px, -py);
      ctx.drawImage(this.base, 0, 0);

      if (lid > 0.02) {
        this.eyes.forEach((e, i) => {
          ctx.fillStyle = this.skin[i];
          ctx.beginPath(); ctx.ellipse(e.x, e.y, this.ew * 1.15, this.eh * 1.35 * lid, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(30,15,30,0.75)'; ctx.lineWidth = Math.max(1.5, this.eh * 0.22); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.ellipse(e.x, e.y + this.eh * 1.35 * lid * 0.5, this.ew * 1.0, this.eh * 0.35 * lid, 0, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
        });
      }
      if (s.blush > 0.02) {
        const cheeks = [[this.eyes[0].x, this.eyes[0].y], [this.eyes[1].x, this.eyes[1].y]];
        cheeks.forEach(([x, y]) => {
          const cy = y + this.eyeDist * 0.42, r = this.eyeDist * 0.28;
          const g = ctx.createRadialGradient(x, cy, 0, x, cy, r);
          g.addColorStop(0, `rgba(255,110,130,${0.5 * s.blush})`); g.addColorStop(1, 'rgba(255,110,130,0)');
          ctx.fillStyle = g; ctx.fillRect(x - r, cy - r, r * 2, r * 2);
        });
      }
      this.drawMouth(s.open || 0, s.wide || 0);
      ctx.restore();
    }
    drawMouth(open, wide) {
      const { ctx, mx, my, mw, band } = this;
      const d = open * mw * 0.85;
      if (d < 1.2) return;
      const shape = 0.78 + 0.32 * ((wide + 1) / 2);           // round -> narrow, wide -> broad
      const rx = mw * 0.42 * shape * (1 + open * 0.06);
      const ry = d * 0.5 * (wide > 0.5 ? 0.85 : 1) + mw * 0.035;
      const cy = my + d * 0.5;
      // dark inside of the mouth, with a rim in the picture's own lip colour so it blends in
      const g = ctx.createRadialGradient(mx, cy, 0, mx, cy, Math.max(rx, ry));
      g.addColorStop(0, '#3b0f16'); g.addColorStop(1, '#190508');
      ctx.save();
      ctx.beginPath(); ctx.ellipse(mx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      ctx.save(); ctx.clip();
      if (open > 0.22) { // upper teeth: warm white, shaded toward the top and sides
        const th = Math.min(ry * 0.7, d * 0.3);
        const tg = ctx.createLinearGradient(0, cy - ry, 0, cy - ry + th);
        tg.addColorStop(0, 'rgba(205,190,180,0.95)'); tg.addColorStop(1, 'rgba(236,228,218,0.95)');
        ctx.fillStyle = tg; ctx.fillRect(mx - rx * 0.78, cy - ry, rx * 1.56, th);
      }
      if (open > 0.45) { ctx.fillStyle = '#9c4048'; ctx.beginPath(); ctx.ellipse(mx, cy + ry * 0.8, rx * 0.5, ry * 0.36, 0, 0, Math.PI * 2); ctx.fill(); } // tongue
      const sh = ctx.createRadialGradient(mx, cy, Math.min(rx, ry) * 0.6, mx, cy, Math.max(rx, ry));
      sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.fillStyle = sh; ctx.fillRect(mx - rx, cy - ry, rx * 2, ry * 2); // darker toward the edges
      ctx.restore();
      ctx.lineWidth = Math.max(1.5, mw * 0.05); ctx.strokeStyle = this.lip; ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.ellipse(mx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke(); // lip rim
      ctx.restore();
      // lower lip and chin follow the jaw down
      ctx.drawImage(this.bandCanvas, band.x, band.y + d);
    }
  }
  root.FacePuppet = FacePuppet;
})(window);
