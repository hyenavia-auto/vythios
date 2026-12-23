/* Vythios OCR core: Tesseract.js 6 + WASM core + English fast model, all vendored same-origin.
   Images and PDFs (PDF pages rendered with pdf.js from editor.js). Nothing leaves the device. */
const OCRTools = (() => {
  const BASE = 'assets/vendor/tesseract/';
  let workerP = null;   // Promise<worker>
  let sink = null;      // progress callback for the current job

  const isPdf = f => f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''));

  function resetWorker() {
    if (!workerP) return;
    const p = workerP; workerP = null;
    p.then(w => { try { w.terminate(); } catch (_) {} }).catch(() => {});
  }

  function getWorker() {
    if (workerP) return workerP;
    const base = new URL(BASE, document.baseURI).href;
    workerP = loadScript(base + 'tesseract.min.js', () => !!window.Tesseract)
      .then(() => window.Tesseract.createWorker('eng', 1, {
        workerPath: base + 'worker.min.js',
        corePath: base + 'tesseract-core-simd-lstm.wasm.js',
        langPath: base,
        logger: m => { if (sink && m && m.status) sink({ status: m.status, progress: Number(m.progress) || 0 }); },
        errorHandler: e => { if (sink) sink({ status: 'error', error: String((e && e.message) || e || 'OCR engine error').slice(0, 200) }); },
      }))
      .catch(e => { workerP = null; throw new Error('could not load OCR engine (' + ((e && e.message) || e) + ')'); });
    return workerP;
  }

  const cleanText = t => String(t || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  async function recognize(input, onProgress) {
    sink = onProgress ? m => onProgress({ ...m, page: 1, pages: 1 }) : null;
    const w = await getWorker();
    let r;
    try { r = await w.recognize(input); }
    catch (e) { throw new Error('OCR failed: ' + ((e && e.message) || e || 'unknown error')); }
    return {
      text: cleanText(r && r.data && r.data.text),
      confidence: Math.round(Number(r && r.data && r.data.confidence) || 0),
    };
  }

  async function recognizeFile(file, onProgress) {
    if (!file) throw new Error('choose an image or PDF first');
    if (!isPdf(file)) {
      const r = await recognize(file, onProgress);
      return { text: r.text, pages: 1, confidence: r.confidence };
    }
    if (typeof EDITOR === 'undefined' || !EDITOR.pdfjs) throw new Error('PDF OCR needs editor.js loaded on this page');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let pj;
    try { pj = await EDITOR.pdfjs(); } catch (e) { throw new Error('could not load the PDF renderer (' + ((e && e.message) || e) + ')'); }
    const doc = await pj.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
    const pages = doc.numPages;
    const texts = [];
    let confSum = 0;
    try {
      for (let p = 1; p <= pages; p++) {
        sink = onProgress ? m => onProgress({ ...m, page: p, pages }) : null;
        if (sink) sink({ status: 'rendering page', progress: 0 });
        const page = await doc.getPage(p);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(2, 3000 / Math.max(base.width, base.height)); // 2x quality, capped at 3000 px
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        page.cleanup();
        sink = onProgress ? m => onProgress({ ...m, page: p, pages }) : null;
        const w = await getWorker();
        let r;
        try { r = await w.recognize(canvas); }
        catch (e) { throw new Error('OCR failed on page ' + p + ': ' + ((e && e.message) || e || 'unknown error')); }
        texts.push(cleanText(r && r.data && r.data.text));
        confSum += Number(r && r.data && r.data.confidence) || 0;
      }
    } finally {
      try { doc.destroy(); } catch (_) {}
    }
    return { text: texts.filter(Boolean).join('\n\n'), pages, confidence: Math.round(confSum / Math.max(1, pages)) };
  }

  function terminate() {
    sink = null;
    resetWorker();
  }

  return { recognize, recognizeFile, terminate, isPdf, cleanText };
})();
