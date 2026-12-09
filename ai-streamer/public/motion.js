// Natural head movement for the talking host: drifting idle sway, nods on emphasis,
// and moods (shy looks down, surprised pulls back...). Pure maths, so it can be tested.
(function (root) {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const MOODS = {
    neutral: { yaw: 0, pitch: 0, roll: 0 },
    happy: { yaw: 0.1, pitch: -0.1, roll: 2.2 },
    shy: { yaw: -0.45, pitch: 0.55, roll: -3 },
    surprised: { yaw: 0, pitch: -0.55, roll: 0 },
    wink: { yaw: 0.2, pitch: -0.05, roll: 3 },
    sad: { yaw: -0.1, pitch: 0.65, roll: -1.5 },
  };

  // t: seconds. speaking: bool. nod: 0..1 (decaying kick on a stressed word). Returns yaw/pitch -1..1, roll degrees.
  function headPose(t, { speaking = false, nod = 0, emotion = 'neutral' } = {}) {
    const m = MOODS[emotion] || MOODS.neutral;
    const talk = speaking ? 1 : 0;
    const yaw = Math.sin(t * 0.45) * 0.5 + Math.sin(t * 0.97 + 1) * 0.25 + talk * Math.sin(t * 1.7) * 0.35 + m.yaw;
    const pitch = Math.sin(t * 0.6 + 2) * 0.3 + talk * Math.sin(t * 2.3) * 0.12 + nod * 0.9 + m.pitch;
    const roll = Math.sin(t / 2.1) * 0.9 + talk * Math.sin(t * 1.3 + 0.5) * 0.8 + m.roll;
    return { yaw: clamp(yaw, -1, 1), pitch: clamp(pitch, -1, 1), roll: clamp(roll, -4, 4) };
  }

  // Arm wave: returns the angles (degrees) of the raised arm, 0..1 = how far up it is.
  function waveArm(t, up) {
    const e = clamp(up, 0, 1);
    const wave = Math.sin(t * 9) * 16 * e;
    return { upper: -20 * e, fore: -146 * e + wave, hand: Math.sin(t * 9 + 1) * 10 * e };
  }

  root.Motion = { headPose, waveArm, MOODS };
})(typeof window !== 'undefined' ? window : globalThis);
