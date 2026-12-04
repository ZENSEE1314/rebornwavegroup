(() => {
  const $ = (s) => document.querySelector(s);
  const CHIPS = {
    'Sweet and a little shy': 'Sweet, gentle and a little shy. Blushes at compliments, speaks softly, loves cute things, tea and cats.',
    'Sassy gamer girl': 'Confident, sassy gamer. Trash-talks playfully, hypes up good plays, uses gaming slang, never mean.',
    'Calm night-radio host': 'Calm, warm and thoughtful, like a late-night radio host. Listens first, gives kind, grounded advice, tells short stories.',
    'Energetic hype host': 'Loud, bouncy and endlessly positive. Celebrates every message, asks viewers questions, keeps the energy high.',
  };
  const els = { name: $('#name'), age: $('#age'), language: $('#language'), personality: $('#personality'), mouthW: $('#mouthW'), eyeScale: $('#eyeScale'), blink: $('#blink'), videoMode: $('#videoMode'), pitch: $('#pitch'), rate: $('#rate') };
  const cv = $('#cv'), box = $('#box');
  let profile = null, puppet = null, img = null, newImageData = null, face = null, trying = null, playing = false, lib = null, libChanged = false, libRemoved = false;

  CHIPS && Object.entries(CHIPS).forEach(([label, text]) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = label;
    b.onclick = () => { els.personality.value = text; };
    $('#chips').append(b);
  });

  const say = (t, bad) => { const m = $('#msg'); m.textContent = t; m.className = bad ? 'bad' : ''; };
  let bankNew = null, clipFile = null, clipUrl = '', clipStamp = 0, clipT = 0, clipFromFrame = false;
  const mode = () => document.querySelector('input[name=mode]:checked').value;
  const toggleTools = () => $('#imageTools').classList.toggle('hide', mode() !== 'image');
  document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', () => { toggleTools(); showPreview(); }));

  async function load() {
    profile = await (await fetch('/api/profile', { cache: 'no-store' })).json();
    els.name.value = profile.name; els.age.value = profile.age; els.language.value = profile.language;
    els.personality.value = profile.personality; els.mouthW.value = profile.face.mouthW; els.eyeScale.value = profile.face.eyeScale ?? 1; els.blink.checked = profile.face.blink;
    els.pitch.value = profile.voice.pitch; els.rate.value = profile.voice.rate;
    face = JSON.parse(JSON.stringify(profile.face));
    els.videoMode.checked = !!profile.face.videoMode; clipT = profile.face.clipT || 0;
    document.querySelector(`input[name=mode][value=${profile.mode}]`).checked = true;
    toggleTools();
    if (profile.hasFace) await loadImage('/api/face?t=' + Date.now());
    if (profile.hasMouths) {
      try {
        const meta = await (await fetch('/api/mouths.json', { cache: 'no-store' })).json();
        const sheet = new Image(); sheet.src = '/api/mouths.png?t=' + Date.now(); await sheet.decode();
        lib = { sheet, meta }; showSheet(sheet);
      } catch { /* keep the drawn mouth */ }
    }
    showPreview();
  }

  function loadImage(src) {
    return new Promise((resolve) => { const i = new Image(); i.onload = () => { img = i; resolve(); }; i.onerror = resolve; i.src = src; });
  }

  async function loadSavedBank(p) {
    try {
      const meta = await (await fetch('/api/bank.json', { cache: 'no-store' })).json();
      const sheet = new Image(); sheet.src = '/api/bank.jpg?t=' + Date.now(); await sheet.decode();
      if (p.bankKey === 'saved') p.setBank(sheet, meta);
    } catch { /* no saved frames */ }
  }
  function showPreview() {
    const on = mode() === 'image' && img;
    cv.classList.toggle('hide', !on); $('#empty').classList.toggle('hide', !!on);
    ['#hL', '#hR', '#hM'].forEach((h) => { $(h).style.display = on ? 'block' : 'none'; });
    if (!on) return;
    face.mouthW = Number(els.mouthW.value); face.eyeScale = Number(els.eyeScale.value); face.blink = els.blink.checked;
    if (!puppet) { puppet = new FacePuppet(cv, img, face); if (lib) puppet.setMouthLib(lib.sheet, lib.meta); } else { puppet.img = img; puppet.setFace(face); }
    // video mode: her own video plays while she talks (the new file from this page, else the saved one)
    const bankKey = !els.videoMode.checked ? '' : bankNew ? 'new' : profile.hasBank ? 'saved' : '';
    if (puppet.bankKey !== bankKey) {
      puppet.bankKey = bankKey;
      if (bankKey === 'new') puppet.setBank(bankNew.sheet, bankNew.meta);
      else if (bankKey === 'saved') loadSavedBank(puppet);
      else puppet.setBank(null, null);
    }
    const clipSrc = !els.videoMode.checked || bankKey ? '' : clipFile ? (clipUrl = clipUrl || URL.createObjectURL(clipFile)) : profile.hasClip ? '/api/clip?t=' + (clipStamp = clipStamp || Date.now()) : '';
    if (puppet.clipKey !== clipSrc) { puppet.clipKey = clipSrc; puppet.setClip(clipSrc || null, clipT); }
    placeHandles();
  }

  // the canvas is drawn "contain" inside the box: find where the picture really sits
  function imageRect() {
    const bw = box.clientWidth, bh = box.clientHeight, ar = cv.width / cv.height;
    let w = bw, h = bw / ar;
    if (h > bh) { h = bh; w = bh * ar; }
    return { x: (bw - w) / 2, y: (bh - h) / 2, w, h };
  }
  function placeHandles() {
    const r = imageRect();
    const set = (el, p) => { el.style.left = r.x + p[0] * r.w + 'px'; el.style.top = r.y + p[1] * r.h + 'px'; };
    set($('#hL'), face.eyeL); set($('#hR'), face.eyeR); set($('#hM'), face.mouth);
  }
  function drag(el, key) {
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing';
      const move = (ev) => {
        const r = imageRect(), b = box.getBoundingClientRect();
        face[key] = [Math.min(1, Math.max(0, (ev.clientX - b.left - r.x) / r.w)), Math.min(1, Math.max(0, (ev.clientY - b.top - r.y) / r.h))];
        placeHandles(); puppet.setFace(face);
      };
      const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.style.cursor = ''; };
      el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
    });
  }
  drag($('#hL'), 'eyeL'); drag($('#hR'), 'eyeR'); drag($('#hM'), 'mouth');
  window.addEventListener('resize', () => img && placeHandles());
  els.mouthW.addEventListener('input', showPreview); els.eyeScale.addEventListener('input', showPreview); els.blink.addEventListener('change', showPreview);

  $('#file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const url = URL.createObjectURL(f);
    await loadImage(url);
    if (!img || !img.naturalWidth) return say('That file is not a picture we can read.', true);
    const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    newImageData = c.toDataURL('image/jpeg', 0.92);
    face = { eyeL: [0.38, 0.4], eyeR: [0.62, 0.4], mouth: [0.5, 0.66], mouthW: 0.16, eyeScale: 1, blink: true };
    els.mouthW.value = face.mouthW; els.eyeScale.value = 1; els.blink.checked = true;
    document.querySelector('input[name=mode][value=image]').checked = true; toggleTools();
    await loadImage(newImageData);
    puppet = null; showPreview(); findFace();
  });

  // real mouth shapes from a video
  function showSheet(sheet) {
    const c = $('#sheetPrev'); c.width = sheet.width; c.height = sheet.height;
    c.getContext('2d').drawImage(sheet, 0, 0); c.classList.remove('hide');
  }
  $('#capture').onclick = async () => {
    const f = $('#video').files[0];
    if (!f) return say('Choose a video first.', true);
    if (!$('#vrights').checked) return say('Tick the box to confirm the video is yours or you have permission.', true);
    const prog = $('#prog'); prog.classList.remove('hide'); prog.value = 0;
    $('#capture').disabled = true;
    try {
      say('Watching the video and learning the mouth shapes. This takes about twice the length of the video.');
      const r = await MouthCap.capture(f, { onProgress: (p, n) => { prog.value = p; say(`Learning mouth shapes... ${n} frames with a face`); } });
      bankNew = r.bank || null; if (puppet) puppet.bankKey = null; clipFile = f; clipT = r.neutral.t || 0; clipFromFrame = $('#useFrame').checked; if (clipUrl) URL.revokeObjectURL(clipUrl); clipUrl = '';
      lib = { sheet: r.sheet, meta: r.meta }; libChanged = true; libRemoved = false; showSheet(r.sheet);
      if ($('#useFrame').checked) {
        newImageData = r.neutral.canvas.toDataURL('image/jpeg', 0.92);
        await loadImage(newImageData);
        face = { ...face, ...r.neutral.face, blink: face.blink };
        els.mouthW.value = face.mouthW; els.eyeScale.value = face.eyeScale;
        document.querySelector('input[name=mode][value=image]').checked = true; toggleTools();
        puppet = null;
      } else if (puppet) puppet.setMouthLib(r.sheet, r.meta);
      showPreview();
      say(`Done: ${r.frames} frames used. Press "Try the lip sync" to see it, then Save.`);
    } catch (e) { say(e.message, true); }
    prog.classList.add('hide'); $('#capture').disabled = false;
  };
  $('#dropMouths').onclick = () => {
    lib = null; libChanged = false; libRemoved = true; $('#sheetPrev').classList.add('hide');
    if (puppet) puppet.setMouthLib(null, null);
    say('The drawn mouth will be used. Press Save to keep this.');
  };

  // automatic eyes + mouth
  async function findFace(quiet) {
    if (!img) return;
    say('Looking for her face...');
    try {
      const f = await FaceFind.detect(img);
      if (!f) return say('No face found. Drag the dots onto the eyes and mouth yourself.', true);
      face = { ...face, eyeL: f.eyeL, eyeR: f.eyeR, mouth: f.mouth, mouthW: f.mouthW, eyeScale: f.eyeScale };
      els.mouthW.value = f.mouthW; els.eyeScale.value = f.eyeScale;
      showPreview();
      say(f.mouthOpen > 0.12 ? 'Found her, but her mouth is open in this picture. A closed mouth looks better.' : 'Found her eyes and mouth. Check the dots, then try the lip sync.', f.mouthOpen > 0.12);
    } catch (e) {
      console.error(e);
      say('The face finder could not run here. Drag the dots yourself.', true);
    }
  }
  $('#find').onclick = () => findFace();

  // plays a sentence through the same lip-sync the stage uses, silently
  els.videoMode.addEventListener('change', showPreview);
  $('#try').onclick = () => {
    if (!puppet) return;
    cancelAnimationFrame(trying); playing = true;
    const text = 'Hello everyone, welcome to my stream! Thank you for coming, I love talking with you.';
    const sync = new LipSync.TextLipSync(text, 'en', 5200);
    let o = 0, w = 0;
    const loop = (now) => {
      const t = sync.frame(now);
      o += (t.o - o) * 0.5; w += (t.w - w) * 0.4;
      const h = Motion.headPose(now / 1000, { speaking: true, nod: o > 0.7 ? 0.6 : 0 });
      puppet.draw(now, { open: o, wide: w, blush: 0.2, tilt: h.roll, yaw: h.yaw, pitch: h.pitch, bob: 0, talking: true });
      if (!t.done) trying = requestAnimationFrame(loop); else playing = false;
    };
    trying = requestAnimationFrame(loop);
  };
  // the preview idles with the same head movement the stage uses
  (function idle(now) {
    if (puppet && mode() === 'image' && !playing) {
      const h = Motion.headPose(now / 1000, {});
      puppet.draw(now, { open: 0, wide: 0, blush: 0, tilt: h.roll, yaw: h.yaw, pitch: h.pitch, bob: 0, sway: Math.sin(now / 2300), breath: (Math.sin(now / 2100) + 1) / 2 });
    }
    requestAnimationFrame(idle);
  })(0);

  $('#remove').onclick = async () => {
    const r = await fetch('/api/face', { method: 'POST', body: JSON.stringify({ remove: true }) });
    if (r.ok) { img = null; puppet = null; newImageData = null; document.querySelector('input[name=mode][value=mei]').checked = true; toggleTools(); showPreview(); say('Picture removed.'); }
  };

  $('#hello').onclick = () => {
    const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    ws.onopen = () => { ws.send(JSON.stringify({ type: 'test-say', text: `Hi everyone, I'm ${els.name.value || 'your host'}! Nice to meet you.`, lang: 'en' })); setTimeout(() => ws.close(), 500); };
    say('Open the stage page to see her say it.');
  };

  $('#save').onclick = async () => {
    say('Saving...');
    try {
      if (mode() === 'image' && newImageData) {
        if (!$('#rights').checked && !$('#vrights').checked) throw new Error('Tick the box to confirm you have the right to use this picture.');
        const r = await fetch('/api/face', { method: 'POST', body: JSON.stringify({ image: newImageData, rights: true }) });
        const j = await r.json(); if (!r.ok) throw new Error(j.error);
        newImageData = null;
      }
      if (mode() === 'image' && !img) throw new Error('Choose a picture first.');
      if (libChanged && lib) {
        if (!$('#vrights').checked) throw new Error('Tick the box to confirm the video is yours or you have permission.');
        const r = await fetch('/api/mouths', { method: 'POST', body: JSON.stringify({ sheet: lib.sheet.toDataURL('image/png'), meta: lib.meta, rights: true }) });
        const j = await r.json(); if (!r.ok) throw new Error(j.error);
        libChanged = false;
      } else if (libRemoved) { await fetch('/api/mouths', { method: 'POST', body: JSON.stringify({ remove: true }) }); libRemoved = false; }
      let hasClip = !!profile.hasClip, hasBank = !!profile.hasBank;
      if (els.videoMode.checked && (bankNew || clipFile)) {
        if (!$('#vrights').checked) throw new Error('Tick the box to confirm the video is yours or you have permission.');
        if (!clipFromFrame) throw new Error('Video mode needs her picture to be a frame of the same video: capture again with "Use the calmest frame of the video" ticked.');
        say('Saving the frames from your video...');
        const up = async (url, body) => { const r = await fetch(url, { method: 'POST', headers: { 'x-rights': '1' }, body }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
        if (bankNew) {
          const blob = await new Promise((res) => bankNew.sheet.toBlob(res, 'image/jpeg', 0.85));
          if (!blob) throw new Error('Could not prepare the frames.');
          await up('/api/bank?part=sheet', blob);
          profile = await up('/api/bank?part=meta', JSON.stringify(bankNew.meta));
          hasBank = true; bankNew = null; if (puppet) puppet.bankKey = null;
        } else {
          if (clipFile.size > 12 * 1024 * 1024) throw new Error('The video must be under 12 MB for video mode.');
          profile = await up('/api/clip', clipFile); hasClip = true; clipFile = null; clipStamp = 0; clipUrl = '';
        }
      }
      const body = {
        name: els.name.value, age: Number(els.age.value), personality: els.personality.value, language: els.language.value, mode: mode(),
        face: { ...face, mouthW: Number(els.mouthW.value), eyeScale: Number(els.eyeScale.value), blink: els.blink.checked, videoMode: els.videoMode.checked && (hasClip || hasBank), clipT },
        voice: { pitch: Number(els.pitch.value), rate: Number(els.rate.value), openaiVoice: profile.voice.openaiVoice },
      };
      const r = await fetch('/api/profile', { method: 'POST', body: JSON.stringify(body) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      profile = j; say('Saved. The stage has updated.');
    } catch (e) { say(e.message, true); }
  };
  load();
})();
