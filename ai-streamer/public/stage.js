(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const q = new URLSearchParams(location.search);
  if (q.get('bg') === 'clear') document.body.classList.add('clear');
  if (q.get('chat') === '0') document.body.classList.add('nochat');
  if (q.get('preview') === '1') document.body.classList.add('preview'); // a silent preview inside the studio: never starts the voice

  // ---------- face ----------
  const eyeL = $('#eyeL'), eyeR = $('#eyeR'), head = $('#head');
  const openL = $('.open', eyeL), openR = $('.open', eyeR);
  const happyL = $('.happy', eyeL), happyR = $('.happy', eyeR);
  const irisL = $('.iris', eyeL), irisR = $('.iris', eyeR);
  const browL = $('#browL'), browR = $('#browR');
  const blushL = $('#blushL'), blushR = $('#blushR');
  const mFill = $('#mouthFill'), mTongue = $('#mouthTongue'), mLine = $('#mouthLine');

  // emotion -> face targets
  const FACES = {
    neutral:   { brow: 0,   tilt: 0,  eye: 1,    smile: 0.35, blush: 0.32, arcs: false, wink: false, gazeY: 0 },
    happy:     { brow: -4,  tilt: 0,  eye: 1,    smile: 1,    blush: 0.45, arcs: false, wink: false, gazeY: 0 },
    shy:       { brow: 2,   tilt: -6, eye: 0.96, smile: 0.55, blush: 0.85, arcs: false, wink: false, gazeY: 5 },
    surprised: { brow: -12, tilt: 0,  eye: 1.1,  smile: 0.1,  blush: 0.3,  arcs: false, wink: false, gazeY: 0, wide: true },
    wink:      { brow: -3,  tilt: 0,  eye: 1,    smile: 1,    blush: 0.45, arcs: false, wink: true,  gazeY: 0 },
    sad:       { brow: 2,   tilt: 9,  eye: 0.95, smile: -0.7, blush: 0.15, arcs: false, wink: false, gazeY: 3 },
  };
  let face = FACES.neutral, faceName = 'neutral';
  const cur = { brow: 0, tilt: 0, eye: 1, smile: 0.35, blush: 0.32, gazeY: 0, gazeX: 0, mouth: 0, wide: 0 };
  let sync = null, profile = null, puppet = null;
  const pose = { yaw: 0, pitch: 0, roll: 0 };
  let nod = 0, lastMouth = 0, armUp = 0, armWant = 0, gestureUntil = 0;
  const armEl = $('#armR'), upperEl = $('#upperR'), foreEl = $('#foreR'), handEl = $('#handR');
  let blinkAt = performance.now() + 2500, blinkT = -1;
  let speakingNow = false;
  let gazeTX = 0, gazeNext = 0;
  let happyHold = 0; // arcs ("^ ^") shown for a moment on happy

  function setEmotion(name) {
    faceName = FACES[name] ? name : 'neutral';
    face = FACES[faceName];
    if (faceName === 'happy') happyHold = performance.now() + 1600;
  }

  const lerp = (a, b, k) => a + (b - a) * k;
  function drawMouth(open, smile, wide) {
    const y = 414;
    const w = 11 + open * 7 + wide * 3.5;
    if (open < 0.06) {
      mFill.setAttribute('d', ''); mTongue.setAttribute('d', '');
      const lift = smile * 10;
      mLine.setAttribute('d', `M${300 - 14},${y - lift * 0.15} Q300,${y + lift} ${300 + 14},${y - lift * 0.15}`);
      return;
    }
    mLine.setAttribute('d', '');
    const h = 4 + open * 30;
    const lift = Math.max(0, smile) * 5;
    mFill.setAttribute('d', `M${300 - w},${y - lift} Q300,${y - 5 - lift * 0.4} ${300 + w},${y - lift} Q300,${y + h * 1.9} ${300 - w},${y - lift} Z`);
    mTongue.setAttribute('d', open > 0.35
      ? `M${300 - w * 0.5},${y + h * 0.95} Q300,${y + h * 0.35} ${300 + w * 0.5},${y + h * 0.95} Q300,${y + h * 1.3} ${300 - w * 0.5},${y + h * 0.95} Z` : '');
  }

  function frame(now) {
    // blink
    let lid = 1;
    if (now > blinkAt && blinkT < 0) blinkT = now;
    if (blinkT >= 0) {
      const t = (now - blinkT) / 160;
      lid = t < 0.5 ? 1 - t * 2 * 0.95 : 0.05 + (t - 0.5) * 2 * 0.95;
      if (t >= 1) { blinkT = -1; lid = 1; blinkAt = now + 2200 + Math.random() * 3200; }
    }
    // gaze wander
    if (now > gazeNext) { gazeTX = speakingNow ? 0 : (Math.random() - 0.5) * 8; gazeNext = now + 1500 + Math.random() * 2500; }

    // mouth: from the speech (words or real audio)
    let tgt = { o: 0, w: 0 };
    if (speakingNow && sync) tgt = sync.frame(now);
    else if (speakingNow) tgt = { o: 0.3 + 0.3 * Math.abs(Math.sin(now / 110)), w: 0 };
    cur.mouth = lerp(cur.mouth, tgt.o, 0.5);
    cur.wide = lerp(cur.wide, tgt.w, 0.4);

    const k = 0.14;
    cur.brow = lerp(cur.brow, face.brow, k); cur.tilt = lerp(cur.tilt, face.tilt, k);
    cur.eye = lerp(cur.eye, face.eye, k); cur.smile = lerp(cur.smile, face.smile, k);
    cur.blush = lerp(cur.blush, face.blush, k); cur.gazeY = lerp(cur.gazeY, face.gazeY, k);
    cur.gazeX = lerp(cur.gazeX, gazeTX, 0.08);

    const arcs = faceName === 'happy' && now < happyHold && !speakingNow;
    const winkR = face.wink;
    const lidL = lid, lidR = winkR ? 0.05 : lid;
    const eyeTf = (l) => `translate(0,-31) scale(${cur.eye.toFixed(3)},${(l * cur.eye).toFixed(3)}) translate(0,31)`;
    openL.setAttribute('transform', eyeTf(lidL)); openR.setAttribute('transform', eyeTf(lidR));
    openL.style.display = arcs ? 'none' : ''; openR.style.display = arcs || winkR ? 'none' : '';
    happyL.style.display = arcs ? '' : 'none'; happyR.style.display = arcs || winkR ? '' : 'none';
    const g = `translate(${cur.gazeX.toFixed(2)},${cur.gazeY.toFixed(2)})`;
    irisL.setAttribute('transform', g); irisR.setAttribute('transform', g);

    browL.setAttribute('transform', `translate(0,${cur.brow.toFixed(2)}) rotate(${(-cur.tilt).toFixed(2)} 251 284)`);
    browR.setAttribute('transform', `translate(0,${cur.brow.toFixed(2)}) rotate(${cur.tilt.toFixed(2)} 349 284)`);
    blushL.setAttribute('opacity', cur.blush.toFixed(2)); blushR.setAttribute('opacity', cur.blush.toFixed(2));
    drawMouth(cur.mouth, cur.smile, cur.wide + (face.wide ? 0.6 : 0));

    // head movement: drifting sway, a nod whenever the mouth snaps open on a stressed sound, plus her mood
    if (cur.mouth > 0.7 && lastMouth <= 0.7) nod = 1;
    lastMouth = cur.mouth; nod *= 0.92;
    const hp = Motion.headPose(now / 1000, { speaking: speakingNow, nod, emotion: faceName });
    pose.yaw = lerp(pose.yaw, hp.yaw, 0.12); pose.pitch = lerp(pose.pitch, hp.pitch, 0.12); pose.roll = lerp(pose.roll, hp.roll, 0.1);
    const bob = Math.sin(now / 1300) * 1.2 + (speakingNow ? Math.sin(now / 210) * 1.2 : 0);
    head.setAttribute('transform', `translate(${(pose.yaw * 7).toFixed(2)},${(bob + pose.pitch * 5).toFixed(2)}) rotate(${pose.roll.toFixed(2)} 300 470)`);

    // hand: waves when she greets or thanks someone
    armWant = now < gestureUntil ? 1 : 0;
    armUp = lerp(armUp, armWant, 0.08);
    if (armUp > 0.02) {
      const a = Motion.waveArm(now / 1000, armUp);
      armEl.style.display = '';
      upperEl.setAttribute('transform', `rotate(${a.upper.toFixed(1)})`);
      foreEl.setAttribute('transform', `translate(0 122) rotate(${a.fore.toFixed(1)})`);
      handEl.setAttribute('transform', `translate(0 112) rotate(${a.hand.toFixed(1)})`);
    } else armEl.style.display = 'none';

    if (puppet) puppet.draw(now, { open: cur.mouth, wide: cur.wide, blush: Math.max(0, cur.blush - 0.25) * 1.4, tilt: pose.roll, yaw: pose.yaw, pitch: pose.pitch, bob: Math.sin(now / 1300) * 1.5, sway: Math.sin(now / 2300) * 1, breath: (Math.sin(now / 2100) + 1) / 2, talking: speakingNow });
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- voice ----------
  let started = false;
  const synth = window.speechSynthesis;
  const LANG_TAG = { en: 'en', zh: 'zh', id: 'id' };
  const FEMALE = /female|woman|zira|samantha|aria|jenny|michelle|xiaoxiao|xiaoyi|yaoyao|huihui|tingting|meijia|karen|google|gadis|damayanti|microsoft/i;
  function voiceFor(lang) {
    if (!synth) return null;
    const vs = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith(LANG_TAG[lang] || 'en'));
    // no voice for that language (common on a fresh Windows): use any voice rather than staying silent
    const any = synth.getVoices();
    return vs.find((v) => FEMALE.test(v.name)) || vs[0] || any.find((v) => /^en/i.test(v.lang)) || any[0] || null;
  }
  window.__stageState = () => ({ started, voices: synth ? synth.getVoices().length : 0 });

  // ---------- say ----------
  const caption = $('#caption'), captionText = $('#captionText');
  const sayQueue = [];
  let busy = false;
  let ws;

  function finish() { speakingNow = false; sync = null; setEmotion('neutral'); caption.classList.remove('on'); busy = false; if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'done' })); next(); }

  function next() {
    if (busy || !sayQueue.length) return;
    busy = true;
    const m = sayQueue.shift();
    captionText.textContent = m.text;
    caption.classList.add('on');
    setEmotion(m.emotion);
    if (['join', 'follow', 'gift'].includes(m.kind) || /\b(hi|hello|hey|welcome|bye|halo|hai|selamat)\b|你好|欢迎|再见|嗨/i.test(m.text)) gestureUntil = performance.now() + 2800;
    speakingNow = true;
    const estimate = 900 + m.text.length * (m.lang === 'zh' ? 260 : 75);
    let ended = false;
    const end = () => { if (!ended) { ended = true; clearTimeout(timer); finish(); } };
    const timer = setTimeout(end, estimate + 8000);
    const v = profile || { voice: { pitch: 1.3, rate: 1.05 } };

    const browserVoice = () => {
      const voice = started ? voiceFor(m.lang) : null;
      sync = new LipSync.TextLipSync(m.text, m.lang, estimate / (v.voice.rate || 1));
      if (synth && voice) {
        const u = new SpeechSynthesisUtterance(m.text);
        u.voice = voice; u.lang = voice.lang; u.pitch = v.voice.pitch; u.rate = v.voice.rate;
        u.onboundary = (e) => sync && sync.boundary(e.charIndex);
        u.onend = end; u.onerror = end;
        synth.cancel(); synth.speak(u);
      } else setTimeout(end, estimate); // no voice here: still animate and caption
    };

    if (started && profile && profile.tts) {
      fetch('/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: m.text, lang: m.lang }) })
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('tts'))))
        .then(async (blob) => {
          const audio = new Audio(URL.createObjectURL(blob));
          sync = new LipSync.AudioLipSync(audio);
          await sync.resume();
          audio.onended = end; audio.onerror = end;
          await audio.play();
        })
        .catch(() => { if (!ended) browserVoice(); });
    } else browserVoice();
  }

  // ---------- chat bubbles ----------
  const bubbles = $('#bubbles');
  function bubble(user, text) {
    const d = document.createElement('div');
    d.className = 'bubble';
    const b = document.createElement('b'); b.textContent = user;
    d.append(b, document.createTextNode(text));
    bubbles.append(d);
    while (bubbles.children.length > 4) bubbles.firstChild.remove();
    setTimeout(() => d.classList.add('out'), 11000);
    setTimeout(() => d.remove(), 11700);
  }

  // ---------- connection ----------
  function connect() {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === 'say') { sayQueue.push(m); next(); }
      else if (m.type === 'chat') bubble(m.user, m.text);
      else if (m.type === 'profile') loadProfile();
    };
    ws.onclose = () => setTimeout(connect, 2000);
  }
  connect();

  const startBtn = $('#start');
  function wake() {
    started = true; startBtn.classList.add('hide');
    if (synth) { synth.getVoices(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); }
  }
  startBtn.addEventListener('click', wake);
  if (q.get('autostart') === '1') wake();
  if (synth) synth.onvoiceschanged = () => {};

  // ---------- who she is ----------
  const photo = $('#photo'), svg = $('#mei');
  async function loadProfile() {
    try { profile = await (await fetch('/api/profile', { cache: 'no-store' })).json(); } catch { return; }
    $('#liveName').textContent = profile.name;
    document.title = profile.name + ' - live';
    if (profile.mode === 'image' && profile.hasFace) {
      const img = new Image();
      img.onload = async () => {
        if (puppet) { puppet.img = img; puppet.setFace(profile.face); } else puppet = new FacePuppet(photo, img, profile.face);
        window.__puppet = puppet; // handy for checking the blink in the browser console
        puppet.setMouthLib(null, null);
        if (profile.hasMouths) { // real mouth shapes captured from her video
          try {
            const meta = await (await fetch('/api/mouths.json', { cache: 'no-store' })).json();
            const sheet = new Image(); sheet.src = '/api/mouths.png?t=' + Date.now(); await sheet.decode();
            puppet.setMouthLib(sheet, meta);
          } catch { /* keep the drawn mouth */ }
        }
        puppet.setBank(null, null); puppet.setClip(null, 0);
        if (profile.face.videoMode && profile.hasBank) { // frames cut from her video, matched to her words
          try {
            const meta = await (await fetch('/api/bank.json', { cache: 'no-store' })).json();
            const sheet = new Image(); sheet.src = '/api/bank.jpg?t=' + Date.now(); await sheet.decode();
            puppet.setBank(sheet, meta);
          } catch { /* fall back to the clip below */ }
        }
        if (!puppet.bank && profile.hasClip && profile.face.videoMode) puppet.setClip('/api/clip?t=' + Date.now(), profile.face.clipT); // her own video while she talks
        photo.style.display = 'block'; svg.style.display = 'none'; document.body.classList.add('photo');
      };
      img.src = '/api/face?t=' + Date.now();
    } else {
      puppet = null; photo.style.display = 'none'; svg.style.display = ''; document.body.classList.remove('photo');
    }
  }
  loadProfile();

  window.__mei = { setEmotion, say: (text, emotion = 'happy', lang = 'en') => { sayQueue.push({ text, emotion, lang }); next(); } };
})();
