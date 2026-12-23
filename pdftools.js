/* Vythios PDF toolkit core — page order/split, merge, images→PDF, raster redaction.
   Depends on editor.js (EDITOR) + assets/zip.js; pdf-lib & pdf.js stay same-origin. */
window.PdfTools = (() => {
  const E = () => EDITOR;
  const lib = async () => (await E().lib());
  const bytesOf = async f => new Uint8Array(await f.arrayBuffer());

  // "1-3, 5, 2" -> [0,1,2,4,1] (0-based). Empty -> semua halaman, urut asli.
  function parseOrder(text, n) {
    const s = String(text == null ? '' : text).trim();
    if (!s) return Array.from({ length: n }, (_, i) => i);
    const out = [];
    for (const part of s.split(',')) {
      const t = part.trim();
      if (!t) continue;
      let m;
      if ((m = /^(\d+)\s*-\s*(\d+)$/.exec(t))) {
        let a = +m[1], b = +m[2];
        if (a > b) [a, b] = [b, a];
        if (a < 1 || b > n) throw new Error(`page ${a < 1 ? a : b} is out of range 1–${n}`);
        for (let i = a; i <= b; i++) out.push(i - 1);
      } else if ((m = /^(\d+)$/.exec(t))) {
        const p = +m[1];
        if (p < 1 || p > n) throw new Error(`page ${p} is out of range 1–${n}`);
        out.push(p - 1);
      } else throw new Error(`invalid page range: "${t}"`);
    }
    if (!out.length) throw new Error('no pages selected');
    return out;
  }

  async function pageCount(bytes) {
    const doc = await E().open(bytes);
    return doc.getPageCount();
  }

  // Urut ulang / ambil sebagian / putar / nomor halaman / watermark -> satu PDF.
  async function organize(bytes, opts = {}) {
    const n = await pageCount(bytes);
    const order = parseOrder(opts.order, n);
    const deg = (((+opts.rotate || 0) % 360) + 360) % 360;
    const rotate = {};
    if (deg) order.forEach((_, i) => { rotate[i] = deg; });
    const blob = await E().exportPdf(bytes, {
      order, rotate, numbers: !!opts.numbers, watermark: String(opts.watermark || '').trim(),
    });
    return { blob, pages: order.length };
  }

  // Tiap potongan dipisah koma jadi satu PDF; hasilnya ZIP.
  async function split(bytes, rangesText) {
    const n = await pageCount(bytes);
    const s = String(rangesText || '').trim();
    if (!s) throw new Error('enter ranges like 1-3, 4-6 before splitting');
    const entries = [], names = [], used = new Map();
    for (const part of s.split(',')) {
      const t = part.trim();
      if (!t) continue;
      const order = parseOrder(t, n);
      const a = order[0] + 1, b = order[order.length - 1] + 1;
      let name = order.length === 1 ? `page-${a}.pdf` : `pages-${a}-${b}.pdf`;
      if (used.has(name)) { const k = used.get(name) + 1; used.set(name, k); name = name.replace('.pdf', `-${k}.pdf`); }
      else used.set(name, 1);
      const blob = await E().exportPdf(bytes, { order });
      entries.push({ name, data: new Uint8Array(await blob.arrayBuffer()) });
      names.push(name);
    }
    if (!entries.length) throw new Error('enter ranges like 1-3, 4-6 before splitting');
    return { blob: new Blob([window.zipStore(entries)], { type: 'application/zip' }), names };
  }

  async function merge(files) {
    if (!files.length) throw new Error('add at least one PDF');
    return E().merge(files);
  }

  // PNG/JPEG ditanam apa adanya; format lain lewat canvas (alpha -> PNG, tanpa alpha -> JPEG).
  async function embeddable(file) {
    const t = file.type || '';
    if (t === 'image/png' || t === 'image/jpeg') return file;
    const bmp = await createImageBitmap(file);
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    if (bmp.close) bmp.close();
    let alpha = false;
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 255) { alpha = true; break; }
    const type = alpha ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('image encoding failed')), type, 0.92));
    const root = (file.name || 'image').replace(/\.[^.]+$/, '');
    return new File([blob], root + (alpha ? '.png' : '.jpg'), { type });
  }

  async function imagesToPdf(files, { size = 'fit' } = {}) {
    if (!files.length) throw new Error('add at least one image');
    const { PDFDocument } = await lib();
    const out = await PDFDocument.create();
    const A4 = [595.28, 841.89];
    for (const f of files) {
      const emb = await embeddable(f);
      const bmp = await createImageBitmap(emb);
      const w = bmp.width, h = bmp.height;
      if (bmp.close) bmp.close();
      const img = await E().embedImage(out, emb);
      if (size === 'a4') {
        const p = out.addPage(A4);
        const m = 24, s = Math.min((A4[0] - m * 2) / w, (A4[1] - m * 2) / h);
        const dw = w * s, dh = h * s;
        p.drawImage(img, { x: (A4[0] - dw) / 2, y: (A4[1] - dh) / 2, width: dw, height: dh });
      } else {
        const sc = 0.75; // 96 dpi CSS px -> 72 pt
        const p = out.addPage([w * sc, h * sc]);
        p.drawImage(img, { x: 0, y: 0, width: w * sc, height: h * sc });
      }
    }
    return new Blob([await out.save()], { type: 'application/pdf' });
  }

  // Redaksi sungguhan: tiap halaman diraster, kotak hitam digambar di piksel, teks asli hilang.
  // rectsByPage: { pageIndex: [{x,y,w,h}] } ternormalisasi 0..1, origin kiri-atas.
  async function redact(bytes, rectsByPage = {}, { scale = 2, quality = 0.9 } = {}) {
    const { PDFDocument } = await lib();
    const n = await pageCount(bytes);
    const out = await PDFDocument.create();
    for (let i = 0; i < n; i++) {
      const { canvas, viewport } = await E().renderPage(bytes, i, scale);
      const ctx = canvas.getContext('2d');
      // latar putih di belakang render (JPEG tidak punya alpha)
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#000';
      for (const r of (rectsByPage[i] || [])) {
        const x = Math.max(0, Math.min(1, +r.x || 0)), y = Math.max(0, Math.min(1, +r.y || 0));
        const w = Math.max(0, Math.min(1 - x, +r.w || 0)), h = Math.max(0, Math.min(1 - y, +r.h || 0));
        if (w <= 0 || h <= 0) continue;
        ctx.fillRect(Math.round(x * canvas.width), Math.round(y * canvas.height),
          Math.ceil(w * canvas.width), Math.ceil(h * canvas.height));
      }
      const blob = await new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('image encoding failed')), 'image/jpeg', quality));
      const jpg = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      const pw = viewport.width / scale, ph = viewport.height / scale;
      const page = out.addPage([pw, ph]);
      page.drawImage(jpg, { x: 0, y: 0, width: pw, height: ph });
      canvas.width = 0; canvas.height = 0;
    }
    return new Blob([await out.save()], { type: 'application/pdf' });
  }

  return { parseOrder, pageCount, organize, split, merge, imagesToPdf, redact, bytesOf };
})();
