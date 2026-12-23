/* Vythios PDF editor core — pdf-lib lokal, semua jalan di browser.
   Model: dokumen sumber tetap utuh; "pages" adalah urutan tampilan + anotasi.
   Ekspor = rebuild dari sumber (copyPages) -> rotate -> gambar anotasi -> save. */
const EDITOR = (() => {
  // Library di-host sendiri (assets/vendor): tidak ada kode pihak ketiga yang
  // dieksekusi di origin ini, jadi tidak ada yang bisa disisipi lewat CDN.
  const CDN = {
    lib: 'assets/vendor/pdf-lib.min.js',
    pdf: 'assets/vendor/',
  };

  // ---------- pemuat skrip: assets/cdn.js (dipakai juga oleh konversi.js) ----------

  const lib = () => loadScript(CDN.lib, () => !!window.PDFLib).then(() => window.PDFLib);

  // pdf.js: worker di-fetch jadi blob same-origin, kalau tidak getDocument menggantung
  let pdfjsReady;
  const pdfjs = () => pdfjsReady || (pdfjsReady = loadScript(CDN.pdf + 'pdf.min.js', () => !!window.pdfjsLib)
    .then(async () => {
      const code = await (await fetch(CDN.pdf + 'pdf.worker.min.js')).text();
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      return window.pdfjsLib;
    })
    .catch(e => { pdfjsReady = null; throw e; }));

  // ---------- buka & render ----------
  async function open(bytes) {
    const { PDFDocument } = await lib();
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    return doc;
  }

  const pageMeta = doc => doc.getPages().map((p, i) => {
    const { width, height } = p.getSize();
    return { i, width, height, rot: p.getRotation().angle };
  });

  async function renderPage(bytes, index, scale = 1) {
    const pj = await pdfjs();
    const pdf = await pj.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
    const page = await pdf.getPage(index + 1);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    return { canvas, viewport };
  }

  // ---------- isi form ----------
  // Deteksi jenis lewat kemampuan, bukan constructor.name: build CDN pdf-lib diminifikasi ('PDFTextField' jadi 'r').
  const kind = f => typeof f.isChecked === 'function' ? 'checkbox'
    : typeof f.getOptions === 'function' ? 'choice' : 'text';
  const selected = f => { const s = f.getSelected(); return (Array.isArray(s) ? s[0] : s) || ''; };

  async function formFields(bytes) {
    const doc = await open(bytes);
    return doc.getForm().getFields().map(f => {
      const type = kind(f);
      let value = '', options = [];
      try {
        if (type === 'text') value = f.getText() || '';
        else if (type === 'checkbox') value = f.isChecked() ? 'on' : '';
        else { options = f.getOptions() || []; value = selected(f); }
      } catch { /* field rusak: biarkan kosong */ }
      return { name: f.getName(), type, value, options };
    });
  }

  // values: { fieldName: string } ; checkbox: 'on' | ''
  async function fillForm(doc, values) {
    for (const f of doc.getForm().getFields()) {
      const name = f.getName();
      if (!(name in values)) continue;
      const v = values[name];
      try {
        const t = kind(f);
        if (t === 'text') f.setText(String(v || ''));
        else if (t === 'checkbox') { v ? f.check() : f.uncheck(); }
        else if (v) f.select(v);
      } catch { /* tipe tidak didukung: lewati, jangan gagalkan seluruh ekspor */ }
    }
  }

  // ---------- anotasi ----------
  // marks: { page, type:'text'|'rect'|'path'|'image', ... } dalam koordinat PDF (origin kiri-bawah)
  async function drawMarks(doc, marks, assets) {
    const { rgb, StandardFonts } = await lib();
    const pages = doc.getPages();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (const m of marks) {
      const page = pages[m.page];
      if (!page) continue;
      if (m.type === 'rect') {
        page.drawRectangle({
          x: m.x, y: m.y, width: m.w, height: m.h,
          color: rgb(1, 0.83, 0.2), opacity: 0.32, borderWidth: 0,
        });
      } else if (m.type === 'text') {
        const size = m.size || 12;
        const lines = String(m.text || '').split('\n');
        lines.forEach((line, i) => {
          page.drawText(line, { x: m.x, y: m.y - i * (size * 1.25), size, font, color: rgb(0.05, 0.05, 0.06) });
        });
      } else if (m.type === 'replace') {
        // typewriter: tutup teks lama dengan kotak putih, tulis pengganti di baseline yang sama
        const size = m.size || 12;
        page.drawRectangle({
          x: m.x - 0.6, y: m.y - size * 0.3, width: m.w + 1.2, height: size * 1.2,
          color: rgb(1, 1, 1), borderWidth: 0,
        });
        page.drawText(m.text, { x: m.x, y: m.y, size, font, color: rgb(0.05, 0.05, 0.06) });
      } else if (m.type === 'path') {
        const pts = m.points || [];
        for (let i = 1; i < pts.length; i++) {
          page.drawLine({
            start: { x: pts[i - 1][0], y: pts[i - 1][1] },
            end: { x: pts[i][0], y: pts[i][1] },
            thickness: m.width || 1.5,
            color: rgb(0.85, 0.1, 0.15),
            lineCap: 1,
          });
        }
      } else if (m.type === 'image' && assets[m.asset]) {
        const img = assets[m.asset];
        page.drawImage(img, { x: m.x, y: m.y, width: m.w, height: m.h });
      }
    }
  }

  async function embedImage(doc, blobOrBytes) {
    const { PNG, JPEG } = { PNG: 'image/png', JPEG: 'image/jpeg' };
    const type = blobOrBytes.type || '';
    const bytes = new Uint8Array(await new Response(blobOrBytes).arrayBuffer());
    if (type === PNG || (bytes[0] === 0x89 && bytes[1] === 0x50)) return doc.embedPng(bytes);
    return doc.embedJpg(bytes);
  }

  // ---------- ekspor ----------
  // opts: { order: [srcIndex | -1 = blank], blanks: {outIndex: [w,h]}, rotate: {outIndex: deg},
  //         marks: [{page: outIndex, ...}], images: {id: blob}, form: {name: value},
  //         numbers: bool, watermark: string }
  async function exportPdf(sourceBytes, opts = {}) {
    const { PDFDocument, degrees, StandardFonts, rgb } = await lib();
    const src = await open(sourceBytes);
    const n = src.getPageCount();
    const order = opts.order && opts.order.length ? opts.order : [...Array(n).keys()];
    const rotate = opts.rotate || {};
    const blanks = opts.blanks || {};
    const rebuild = order.length !== n || order.some((s, i) => s !== i) || Object.values(rotate).some(Boolean);

    const values = opts.form || {};
    if (Object.keys(values).length) await fillForm(src, values);
    // copyPages tidak membawa AcroForm: kalau halaman dirakit ulang, field harus dibakar dulu
    if (rebuild) { try { src.getForm().flatten(); } catch { /* dokumen tanpa form */ } }

    let out = src;
    if (rebuild) {
      out = await PDFDocument.create();
      for (let i = 0; i < order.length; i++) {
        let p;
        if (order[i] < 0) p = out.addPage(blanks[i] || [595.28, 841.89]);
        else { [p] = await out.copyPages(src, [order[i]]); out.addPage(p); }
        const deg = rotate[i] || 0;
        if (deg) p.setRotation(degrees((p.getRotation().angle + deg) % 360));
      }
    }

    const assets = {};
    for (const [id, img] of Object.entries(opts.images || {})) assets[id] = await embedImage(out, img);
    await drawMarks(out, opts.marks || [], assets);

    const pages = out.getPages();
    if (opts.watermark) {
      const font = await out.embedFont(StandardFonts.HelveticaBold);
      const text = String(opts.watermark);
      // miring 45° seperti terlihat di layar: sudut ditambah rotasi halaman, origin digeser
      // setengah proyeksi teks supaya tetap di tengah
      for (const page of pages) {
        const { width: w, height: h } = page.getSize();
        const rot = ((page.getRotation().angle % 360) + 360) % 360;
        const size = Math.max(16, Math.min(96, (w * 0.8) / font.widthOfTextAtSize(text, 1)));
        const tw = font.widthOfTextAtSize(text, size);
        const a = 45 + rot, rad = a * Math.PI / 180;
        page.drawText(text, {
          x: w / 2 - (tw * Math.cos(rad)) / 2, y: h / 2 - (tw * Math.sin(rad)) / 2,
          size, font, opacity: 0.16, color: rgb(0.42, 0.45, 0.5), rotate: degrees(a),
        });
      }
    }
    if (opts.numbers) {
      const font = await out.embedFont(StandardFonts.Helvetica);
      const total = pages.length, size = 10, m = 24;
      pages.forEach((page, i) => {
        const { width: w, height: h } = page.getSize();
        const rot = ((page.getRotation().angle % 360) + 360) % 360;
        const label = `${i + 1} / ${total}`;
        const tw = font.widthOfTextAtSize(label, size);
        let x, y, deg;
        if (rot === 90) { x = w - m; y = h / 2 - tw / 2; deg = 90; }
        else if (rot === 180) { x = w / 2 + tw / 2; y = h - m - size; deg = 180; }
        else if (rot === 270) { x = m; y = h / 2 + tw / 2; deg = 270; }
        else { x = w / 2 - tw / 2; y = m; deg = 0; }
        page.drawText(label, { x, y, size, font, color: rgb(0.33, 0.33, 0.36), rotate: degrees(deg) });
      });
    }

    return new Blob([await out.save()], { type: 'application/pdf' });
  }

  async function splitRange(bytes, from, to) {
    const doc = await open(bytes);
    const n = doc.getPageCount();
    const a = Math.max(1, Math.min(from | 0, n)) - 1;
    const b = Math.max(a + 1, Math.min(to | 0 || n, n));
    return exportPdf(bytes, { order: Array.from({ length: b - a }, (_, i) => a + i) });
  }

  // beberapa range sekaligus -> satu ZIP. ranges: [[from,to], ...] 1-based, inklusif.
  async function splitRanges(bytes, ranges) {
    const { PDFDocument } = await lib();
    const src = await open(bytes);
    const n = src.getPageCount();
    const entries = [];
    for (const [from, to] of ranges) {
      const a = Math.max(1, Math.min(from | 0, n)), b = Math.max(a, Math.min(to | 0 || a, n));
      const doc = await PDFDocument.create();
      const pages = await doc.copyPages(src, Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i));
      pages.forEach(p => doc.addPage(p));
      entries.push({ name: a === b ? `page-${a}.pdf` : `pages-${a}-${b}.pdf`, data: new Uint8Array(await doc.save()) });
    }
    return { blob: new Blob([window.zipStore(entries)], { type: 'application/zip' }), names: entries.map(e => e.name) };
  }

  // kompres: tiap halaman dirender jadi JPEG. Hasilnya raster — teks tidak lagi bisa di-select.
  async function compressPdf(bytes, { dpi = 120, quality = 0.72 } = {}) {
    const { PDFDocument } = await lib();
    const pj = await pdfjs();
    const pdf = await pj.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
    const out = await PDFDocument.create();
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: dpi / 72 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', quality));
      const img = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      const p = out.addPage([viewport.width, viewport.height]);
      p.drawImage(img, { x: 0, y: 0, width: viewport.width, height: viewport.height });
    }
    return new Uint8Array(await out.save());
  }

  async function merge(blobs) {
    const { PDFDocument } = await lib();
    const out = await PDFDocument.create();
    for (const blob of blobs) {
      const src = await open(new Uint8Array(await blob.arrayBuffer()));
      const pages = await out.copyPages(src, src.getPages().map((_, i) => i));
      pages.forEach(p => out.addPage(p));
    }
    return new Blob([await out.save()], { type: 'application/pdf' });
  }

  // ---------- teks ----------
  // potongan teks yang bisa diklik: koordinat PDF (origin kiri-bawah), ukuran dari matriks font
  async function textItems(bytes, index) {
    const pj = await pdfjs();
    const pdf = await pj.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
    const tc = await (await pdf.getPage(index + 1)).getTextContent();
    return tc.items.filter(it => it.str.trim()).map(it => {
      const t = it.transform;
      const size = Math.hypot(t[2], t[3]) || Math.abs(t[3]) || 12;
      return { str: it.str, x: t[4], y: t[5], w: it.width, size };
    });
  }

  async function extractText(bytes) {
    const pj = await pdfjs();
    const pdf = await pj.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const tc = await (await pdf.getPage(i)).getTextContent();
      pages.push(tc.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+/g, ' ').trim());
    }
    return { pages: pdf.numPages, text: pages.map((t, i) => `--- page ${i + 1} ---\n${t}`).join('\n\n') };
  }

  return { loadScript, lib, pdfjs, open, pageMeta, renderPage, formFields, fillForm, exportPdf, splitRange, splitRanges, compressPdf, merge, embedImage, extractText, textItems };
})();
