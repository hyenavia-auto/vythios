/* Vythios — background removal core: U2Net-p segmentation (ONNX Runtime Web, WASM)
   plus manual helpers (color flood erase, soft brush, alpha mask). Runs fully in-tab. */
const BGRemove = (() => {
  const ORT_DIR = 'assets/vendor/ort/';
  const MODEL_URL = 'assets/models/u2netp.onnx';
  const SIZE = 320;
  const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
  let ortP = null, sessP = null;

  // ---------- pure helpers ----------
  // Flood-erase the connected area around (x,y) whose color is within tolerance (%). Mutates alpha.
  function floodErase(img, w, h, x, y, tolerance) {
    if (x < 0 || y < 0 || x >= w || y >= h) return 0;
    const d = img.data, si = (y * w + x) * 4;
    if (d[si + 3] === 0) return 0;
    const sr = d[si], sg = d[si + 1], sb = d[si + 2];
    const t2 = (Math.max(0, Math.min(100, tolerance)) / 100 * 255) ** 2 * 3;
    const seen = new Uint8Array(w * h), stack = [y * w + x];
    let n = 0;
    seen[y * w + x] = 1;
    while (stack.length) {
      const p = stack.pop(), i = p * 4;
      const dr = d[i] - sr, dg = d[i + 1] - sg, db = d[i + 2] - sb;
      if (dr * dr + dg * dg + db * db > t2 && p !== y * w + x) continue;
      if (d[i + 3] === 0) continue;
      d[i + 3] = 0; n++;
      const px = p % w, py = (p - px) / w;
      if (px > 0 && !seen[p - 1]) { seen[p - 1] = 1; stack.push(p - 1); }
      if (px < w - 1 && !seen[p + 1]) { seen[p + 1] = 1; stack.push(p + 1); }
      if (py > 0 && !seen[p - w]) { seen[p - w] = 1; stack.push(p - w); }
      if (py < h - 1 && !seen[p + w]) { seen[p + w] = 1; stack.push(p + w); }
    }
    return n;
  }

  // Soft round brush. erase=true clears alpha to 0; false restores pixels from `orig`.
  function brush(img, orig, w, h, cx, cy, radius, erase) {
    const d = img.data, o = orig.data, r = Math.max(1, radius), r2 = r * r, edge = 2;
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(h - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx, dy = y - cy, dist2 = dx * dx + dy * dy;
        if (dist2 > r2) continue;
        const f = Math.max(0, Math.min(1, (r - Math.sqrt(dist2)) / edge + 0.5));
        const i = (y * w + x) * 4;
        if (erase) d[i + 3] = Math.round(d[i + 3] * (1 - f));
        else {
          d[i] = o[i]; d[i + 1] = o[i + 1]; d[i + 2] = o[i + 2];
          d[i + 3] = Math.max(d[i + 3], Math.round(o[i + 3] * f));
        }
      }
    }
  }

  // Replace alpha channel from an alpha map (row-major, length w*h). Keeps RGB.
  function applyAlpha(img, alpha) {
    const d = img.data, n = Math.min(alpha.length, d.length / 4);
    for (let p = 0; p < n; p++) d[p * 4 + 3] = alpha[p];
  }

  // ---------- AI (U2Net-p) ----------
  function loadOrt() {
    if (!ortP) ortP = (async () => {
      if (!window.ort) {
        await new Promise((res, rej) => {
          const s = document.createElement('script');
          s.src = ORT_DIR + 'ort.min.js';
          s.onload = res;
          s.onerror = () => rej(new Error('Could not load the ONNX runtime file'));
          document.head.appendChild(s);
        });
      }
      const ort = window.ort;
      if (!ort) throw new Error('ONNX runtime did not start');
      ort.env.wasm.wasmPaths = new URL(ORT_DIR, location.href).href;
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      return ort;
    })();
    ortP = ortP.catch(e => { ortP = null; throw e; });
    return ortP;
  }

  function loadSession(stage) {
    if (!sessP) sessP = (async () => {
      const ort = await loadOrt();
      if (stage) stage('model');
      const res = await fetch(MODEL_URL);
      if (!res.ok) throw new Error('Could not download the segmentation model (' + res.status + ')');
      const buf = await res.arrayBuffer();
      return ort.InferenceSession.create(buf, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    })();
    sessP = sessP.catch(e => { sessP = null; throw e; });
    return sessP;
  }

  // Segment srcCanvas -> Uint8ClampedArray alpha at srcCanvas size (0..255).
  async function runAI(srcCanvas, stage) {
    const w = srcCanvas.width, h = srcCanvas.height;
    if (!w || !h) throw new Error('No image loaded');
    stage && stage('runtime');
    const ort = await loadOrt();
    const session = await loadSession(stage);
    stage && stage('infer');
    await new Promise(r => setTimeout(r, 30)); // let the status paint before WASM blocks the thread

    const small = document.createElement('canvas');
    small.width = small.height = SIZE;
    const sx = small.getContext('2d', { willReadFrequently: true });
    sx.fillStyle = '#ffffff'; sx.fillRect(0, 0, SIZE, SIZE);
    const scale = Math.min(SIZE / w, SIZE / h);
    const dw = Math.max(1, Math.round(w * scale)), dh = Math.max(1, Math.round(h * scale));
    sx.drawImage(srcCanvas, Math.round((SIZE - dw) / 2), Math.round((SIZE - dh) / 2), dw, dh);
    const px = sx.getImageData(0, 0, SIZE, SIZE).data;
    const input = new Float32Array(3 * SIZE * SIZE);
    for (let i = 0, p = 0; i < px.length; i += 4, p++) {
      for (let c = 0; c < 3; c++) input[c * SIZE * SIZE + p] = (px[i + c] / 255 - MEAN[c]) / STD[c];
    }
    const feeds = {};
    feeds[session.inputNames[0]] = new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]);
    const out = await session.run(feeds);
    const key = session.outputNames.includes('d1') ? 'd1' : session.outputNames[0];
    const pred = out[key] || out[session.outputNames[0]];
    const m = pred.data;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < m.length; i++) { if (m[i] < lo) lo = m[i]; if (m[i] > hi) hi = m[i]; }
    const range = hi - lo || 1;

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = maskCanvas.height = SIZE;
    const mx = maskCanvas.getContext('2d', { willReadFrequently: true });
    const md = mx.createImageData(SIZE, SIZE);
    for (let p = 0; p < SIZE * SIZE; p++) {
      const v = Math.max(0, Math.min(255, Math.round((m[p] - lo) / range * 255)));
      md.data[p * 4] = md.data[p * 4 + 1] = md.data[p * 4 + 2] = v;
      md.data[p * 4 + 3] = 255;
    }
    mx.putImageData(md, 0, 0);

    const full = document.createElement('canvas');
    full.width = w; full.height = h;
    const fx = full.getContext('2d', { willReadFrequently: true });
    fx.imageSmoothingEnabled = true; fx.imageSmoothingQuality = 'high';
    fx.drawImage(maskCanvas, 0, 0, w, h);
    const fd = fx.getImageData(0, 0, w, h).data;
    const alpha = new Uint8ClampedArray(w * h);
    for (let p = 0; p < alpha.length; p++) {
      const v = fd[p * 4] / 255;
      // light contrast curve to drop faint halo, keep soft hair edges
      alpha[p] = Math.round(Math.max(0, Math.min(1, (v - 0.04) / 0.92)) * 255);
    }
    return alpha;
  }

  return { floodErase, brush, applyAlpha, runAI };
})();
