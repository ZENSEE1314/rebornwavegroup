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
      this.angle = Math.atan2(this.eyes[1].y - this.eyes[0].y, this.eyes[1].x - this.eyes[0].x);
      this.pivotY = Math.min(H * 0.97, (this.eyes[0].y + this.eyes[1].y) / 2 + this.eyeDist * 2.1);
      this.blendH = this.eyeDist * 0.9;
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
      if (this.libSrc) this.buildLib();
    }
    // Real mouth shapes captured from a video (see mouthcap.js). sheet: image, meta: {cw,ch,cols,rows,pw,ph,cells}
    setMouthLib(sheet, meta) {
      this.libSrc = sheet && meta ? { sheet, meta } : null;
      this.buildLib();
    }
    buildLib() {
      this.lib = null;
      if (!this.libSrc) return;
      const { sheet, meta } = this.libSrc, { cw, ch, cols } = meta;
      const pw = meta.pw * this.eyeDist, ph = meta.ph * this.eyeDist;
      // average colour of the still's skin around where the mouth will sit, to match the patches to it
      const rx = Math.max(0, Math.round(this.mx - pw / 2)), ry = Math.max(0, Math.round(this.my - ph / 2));
      const rw = Math.max(4, Math.min(this.W - rx, Math.round(pw))), rh = Math.max(4, Math.min(this.H - ry, Math.round(ph)));
      const ringMean = (d, w, h, b) => {
        let R = 0, G = 0, B = 0, n = 0;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          if (x >= b && x < w - b && y >= b && y < h - b) continue;
          const i = (y * w + x) * 4; R += d[i]; G += d[i + 1]; B += d[i + 2]; n++;
        }
        return [R / n, G / n, B / n];
      };
      const still = ringMean(this.base.getContext('2d').getImageData(rx, ry, rw, rh).data, rw, rh, Math.max(2, Math.round(Math.min(rw, rh) * 0.12)));
      const cells = meta.cells.map((c, n) => {
        const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
        const g = cv.getContext('2d', { willReadFrequently: true });
        g.drawImage(sheet, (n % cols) * cw, Math.floor(n / cols) * ch, cw, ch, 0, 0, cw, ch);
        const id = g.getImageData(0, 0, cw, ch), d = id.data;
        const own = ringMean(d, cw, ch, Math.round(Math.min(cw, ch) * 0.12));
        const sh = [still[0] - own[0], still[1] - own[1], still[2] - own[2]];
        for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, d[i + k] + sh[k]));
        g.putImageData(id, 0, 0);
        g.globalCompositeOperation = 'destination-in'; // soft edges so it blends into the still
        const gx = g.createLinearGradient(0, 0, cw, 0);
        gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(0.2, 'rgba(0,0,0,1)'); gx.addColorStop(0.8, 'rgba(0,0,0,1)'); gx.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gx; g.fillRect(0, 0, cw, ch);
        const gy = g.createLinearGradient(0, 0, 0, ch);
        gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(0.2, 'rgba(0,0,0,1)'); gy.addColorStop(0.8, 'rgba(0,0,0,1)'); gy.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gy; g.fillRect(0, 0, cw, ch);
        return { cv, open: c.open, wide: c.wide };
      });
      this.lib = { cells, pw, ph };
    }
    sample(x, y, r = 4) {
      const g = this.base.getContext('2d');
      const d = g.getImageData(Math.max(0, Math.round(x - r)), Math.max(0, Math.round(y - r)), r * 2, r * 2).data;
      let R = 0, G = 0, B = 0; const n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; }
      return `rgb(${Math.round(R / n)},${Math.round(G / n)},${Math.round(B / n)})`;
    }
    // How far a point of the picture moves for the current head pose. The head bends about the neck;
    // the shoulders stay (they only breathe and sway), so there is one layer and no ghosting.
    map(y, s) {
      const above = this.pivotY - y;
      const W = this.W, H = this.H;
      if (above <= 0) {
        const k = Math.min(1, -above / (H * 0.4));
        return { dx: -(s.sway || 0) * k * W * 0.004, dy: 0, sy: 1 };
      }
      const u = Math.min(1, above / this.blendH), w = u * u * (3 - 2 * u);
      const roll = Math.sin(((s.tilt || 0) * Math.PI) / 180);
      const pitch = s.pitch || 0;
      let dx = above * roll + w * (s.yaw || 0) * W * 0.012;
      dx = Math.max(-W * 0.024, Math.min(W * 0.024, dx));
      return { dx, dy: w * ((s.bob || 0) + pitch * H * 0.004) - above * pitch * 0.012, sy: 1 + pitch * 0.012 * w };
    }
    // s: { open 0..1, wide -1..1, blush 0..1, tilt degrees (roll), yaw/pitch -1..1, bob px, sway, breath 0..1 }
    draw(now, s) {
      const { ctx, W, H } = this;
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
      const bs = 1.06 + (s.breath || 0) * 0.006;
      ctx.translate(W / 2, H); ctx.scale(bs, bs); ctx.translate(-W / 2, -H);
      // the picture, drawn in thin strips so the head can bend about the neck
      const STEP = 4;
      for (let y = 0; y < H; y += STEP) {
        const h = Math.min(STEP, H - y), m = this.map(y + h / 2, s);
        ctx.drawImage(this.base, 0, y, W, h, m.dx, y + m.dy, W, h * m.sy + 0.7);
      }
      const at = (x, y) => this.map(y, s);

      if (lid > 0.02) {
        this.eyes.forEach((e, i) => {
          const m = at(e.x, e.y);
          ctx.save(); ctx.translate(m.dx, m.dy);
          ctx.fillStyle = this.skin[i];
          ctx.beginPath(); ctx.ellipse(e.x, e.y, this.ew * 1.15, this.eh * 1.35 * lid, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(30,15,30,0.75)'; ctx.lineWidth = Math.max(1.5, this.eh * 0.22); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.ellipse(e.x, e.y + this.eh * 1.35 * lid * 0.5, this.ew * 1.0, this.eh * 0.35 * lid, 0, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
          ctx.restore();
        });
      }
      if (s.blush > 0.02) {
        this.eyes.forEach((e) => {
          const cy = e.y + this.eyeDist * 0.42, r = this.eyeDist * 0.28, m = at(e.x, cy);
          const g = ctx.createRadialGradient(e.x + m.dx, cy + m.dy, 0, e.x + m.dx, cy + m.dy, r);
          g.addColorStop(0, `rgba(255,110,130,${0.5 * s.blush})`); g.addColorStop(1, 'rgba(255,110,130,0)');
          ctx.fillStyle = g; ctx.fillRect(e.x + m.dx - r, cy + m.dy - r, r * 2, r * 2);
        });
      }
      const mm = at(this.mx, this.my);
      ctx.save(); ctx.translate(mm.dx, mm.dy);
      this.drawMouth(s.open || 0, s.wide || 0);
      ctx.restore();
      ctx.restore();
    }
    drawRealMouth(open, wide) {
      const { ctx, mx, my } = this, { cells, pw, ph } = this.lib;
      const to = Math.min(1, Math.max(0, open) / 0.6) * 0.9, tw = (Math.max(-1, Math.min(1, wide)) + 1) / 2;
      const ds = cells.map((c, i) => ({ i, d: (c.open - to) ** 2 * 4 + (c.wide - tw) ** 2 })).sort((a, b) => a.d - b.d);
      const [a, b] = ds; // blend the two nearest real mouths so it never snaps
      ctx.save(); ctx.translate(mx, my); ctx.rotate(this.angle);
      const r = a.d + b.d > 0 ? a.d / (a.d + b.d) : 0;
      const sm = Math.min(1, Math.max(0, (r - 0.3) / 0.2)); // mostly the nearest real mouth; fade only near the middle of two
      ctx.globalAlpha = 1; ctx.drawImage(cells[a.i].cv, -pw / 2, -ph / 2, pw, ph);
      if (sm > 0) { ctx.globalAlpha = sm * 0.5; ctx.drawImage(cells[b.i].cv, -pw / 2, -ph / 2, pw, ph); }
      ctx.globalAlpha = 1;
      ctx.restore();
    }
    drawMouth(open, wide) {
      if (this.lib) return this.drawRealMouth(open, wide);
      const { ctx, mx, my, mw, band } = this;
      const d = open * mw * 0.9;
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
