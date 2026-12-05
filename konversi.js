/* Core konversi file. Client-side. Nol dependency npm; pdf.js dari CDN hanya saat file PDF masuk. */
const Konversi = (() => {
  const IMG = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
  const enc = new TextEncoder(), dec = new TextDecoder();
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/';

  // ---------- util byte ----------
  const concat = (parts) => {
    const n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  };
  const u16 = v => [v & 255, (v >> 8) & 255];
  const u32 = v => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];

  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return bytes => {
      let c = 0xFFFFFFFF;
      for (let i = 0; i < bytes.length; i++) c = t[(c ^ bytes[i]) & 255] ^ (c >>> 8);
      return (c ^ 0xFFFFFFFF) >>> 0;
    };
  })();

  // ---------- zip (store, tanpa kompresi) ----------
  function zipStore(entries) {
    const locals = [], central = [];
    let off = 0;
    for (const e of entries) {
      const name = enc.encode(e.name), data = e.data, crc = CRC(data);
      const lh = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
        ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)]);
      locals.push(lh, name, data);
      central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
        ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0),
        ...u16(0), ...u32(0), ...u32(off)]), name);
      off += lh.length + name.length + data.length;
    }
    const cd = concat(central);
    return concat([...locals, cd, new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0),
      ...u16(entries.length), ...u16(entries.length), ...u32(cd.length), ...u32(off), ...u16(0)])]);
  }

  const inflateRaw = async (raw) => new Uint8Array(await
    new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());

  async function unzipAll(bytes, filter) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('bukan arsip zip valid');
    let p = dv.getUint32(eocd + 16, true);
    const count = dv.getUint16(eocd + 10, true), out = new Map();
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      const lo = dv.getUint32(p + 42, true);
      const name = dec.decode(bytes.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + el + cl;
      if (filter && !filter(name)) continue;
      const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
      const raw = bytes.subarray(start, start + csize);
      out.set(name, method === 0 ? raw : await inflateRaw(raw));
    }
    return out;
  }

  // ---------- gambar ----------
  const loadImg = url => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('gambar tidak bisa dibaca browser'));
    img.src = url;
  });

  async function image(file, target = 'png', quality = 0.92) {
    const mime = IMG[target.toLowerCase()] || IMG.png;
    let src, url;
    try { src = await createImageBitmap(file); }
    catch { url = URL.createObjectURL(file); src = await loadImg(url); }
    const c = document.createElement('canvas');
    c.width = src.width || src.naturalWidth;
    c.height = src.height || src.naturalHeight;
    const x = c.getContext('2d');
    if (mime === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(src, 0, 0);
    if (url) URL.revokeObjectURL(url);
    if (src.close) src.close();
    return await new Promise((res, rej) =>
      c.toBlob(b => b ? res(b) : rej(new Error('encode gambar gagal')), mime, quality));
  }

  // Gambar -> PDF satu halaman. JPEG ditanam apa adanya (DCTDecode), tanpa encode ulang.
  async function imageToPdf(file, quality = 0.92) {
    const jpgBlob = await image(file, 'jpeg', quality);
    const jpg = new Uint8Array(await jpgBlob.arrayBuffer());
    const bmp = await createImageBitmap(jpgBlob);
    const w = bmp.width, h = bmp.height;
    if (bmp.close) bmp.close();

    const chunks = [enc.encode('%PDF-1.4\n')];
    let pos = chunks[0].length;
    const xref = [];
    const add = (num, head, stream) => {
      const a = enc.encode(`${num} 0 obj\n${head}${stream ? ` /Length ${stream.length}>>\nstream\n` : '>>\n'}`);
      xref[num] = pos;
      chunks.push(a); pos += a.length;
      if (stream) {
        chunks.push(stream); pos += stream.length;
        const e = enc.encode('\nendstream\nendobj\n'); chunks.push(e); pos += e.length;
      } else { const e = enc.encode('endobj\n'); chunks.push(e); pos += e.length; }
    };
    add(1, '<</Type/Catalog/Pages 2 0 R');
    add(2, '<</Type/Pages/Kids[3 0 R]/Count 1');
    add(3, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</Im0 4 0 R>>>>/Contents 5 0 R`);
    add(4, `<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode`, jpg);
    add(5, '<<', enc.encode(`q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`));

    const xrefPos = pos;
    let table = 'xref\n0 6\n0000000000 65535 f \n';
    for (let i = 1; i <= 5; i++) table += String(xref[i]).padStart(10, '0') + ' 00000 n \n';
    chunks.push(enc.encode(`${table}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xrefPos}\n%%EOF\n`));
    return new Blob([concat(chunks)], { type: 'application/pdf' });
  }

  // ---------- audio ----------
  // Audio apa pun yang bisa didekode browser -> WAV 16-bit PCM.
  // ponytail: output ikut sample rate AudioContext (biasanya 48k), file rate rendah jadi lebih besar.
  async function audioToWav(file) {
    const buf = await file.arrayBuffer();
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    let ab;
    try { ab = await ctx.decodeAudioData(buf); }
    catch { throw new Error('audio tidak bisa didekode browser'); }
    finally { ctx.close && ctx.close(); }
    return wav(ab);
  }

  function wav(ab) {
    const ch = ab.numberOfChannels, n = ab.length, sr = ab.sampleRate;
    const dv = new DataView(new ArrayBuffer(44 + n * ch * 2));
    const str = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * ch * 2, true);
    dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
    str(36, 'data'); dv.setUint32(40, n * ch * 2, true);
    const chans = Array.from({ length: ch }, (_, i) => ab.getChannelData(i));
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      dv.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
    }
    return new Blob([dv.buffer], { type: 'audio/wav' });
  }

  // ---------- PDF (pdf.js dari CDN, dimuat sekali saat perlu) ----------
  let pdfReady;
  const loadPdfjs = () => pdfReady || (pdfReady = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = PDFJS + 'pdf.min.js';
    s.onload = () => {
      const L = window.pdfjsLib;
      L.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
      res(L);
    };
    s.onerror = () => { pdfReady = null; rej(new Error('pdf.js gagal dimuat (butuh internet)')); };
    document.head.append(s);
  }));

  const openPdf = async (file) => {
    const L = await loadPdfjs();
    return L.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  };

  // Ekstraksi teks. ponytail: paragraf/tata letak asli hilang; butuh text mapping rinci kalau perlu presisi.
  async function pdfToText(file) {
    const doc = await openPdf(file), pages = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      const lines = [];
      let line = '', lastY = null;
      for (const it of tc.items) {
        if (!it.str) continue;
        const y = it.transform ? Math.round(it.transform[5] / 3) : null;
        if (y !== null && lastY !== null && y !== lastY && line.trim()) { lines.push(line.trimEnd()); line = ''; }
        if (line && !/\s$/.test(line) && !/^\s/.test(it.str)) line += ' ';
        line += it.str;
        lastY = y;
      }
      if (line.trim()) lines.push(line.trimEnd());
      pages.push(lines.join('\n'));
    }
    return pages.join('\n\n');
  }

  // Halaman 1 saja. ponytail: multi-halaman butuh output zip, tambah kalau perlu.
  async function pdfToImage(file, target = 'png', scale = 2) {
    const doc = await openPdf(file), page = await doc.getPage(1);
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const x = c.getContext('2d');
    if (target === 'jpg' || target === 'jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
    await page.render({ canvasContext: x, viewport: vp }).promise;
    return await new Promise((res, rej) =>
      c.toBlob(b => b ? res(b) : rej(new Error('render PDF ke gambar gagal')), IMG[target] || IMG.png, 0.92));
  }

  // ---------- DOCX ----------
  const XML_ESC = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const XML_UNESC = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&');

  function docxFromText(text) {
    const paras = text.split(/\r?\n/)
      .map(l => `<w:p><w:r><w:t xml:space="preserve">${XML_ESC(l)}</w:t></w:r></w:p>`).join('');
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras}<w:sectPr/></w:body></w:document>`;
    const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
    const zip = zipStore([
      { name: '[Content_Types].xml', data: enc.encode(ct) },
      { name: '_rels/.rels', data: enc.encode(rels) },
      { name: 'word/document.xml', data: enc.encode(doc) },
    ]);
    return new Blob([zip], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  async function docxParts(file) {
    const zip = await unzipAll(new Uint8Array(await file.arrayBuffer()), n => n === 'word/document.xml');
    const xml = zip.get('word/document.xml');
    if (!xml) throw new Error('docx tidak punya word/document.xml');
    return dec.decode(xml);
  }

  const docxToText = xml => XML_UNESC(
    xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n')
      .replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
  ).replace(/\n{3,}/g, '\n\n').trim() + '\n';

  const docxToHtml = xml => {
    const body = xml.replace(/^[\s\S]*?<w:body>/, '').replace(/<\/w:body>[\s\S]*$/, '');
    const paras = body.split(/<\/w:p>/).map(p => {
      const runs = [...p.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map(m => XML_UNESC(m[1])).join('');
      return runs.trim() ? `<p>${runs.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</p>` : '';
    }).filter(Boolean);
    return `<!doctype html><meta charset="utf-8"><body>\n${paras.join('\n')}\n</body>`;
  };

  // ---------- JSON / CSV ----------
  // CSV datar saja. ponytail: pakai parser library kalau butuh newline dalam sel / delimiter lain.
  function parseCsv(text) {
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = ''; rows.push(row); row = [];
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.length && !(r.length === 1 && r[0] === ''));
  }

  const cellOut = v => {
    const s = v === null || v === undefined ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };

  function jsonToCsv(text) {
    let data = JSON.parse(text);
    if (!Array.isArray(data)) data = [data];
    if (!data.length) return '';
    const keys = [...new Set(data.flatMap(o => Object.keys(o || {})))];
    const lines = [keys.map(cellOut).join(',')];
    for (const o of data) lines.push(keys.map(k => cellOut(o ? o[k] : '')).join(','));
    return lines.join('\n');
  }

  function csvToJson(text) {
    const rows = parseCsv(text);
    if (!rows.length) return '[]';
    const head = rows[0];
    return JSON.stringify(rows.slice(1).map(r => Object.fromEntries(head.map((k, i) => [k, r[i] ?? '']))), null, 2);
  }

  const prettyJson = text => JSON.stringify(JSON.parse(text), null, 2);
  const minJson = text => JSON.stringify(JSON.parse(text));

  const fileToBase64 = async (file) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };

  const base64ToBlob = (text, mime = 'application/octet-stream') => {
    const bin = atob(text.trim().replace(/^data:[^,]*,/, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  };

  // ---------- jenis + dispatcher ----------
  const KINDS = {
    image: { label: 'gambar', targets: ['webp', 'png', 'jpg', 'pdf'] },
    audio: { label: 'audio', targets: ['wav'] },
    pdf: { label: 'pdf', targets: ['docx', 'txt', 'png'] },
    docx: { label: 'docx', targets: ['txt', 'html'] },
    json: { label: 'json', targets: ['csv', 'min', 'pretty'] },
    csv: { label: 'csv', targets: ['json'] },
    text: { label: 'lain', targets: ['base64', 'txt'] },
  };

  function kindOf(file) {
    const t = (file.type || '').toLowerCase(), n = (file.name || '').toLowerCase();
    if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
    if (t.startsWith('image/')) return 'image';
    if (n.endsWith('.docx') || t.includes('wordprocessingml')) return 'docx';
    if (t.startsWith('audio/') || (t.startsWith('video/') && !n.endsWith('.gif'))) return 'audio';
    if (n.endsWith('.json') || t.includes('json')) return 'json';
    if (n.endsWith('.csv')) return 'csv';
    return 'text';
  }

  const blob = (s, type) => new Blob([s], { type });

  async function convert(file, target, quality = 0.92) {
    const k = kindOf(file), t = (target || KINDS[k].targets[0]).toLowerCase();
    const base = file.name.replace(/\.[^.]+$/, '');

    if (k === 'image') {
      if (t === 'pdf') return { name: `${base}.pdf`, blob: await imageToPdf(file, quality) };
      return { name: `${base}.${t === 'jpeg' ? 'jpg' : t}`, blob: await image(file, t, quality) };
    }
    if (k === 'audio') return { name: `${base}.wav`, blob: await audioToWav(file) };
    if (k === 'pdf') {
      if (t === 'png') return { name: `${base}.png`, blob: await pdfToImage(file, 'png') };
      const txt = await pdfToText(file);
      if (t === 'docx') return { name: `${base}.docx`, blob: docxFromText(txt) };
      return { name: `${base}.txt`, blob: blob(txt, 'text/plain') };
    }
    if (k === 'docx') {
      const xml = await docxParts(file);
      if (t === 'html') return { name: `${base}.html`, blob: blob(docxToHtml(xml), 'text/html') };
      return { name: `${base}.txt`, blob: blob(docxToText(xml), 'text/plain') };
    }

    const src = await file.text();
    if (k === 'csv') {                                   // csv -> json
      const out = csvToJson(src);
      return { name: `${base}.json`, blob: blob(t === 'min' ? minJson(out) : out, 'application/json') };
    }
    if (t === 'csv') return { name: `${base}.csv`, blob: blob(jsonToCsv(src), 'text/csv') };
    if (t === 'json' || t === 'min') return { name: `${base}.json`, blob: blob(minJson(src), 'application/json') };
    if (t === 'pretty') return { name: `${base}.json`, blob: blob(prettyJson(src), 'application/json') };
    if (t === 'base64') return { name: `${base}.txt`, blob: blob(await fileToBase64(file), 'text/plain') };
    return { name: `${base}.txt`, blob: file };
  }

  return {
    convert, image, imageToPdf, audioToWav, wav, pdfToText, pdfToImage, docxFromText, docxToText, docxToHtml,
    jsonToCsv, csvToJson, parseCsv, fileToBase64, base64ToBlob, kindOf, KINDS, zipStore, unzipAll, docxParts,
  };
})();
