// Finds the eyes and mouth of a face picture (MediaPipe Face Landmarker, run in the browser).
// fromLandmarks() is plain maths so it can be tested; detect() needs the browser.
(function (root) {
  // landmark numbers of MediaPipe's face mesh
  const L = { eyeA: [33, 133], eyeB: [362, 263], irisA: 468, irisB: 473, lipTop: 13, lipBottom: 14, cornerA: 61, cornerB: 291 };

  function fromLandmarks(pts, W, H) {
    const mid = (a, b) => ({ x: (pts[a].x + pts[b].x) / 2, y: (pts[a].y + pts[b].y) / 2 });
    let a = mid(...L.eyeA), b = mid(...L.eyeB);
    if (pts.length > L.irisB) { a = pts[L.irisA]; b = pts[L.irisB]; } // pupils when the model gives them
    const [eyeL, eyeR] = a.x <= b.x ? [a, b] : [b, a];
    const eyeDistPx = Math.abs(eyeR.x - eyeL.x) * W;
    const halfEye = Math.max(Math.abs(pts[L.eyeA[1]].x - pts[L.eyeA[0]].x), Math.abs(pts[L.eyeB[1]].x - pts[L.eyeB[0]].x)) * W / 2;
    const mouthWn = Math.abs(pts[L.cornerB].x - pts[L.cornerA].x);
    const lip = (pts[L.lipTop].y + pts[L.lipBottom].y) / 2;
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    return {
      eyeL: [eyeL.x, eyeL.y], eyeR: [eyeR.x, eyeR.y],
      mouth: [(pts[L.cornerA].x + pts[L.cornerB].x) / 2, lip],
      mouthW: clamp(mouthWn, 0.04, 0.5),
      eyeScale: clamp(halfEye / (eyeDistPx * 0.3), 0.5, 3),
      mouthOpen: ((pts[L.lipBottom].y - pts[L.lipTop].y) * H) / Math.max(1, mouthWn * W), // > 0.12 = the mouth is open in the picture
    };
  }

  let landmarker = null;
  async function ensure() {
    if (!landmarker) {
      const { FaceLandmarker, FilesetResolver } = await import('/vendor/mp/vision_bundle.mjs');
      const fileset = await FilesetResolver.forVisionTasks('/vendor/mp/wasm');
      landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: '/vendor/face_landmarker.task', delegate: 'CPU' },
        runningMode: 'IMAGE', numFaces: 1,
      });
    }
    return landmarker;
  }
  // all 478 points of the first face (works on images and video frames), or null
  async function rawLandmarks(src) {
    const res = (await ensure()).detect(src);
    return res.faceLandmarks && res.faceLandmarks.length ? res.faceLandmarks[0] : null;
  }
  async function detect(img) {
    const pts = await rawLandmarks(img);
    return pts ? fromLandmarks(pts, img.naturalWidth, img.naturalHeight) : null;
  }

  root.FaceFind = { fromLandmarks, detect, rawLandmarks };
})(typeof window !== 'undefined' ? window : globalThis);
