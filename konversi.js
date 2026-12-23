/* Core konversi file. Client-side. Nol dependency npm; pdf.js & lamejs di-host
   sendiri (assets/vendor), hanya dimuat saat fiturnya dipakai. */
const Konversi = (() => {
  const IMG = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
  const enc = new TextEncoder(), dec = new TextDecoder();
  const CDN = {
    pdf: 'assets/vendor/',
    mp3: 'assets/vendor/lame.min.js',
    // Wrapper UMD di-host sendiri: worker-nya dibuat dari path relatif script,
    // kalau script dari CDN maka worker cross-origin dan Chrome menolaknya.
    ffmpeg: 'assets/vendor/ffmpeg.js',
    // Core 30 MB masih dari CDN (tidak masuk cache service worker), tapi byte-nya
    // dipin: salah satu hash tidak cocok -> dibatalkan, tidak dieksekusi.
    core: 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd/',
    coreSha: {
      js: 'a34873964b0f62aec516bac75e3aa9086ec3535d4d07f0269aa94ea748b6cb71',
      wasm: '2390efa7fb66e7e42dbae15427571a5ffc96b829480904c30f471f0a78967f61',
    },
  };

  // ---------- util ----------
  // loadScript: assets/cdn.js (satu loader untuk kedua halaman)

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

  // ---------- zip (store tanpa kompresi; buat & ekstrak sama-sama di assets/zip.js) ----------
  const zipStore = entries => window.zipStore(entries);
  const unzipAll = (bytes, filter) => window.unzipAll(bytes, filter);

  // ---------- gambar ----------
  const loadImg = url => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('the browser cannot read this image'));
    img.src = url;
  });

  async function decodeImage(file) {
    try { return { src: await createImageBitmap(file) }; }
    catch { const url = URL.createObjectURL(file); return { src: await loadImg(url), url }; }
  }

  const toBlob = (c, mime, quality) => new Promise((res, rej) =>
    c.toBlob(b => b ? res(b) : rej(new Error('image encoding failed')), mime, quality));

  // compress: format tetap, kualitas dari slider, maks sisi opsional (0 = jaga ukuran asli).
  // maxBytes > 0 (target ukuran): turunkan kualitas dulu (kecuali PNG, lossless), lalu sisi
  // terpanjang ×0,8 sampai muat. Berhenti di hasil terkecil kalau tidak mungkin muat.
  async function compressImage(file, quality = 0.8, maxSide = 0, maxBytes = 0) {
    const { src, url } = await decodeImage(file);
    try {
      const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
      const ext = (file.name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || '';
      const type = file.type || '';
      const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp'
        : (ext === 'jpg' || ext === 'jpeg') ? 'image/jpeg'
        : type === 'image/png' ? 'image/png' : type === 'image/webp' ? 'image/webp' : 'image/jpeg';
      const c = document.createElement('canvas');
      const x = c.getContext('2d');
      const enc = async (side, q) => {
        const k = Math.min(1, side / Math.max(w0, h0));
        const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
        c.width = w; c.height = h;
        x.imageSmoothingQuality = 'high';
        if (mime === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); }
        x.drawImage(src, 0, 0, w, h);
        return await toBlob(c, mime, q);
      };
      let side = maxSide > 0 ? Math.min(maxSide, Math.max(w0, h0)) : Math.max(w0, h0);
      if (!maxBytes) return await enc(side, quality);
      let smallest = null;
      const fit = async (s, q) => {
        const b = await enc(s, q);
        if (!smallest || b.size < smallest.size) smallest = b;
        return b.size <= maxBytes ? b : null;
      };
      while (side >= 32) {
        let ok = null;
        if (mime === 'image/png') ok = await fit(side, 1);
        else {
          ok = await fit(side, quality);
          if (!ok) {
            let lo = 0.25, hi = quality;
            for (let i = 0; i < 6; i++) {
              const mid = (lo + hi) / 2, b = await fit(side, mid);
              if (b) { ok = b; lo = mid; } else hi = mid;
            }
          }
        }
        if (ok) return ok;
        side = Math.floor(side * 0.8);
      }
      return smallest;
    } finally {
      if (url) URL.revokeObjectURL(url);
      if (src.close) src.close();
    }
  }

  async function image(file, target = 'png', quality = 0.92) {
    const mime = IMG[target.toLowerCase()] || IMG.png;
    const { src, url } = await decodeImage(file);
    const c = document.createElement('canvas');
    c.width = src.width || src.naturalWidth;
    c.height = src.height || src.naturalHeight;
    const x = c.getContext('2d');
    if (mime === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(src, 0, 0);
    if (url) URL.revokeObjectURL(url);
    if (src.close) src.close();
    return await toBlob(c, mime, quality);
  }

  // ICO: payload PNG (didukung Vista+). Maks 256 px, diskalakan kalau lebih.
  async function imageToIco(file) {
    const { src, url } = await decodeImage(file);
    const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
    const k = Math.min(1, 256 / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(src, 0, 0, w, h);
    if (url) URL.revokeObjectURL(url);
    if (src.close) src.close();
    const png = new Uint8Array(await (await toBlob(c, 'image/png')).arrayBuffer());
    const head = new Uint8Array([0, 0, 1, 0, 1, 0,
      w % 256, h % 256, 0, 0, ...u16(1), ...u16(32), ...u32(png.length), ...u32(22)]);
    return new Blob([head, png], { type: 'image/x-icon' });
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
  // ponytail: output ikut sample rate AudioContext (biasanya 48k), file rate rendah jadi lebih besar.
  async function decodeAudio(file) {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    try { return await ctx.decodeAudioData(await file.arrayBuffer()); }
    catch { throw new Error('the browser cannot decode this audio'); }
    finally { ctx.close && ctx.close(); }
  }

  // Potong [start, end) detik; 0/0 = utuh. Hasilnya AudioBuffer baru.
  function trimBuffer(ab, start = 0, end = 0) {
    if (!(start > 0) && !(end > 0)) return ab;
    const sr = ab.sampleRate;
    const s = Math.max(0, Math.round((start || 0) * sr));
    const e = end > 0 ? Math.min(ab.length, Math.round(end * sr)) : ab.length;
    if (e <= s) throw new Error('trim range is empty: end must be after start');
    const out = new AudioBuffer({ length: e - s, numberOfChannels: ab.numberOfChannels, sampleRate: sr });
    for (let c = 0; c < ab.numberOfChannels; c++) out.copyToChannel(ab.getChannelData(c).subarray(s, e), c);
    return out;
  }

  async function audioToWav(file, start = 0, end = 0) { return wav(trimBuffer(await decodeAudio(file), start, end)); }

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

  // MP3 lewat lamejs (same-origin, ~100 KB). CBR kbps (default 128), tanpa tag ID3.
  async function audioToMp3(file, kbps = 128, start = 0, end = 0) {
    await loadScript(CDN.mp3, () => !!window.lamejs);
    const ab = trimBuffer(await decodeAudio(file), start, end);
    const ch = Math.min(2, ab.numberOfChannels);
    const pcm = i => {
      const f = ab.getChannelData(i), o = new Int16Array(f.length);
      for (let k = 0; k < f.length; k++) {
        const s = Math.max(-1, Math.min(1, f[k]));
        o[k] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      return o;
    };
    const L = pcm(0), R = ch > 1 ? pcm(1) : null;
    const enc2 = new window.lamejs.Mp3Encoder(ch, ab.sampleRate, kbps);
    const out = [];
    for (let i = 0; i < L.length; i += 1152) {
      const l = L.subarray(i, i + 1152);
      const buf = ch > 1 ? enc2.encodeBuffer(l, R.subarray(i, i + 1152)) : enc2.encodeBuffer(l);
      if (buf.length) out.push(buf);
    }
    const tail = enc2.flush();
    if (tail.length) out.push(tail);
    return new Blob(out, { type: 'audio/mpeg' });
  }

  // ---------- video (ffmpeg.wasm, ~32 MB core, dimuat sekali) ----------
  let ffReady;
  const loadFfmpeg = () => ffReady || (ffReady = loadScript(CDN.ffmpeg, () => !!(window.FFmpegWASM && window.FFmpegWASM.FFmpeg))
    .then(async () => {
      const ff = new window.FFmpegWASM.FFmpeg();
      const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
      // Pin byte core: salah satu hash beda -> error, file tidak pernah dieksekusi.
      const toUrl = async (u, type, sha) => {
        const buf = await (await fetch(u)).arrayBuffer();
        if (window.crypto && crypto.subtle) {
          const got = hex(await crypto.subtle.digest('SHA-256', buf));
          if (got !== sha) throw new Error('ffmpeg core failed its integrity check (CDN file changed)');
        }
        return URL.createObjectURL(new Blob([buf], { type }));
      };
      await ff.load({
        coreURL: await toUrl(CDN.core + 'ffmpeg-core.js', 'text/javascript', CDN.coreSha.js),
        wasmURL: await toUrl(CDN.core + 'ffmpeg-core.wasm', 'application/wasm', CDN.coreSha.wasm),
      });
      return ff;
    })
    .catch(e => { ffReady = null; throw e; }));

  const VID_MIME = { gif: 'image/gif', mp3: 'audio/mpeg' };
  // Ponytail: hanya GIF & MP3. libx264/libvpx di build wasm single-thread
  // menghabiskan memori tab sampai renderer crash (diuji, 2 core). Upgrade:
  // pakai @ffmpeg/core-mt + COOP/COEP kalau hosting mendukung.
  const GIF_FILTER = 'fps=10,scale=320:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5';
  const VID_ARGS = t => ({
    gif: ['-an', '-vf', GIF_FILTER, '-loop', '0'],
    mp3: ['-vn', '-c:a', 'libmp3lame', '-b:a', '128k'],
  }[t]);

  // Ponytail: satu pass, tanpa progress granular; file besar (ratusan MB) bisa kehabisan memori tab.
  async function videoTo(file, target, onProgress) {
    const args = VID_ARGS(target);
    if (!args) throw new Error('unsupported video target');
    const ff = await loadFfmpeg();
    const ext = (file.name.match(/\.[^.]+$/) || ['.mp4'])[0].toLowerCase();
    const src = 'in' + ext, out = 'out.' + target;
    await ff.writeFile(src, new Uint8Array(await file.arrayBuffer()));
    if (onProgress) ff.on('progress', onProgress);
    try {
      try {
        await ff.exec(['-i', src, ...args, out]);
      } catch (e) {
        // ffmpeg melempar string/objek, bukan Error — beri pesan yang bisa dibaca.
        throw new Error('ffmpeg could not process this video (unknown codec or corrupt file)');
      }
      const data = await ff.readFile(out);
      return new Blob([data.buffer === undefined ? data : data.buffer], { type: VID_MIME[target] });
    } finally {
      try { await ff.deleteFile(src); await ff.deleteFile(out); } catch {}
    }
  }

  // ---------- video trim / frame (ffmpeg.wasm, reuse engine above) ----------
  const VID_IN_MIME = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', ogv: 'video/ogg', avi: 'video/x-msvideo' };
  const VID_IN_EXTS = Object.keys(VID_IN_MIME);
  const videoInputExt = file => {
    const m = /\.([^.]+)$/.exec(String((file && file.name) || ''));
    const e = m ? m[1].toLowerCase() : '';
    if (VID_IN_EXTS.includes(e)) return e;
    return ({ 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'video/x-matroska': 'mkv', 'video/ogg': 'ogv', 'video/x-msvideo': 'avi' })[file && file.type] || '';
  };

  // Stream copy only (no re-encode): fast and lossless, seeks land on keyframes.
  async function videoTrim(file, start, end) {
    const ext = videoInputExt(file);
    if (!ext) throw new Error('trim supports MP4, WebM, MOV, MKV, M4V, OGV or AVI files');
    const s = Number(start), e = Number(end);
    if (!Number.isFinite(s) || s < 0) throw new Error('start must be 0 or more (seconds)');
    if (!Number.isFinite(e) || e <= s) throw new Error('end must be after start');
    const ff = await loadFfmpeg();
    const src = 'in.' + ext, out = 'trim.' + ext;
    await ff.writeFile(src, new Uint8Array(await file.arrayBuffer()));
    try {
      const args = ['-ss', String(s), '-i', src, '-t', String(e - s), '-c', 'copy'];
      if (ext === 'mp4' || ext === 'm4v' || ext === 'mov') args.push('-movflags', '+faststart');
      args.push(out);
      try { await ff.exec(args); } catch { throw new Error('ffmpeg could not trim this video (unsupported codec or corrupt file)'); }
      const data = await ff.readFile(out);
      return new Blob([data.buffer === undefined ? data : data.buffer], { type: VID_IN_MIME[ext] });
    } finally { try { await ff.deleteFile(src); await ff.deleteFile(out); } catch {} }
  }

  // One frame at <time> seconds as PNG or JPEG. -update 1 avoids the image2 filename-pattern warning.
  async function videoFrame(file, time, format = 'png') {
    const ext = videoInputExt(file);
    if (!ext) throw new Error('frame capture supports MP4, WebM, MOV, MKV, M4V, OGV or AVI files');
    const fmt = String(format || 'png').toLowerCase();
    if (fmt !== 'png' && fmt !== 'jpg' && fmt !== 'jpeg') throw new Error('frame format must be png or jpg');
    const t = Number(time);
    if (!Number.isFinite(t) || t < 0) throw new Error('frame time must be 0 or more (seconds)');
    const ff = await loadFfmpeg();
    const outExt = fmt === 'png' ? 'png' : 'jpg';
    const src = 'in.' + ext, out = 'frame.' + outExt;
    await ff.writeFile(src, new Uint8Array(await file.arrayBuffer()));
    try {
      const args = ['-ss', String(t), '-i', src, '-frames:v', '1', '-update', '1'];
      if (outExt === 'jpg') args.push('-q:v', '2');
      args.push(out);
      try { await ff.exec(args); } catch { throw new Error('ffmpeg could not grab a frame at that time (past end of video or unsupported codec)'); }
      const data = await ff.readFile(out);
      return new Blob([data.buffer === undefined ? data : data.buffer], { type: outExt === 'png' ? 'image/png' : 'image/jpeg' });
    } finally { try { await ff.deleteFile(src); await ff.deleteFile(out); } catch {} }
  }

  // ---------- PDF (pdf.js dari CDN) ----------
  // Worker pdf.js di-fetch jadi blob same-origin: worker langsung dari CDN kadang gagal
  // (cross-origin / CORS worker) dan getDocument() menggantung tanpa error.
  let pdfReady;
  const loadPdfjs = () => pdfReady || (pdfReady = loadScript(CDN.pdf + 'pdf.min.js', () => !!window.pdfjsLib)
    .then(async () => {
      const L = window.pdfjsLib;
      if (!L.GlobalWorkerOptions.workerSrc) {
        const code = await (await fetch(CDN.pdf + 'pdf.worker.min.js')).text();
        L.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      }
      return L;
    })
    .catch(e => { pdfReady = null; throw e; }));

  const openPdf = async (file) => {
    const L = await loadPdfjs();
    return L.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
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

  // Halaman 1 saja.
  async function pdfToImage(file, target = 'png', scale = 2) {
    const doc = await openPdf(file), page = await doc.getPage(1);
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const x = c.getContext('2d');
    if (target === 'jpg' || target === 'jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
    await page.render({ canvasContext: x, viewport: vp }).promise;
    return await toBlob(c, IMG[target] || IMG.png, 0.92);
  }

  // Semua halaman → PNG, dibungkus satu ZIP (store).
  async function pdfToImages(file, scale = 2, onProgress) {
    const doc = await openPdf(file), entries = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale });
      const c = document.createElement('canvas');
      c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: x, viewport: vp }).promise;
      const b = await toBlob(c, IMG.png, 1);
      entries.push({ name: `page-${String(p).padStart(2, '0')}.png`, data: new Uint8Array(await b.arrayBuffer()) });
      page.cleanup();
      if (onProgress) onProgress(p / doc.numPages);
    }
    return new Blob([zipStore(entries)], { type: 'application/zip' });
  }

  // ---------- DOCX ----------
  const XML_ESC = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const XML_UNESC = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const CT = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

  function docxFromText(text) {
    const paras = text.split(/\r?\n/)
      .map(l => `<w:p><w:r><w:t xml:space="preserve">${XML_ESC(l)}</w:t></w:r></w:p>`).join('');
    const doc = `${CT}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras}<w:sectPr/></w:body></w:document>`;
    const ct = `${CT}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
    const rels = `${CT}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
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
    if (!xml) throw new Error('docx has no word/document.xml');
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
      return runs.trim() ? `<p>${XML_ESC(runs)}</p>` : '';
    }).filter(Boolean);
    return `<!doctype html><meta charset="utf-8"><body>\n${paras.join('\n')}\n</body>`;
  };

  // ---------- XLSX ----------
  // Baris sheet pertama, semua nilai jadi string. Ponytail: 1 sheet, tanpa formula/gaya/merged cell.
  async function xlsxRows(file) {
    const zip = await unzipAll(new Uint8Array(await file.arrayBuffer()),
      n => n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet1?\.xml$/.test(n));
    const sheetKey = [...zip.keys()].find(k => k.startsWith('xl/worksheets/'));
    if (!sheetKey) throw new Error('xlsx without a worksheet');
    const shared = zip.get('xl/sharedStrings.xml')
      ? [...dec.decode(zip.get('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)]
        .map(m => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => XML_UNESC(t[1])).join(''))
      : [];
    const doc = new DOMParser().parseFromString(dec.decode(zip.get(sheetKey)), 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('broken xlsx worksheet');
    const colIdx = ref => {
      const letters = (ref.match(/^[A-Z]+/) || ['A'])[0];
      let n = 0;
      for (const c of letters) n = n * 26 + (c.charCodeAt(0) - 64);
      return n - 1;
    };
    return [...doc.getElementsByTagName('row')].map(row => {
      const cells = [];
      for (const c of row.getElementsByTagName('c')) {
        const t = c.getAttribute('t');
        let v = '';
        if (t === 's') v = shared[+c.getElementsByTagName('v')[0]?.textContent] ?? '';
        else if (t === 'inlineStr') v = c.getElementsByTagName('t')[0]?.textContent ?? '';
        else v = c.getElementsByTagName('v')[0]?.textContent ?? '';
        cells[colIdx(c.getAttribute('r') || 'A1')] = v;
      }
      return Array.from(cells, v => v ?? '');
    });
  }

  // TSV tidak kenal quote: tab/newline di dalam sel diganti spasi.
  const rowsToText = (rows, delim) => rows.map(r => r.map(v => {
    const s = v === null || v === undefined ? '' : String(v);
    return delim === '\t' ? s.replace(/[\t\n\r]+/g, ' ') : cellOutFor(delim)(v);
  }).join(delim)).join('\n');

  function rowsToXlsx(rows) {
    const colName = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
    const rowsXml = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => {
      const ref = colName(ci) + (ri + 1), s = v === null || v === undefined ? '' : String(v);
      if (s !== '' && !isNaN(s) && s.trim() === s) return `<c r="${ref}"><v>${s}</v></c>`;
      return s === '' ? '' : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${XML_ESC(s)}</t></is></c>`;
    }).join('') + '</row>').join('');
    const sheet = `${CT}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData></worksheet>`;
    const wb = `${CT}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`;
    const wbRels = `${CT}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
    const rels = `${CT}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    const ct = `${CT}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`;
    const zip = zipStore([
      { name: '[Content_Types].xml', data: enc.encode(ct) },
      { name: '_rels/.rels', data: enc.encode(rels) },
      { name: 'xl/workbook.xml', data: enc.encode(wb) },
      { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(wbRels) },
      { name: 'xl/worksheets/sheet1.xml', data: enc.encode(sheet) },
    ]);
    return new Blob([zip], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // ---------- JSON / CSV / TSV / XML ----------
  // CSV datar saja. ponytail: pakai parser library kalau butuh newline dalam sel / delimiter lain.
  function parseDelim(text, d = ',') {
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === d) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = ''; rows.push(row); row = [];
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.length && !(r.length === 1 && r[0] === ''));
  }
  const parseCsv = text => parseDelim(text, ',');
  const parseTsv = text => parseDelim(text, '\t');

  function cellOutFor(d) {
    return v => {
      const s = v === null || v === undefined ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
      const bad = d === '\t' ? /[\t\n\r]/ : /[",\n\r]/;
      if (!bad.test(s)) return s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
  }
  const cellOut = cellOutFor(',');

  function jsonToCsv(text) {
    let data = JSON.parse(text);
    if (!Array.isArray(data)) data = [data];
    if (!data.length) return '';
    const keys = [...new Set(data.flatMap(o => Object.keys(o || {})))];
    const lines = [keys.map(cellOut).join(',')];
    for (const o of data) lines.push(keys.map(k => cellOut(o ? o[k] : '')).join(','));
    return lines.join('\n');
  }

  const rowsToJson = rows => {
    if (!rows.length) return '[]';
    const head = rows[0];
    return JSON.stringify(rows.slice(1).map(r => Object.fromEntries(head.map((k, i) => [k, r[i] ?? '']))), null, 2);
  };

  const csvToJson = text => rowsToJson(parseCsv(text));
  const prettyJson = text => JSON.stringify(JSON.parse(text), null, 2);
  const minJson = text => JSON.stringify(JSON.parse(text));

  function xmlToJson(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('invalid XML');
    const walk = el => {
      const obj = {};
      for (const a of el.attributes) obj['@' + a.name] = a.value;
      const kids = [...el.children];
      if (!kids.length) {
        const t = el.textContent.trim();
        if (Object.keys(obj).length) { if (t) obj['#text'] = t; return obj; }
        return t;
      }
      for (const k of kids) {
        const v = walk(k);
        if (Object.prototype.hasOwnProperty.call(obj, k.tagName)) {
          if (!Array.isArray(obj[k.tagName])) obj[k.tagName] = [obj[k.tagName]];
          obj[k.tagName].push(v);
        } else obj[k.tagName] = v;
      }
      return obj;
    };
    const root = doc.documentElement;
    return JSON.stringify({ [root.tagName]: walk(root) }, null, 2);
  }

  function jsonToXml(text) {
    const walk = (v, tag) => {
      if (Array.isArray(v)) return v.map(it => walk(it, tag)).join('');
      if (v === null || v === undefined) return `<${tag}/>`;
      if (typeof v !== 'object') return `<${tag}>${XML_ESC(v)}</${tag}>`;
      let attrs = '', inner = '';
      for (const [k, val] of Object.entries(v)) {
        if (k === '#text') inner += XML_ESC(val);
        else if (k.startsWith('@')) attrs += ` ${k.slice(1)}="${XML_ESC(val)}"`;
        else inner += walk(val, k);
      }
      return inner ? `<${tag}${attrs}>${inner}</${tag}>` : `<${tag}${attrs}/>`;
    };
    const data = JSON.parse(text);
    const body = Array.isArray(data)
      ? data.map(it => walk(it, 'item')).join('')
      : (data && typeof data === 'object'
        ? Object.entries(data).map(([k, v]) => walk(v, k)).join('')
        : XML_ESC(data));
    return `${CT}\n<root>${body}</root>\n`;
  }

  // ---------- Markdown / HTML ----------
  const mdInline = s => XML_ESC(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img alt="$1" src="$2">')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');

  function mdToHtml(text) {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (/^```/.test(l)) {                              // blok kode
        const buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
        i++;
        out.push(`<pre><code>${XML_ESC(buf.join('\n'))}</code></pre>`);
        continue;
      }
      const h = l.match(/^(#{1,6})\s+(.*)$/);
      if (h) { out.push(`<h${h[1].length}>${mdInline(h[2])}</h${h[1].length}>`); i++; continue; }
      if (/^\s*([-*_])\1{2,}\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
      if (/^\s*>\s?/.test(l)) {
        const buf = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
        out.push(`<blockquote>${mdInline(buf.join(' '))}</blockquote>`);
        continue;
      }
      if (/^\s*([-*+]|\d+\.)\s+/.test(l)) {
        const ordered = /^\s*\d+\./.test(l), tag = ordered ? 'ol' : 'ul', buf = [];
        while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
          buf.push(`<li>${mdInline(lines[i++].replace(/^\s*([-*+]|\d+\.)\s+/, ''))}</li>`);
        }
        out.push(`<${tag}>${buf.join('')}</${tag}>`);
        continue;
      }
      if (!l.trim()) { i++; continue; }
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|\s*([-*+]|\d+\.)\s|\s*>)/.test(lines[i])) {
        buf.push(lines[i++]);
      }
      out.push(`<p>${mdInline(buf.join(' '))}</p>`);
    }
    return `<!doctype html><meta charset="utf-8"><body>\n${out.join('\n')}\n</body>`;
  }

  const mdToText = text => text
    .replace(/```[\s\S]*?```/g, m => m.replace(/```\w*\n?/g, ''))
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/^\s*([-*+]|\d+\.)\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .trim() + '\n';

  function htmlToText(src) {
    const doc = new DOMParser().parseFromString(src, 'text/html');
    doc.querySelectorAll('script,style,head').forEach(e => e.remove());
    const raw = doc.body.innerHTML
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6]|blockquote|pre|section|article)>/gi, '\n')
      .replace(/<[^>]+>/g, '');
    const ta = document.createElement('textarea');
    ta.innerHTML = raw.replace(/<[^>]+>/g, '');
    return ta.value.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  // ---------- Subtitle SRT <-> VTT ----------
  function srtToVtt(text) {
    const body = text.replace(/\r\n/g, '\n')
      .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')
      .trim();
    return `WEBVTT\n\n${body}\n`;
  }

  function vttToSrt(text) {
    const body = text.replace(/\r\n/g, '\n')
      .replace(/^WEBVTT.*(\n-{2,}.*)?\n?/i, '')
      .replace(/^(NOTE|STYLE|REGION)\b[\s\S]*?\n\n/gi, '')
      .trim();
    const out = [];
    let n = 1;
    for (const b of body.split(/\n\n+/).filter(b => b.trim())) {
      const lines = b.split('\n');
      const ti = lines.findIndex(l => l.includes('-->'));
      if (ti < 0) continue;
      const timing = lines[ti]
        .replace(/(\d{2}:\d{2}:\d{2})\.(\d{3})/g, '$1,$2')
        .replace(/\s+(align|position|line|size|region|vertical):\S+/g, '')
        .trim();
      out.push(`${n++}\n${timing}\n${lines.slice(ti + 1).join('\n').trim()}`);
    }
    return out.join('\n\n') + '\n';
  }

  // ---------- base64 ----------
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
    image: { label: 'gambar', targets: ['compress', 'webp', 'png', 'jpg', 'pdf', 'ico'] },
    audio: { label: 'audio', targets: ['wav', 'mp3'] },
    video: { label: 'video', targets: ['gif', 'mp3'] },
    pdf: { label: 'pdf', targets: ['docx', 'txt', 'png', 'pngs'] },
    docx: { label: 'docx', targets: ['txt', 'html'] },
    xlsx: { label: 'xlsx', targets: ['csv', 'json'] },
    json: { label: 'json', targets: ['csv', 'tsv', 'xml', 'xlsx', 'min', 'pretty'] },
    csv: { label: 'csv', targets: ['json', 'tsv', 'xlsx'] },
    tsv: { label: 'tsv', targets: ['csv', 'json', 'xlsx'] },
    xml: { label: 'xml', targets: ['json'] },
    md: { label: 'md', targets: ['html', 'txt'] },
    html: { label: 'html', targets: ['txt'] },
    subtitle: { label: 'subtitle', targets: ['srt', 'vtt'] },
    text: { label: 'lain', targets: ['base64', 'txt'] },
  };

  function kindOf(file) {
    const t = (file.type || '').toLowerCase(), n = (file.name || '').toLowerCase();
    const ext = n.slice(n.lastIndexOf('.'));
    if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
    if (t.startsWith('image/')) return 'image';
    if (n.endsWith('.docx') || t.includes('wordprocessingml')) return 'docx';
    if (n.endsWith('.xlsx') || t.includes('spreadsheetml')) return 'xlsx';
    if (ext === '.srt' || ext === '.vtt' || t.startsWith('text/vtt')) return 'subtitle';
    if (ext === '.md' || ext === '.markdown') return 'md';
    if (ext === '.html' || ext === '.htm' || t === 'text/html') return 'html';
    if (ext === '.xml' || t.includes('xml')) return 'xml';
    if (ext === '.json' || t.includes('json')) return 'json';
    if (ext === '.tsv') return 'tsv';
    if (ext === '.csv') return 'csv';
    if (t.startsWith('video/') && ext !== '.gif') return 'video';
    if (t.startsWith('audio/')) return 'audio';
    return 'text';
  }

  const blob = (s, type) => new Blob([s], { type });
  const EXTMIME = {
    csv: 'text/csv', tsv: 'text/tab-separated-values', json: 'application/json', xml: 'application/xml',
    html: 'text/html', txt: 'text/plain', srt: 'application/x-subrip', vtt: 'text/vtt',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };

  async function convert(file, target, quality = 0.92, onProgress, opts = {}) {
    const k = kindOf(file), t = (target || KINDS[k].targets[0]).toLowerCase();
    const base = file.name.replace(/\.[^.]+$/, '');
    const out = (ext, data) => ({ name: `${base}.${ext}`, blob: data });

    if (k === 'image') {
      if (t === 'compress') {
        const b = await compressImage(file, quality, opts.maxSide || 0, opts.maxBytes || 0);
        return out(b.type === 'image/png' ? 'png' : b.type === 'image/webp' ? 'webp' : 'jpg', b);
      }
      if (t === 'pdf') return out('pdf', await imageToPdf(file, quality));
      if (t === 'ico') return out('ico', await imageToIco(file));
      return out(t === 'jpeg' ? 'jpg' : t, await image(file, t, quality));
    }
    if (k === 'audio') {
      const s = opts.trimStart || 0, e = opts.trimEnd || 0;
      return t === 'mp3' ? out('mp3', await audioToMp3(file, opts.kbps || 128, s, e))
        : out('wav', await audioToWav(file, s, e));
    }
    if (k === 'video') return out(t, await videoTo(file, t, onProgress));
    if (k === 'pdf') {
      if (t === 'png') return out('png', await pdfToImage(file, 'png'));
      if (t === 'pngs') return { name: `${base}-pages.zip`, blob: await pdfToImages(file, 2, onProgress) };
      const txt = await pdfToText(file);
      if (t === 'docx') return out('docx', docxFromText(txt));
      return out('txt', blob(txt, 'text/plain'));
    }
    if (k === 'docx') {
      const xml = await docxParts(file);
      return t === 'html' ? out('html', blob(docxToHtml(xml), 'text/html'))
        : out('txt', blob(docxToText(xml), 'text/plain'));
    }
    if (k === 'subtitle') {
      const src = await file.text();
      const from = file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase();
      const wantVtt = t === 'vtt' || (t !== 'srt' && from !== 'vtt');
      return wantVtt ? out('vtt', blob(srtToVtt(src), EXTMIME.vtt)) : out('srt', blob(vttToSrt(src), EXTMIME.srt));
    }
    if (k === 'xlsx') {
      const rows = await xlsxRows(file);
      return t === 'json' ? out('json', blob(rowsToJson(rows), EXTMIME.json))
        : out('csv', blob(rowsToText(rows, ','), EXTMIME.csv));
    }

    const src = await file.text();
    if (k === 'md') {
      return t === 'txt' ? out('txt', blob(mdToText(src), 'text/plain'))
        : out('html', blob(mdToHtml(src), EXTMIME.html));
    }
    if (k === 'html') return out('txt', blob(htmlToText(src), 'text/plain'));
    if (k === 'xml') return out('json', blob(xmlToJson(src), EXTMIME.json));
    if (k === 'csv' || k === 'tsv') {
      const rows = k === 'csv' ? parseCsv(src) : parseTsv(src);
      if (t === 'json' || t === 'min') {
        const j = rowsToJson(rows);
        return out('json', blob(t === 'min' ? minJson(j) : j, EXTMIME.json));
      }
      if (t === 'xlsx') return out('xlsx', rowsToXlsx(rows));
      return t === 'tsv' ? out('tsv', blob(rowsToText(rows, '\t'), EXTMIME.tsv))
        : out('csv', blob(rowsToText(rows, ','), EXTMIME.csv));
    }

    if (t === 'csv') return out('csv', blob(jsonToCsv(src), EXTMIME.csv));
    if (t === 'tsv') return out('tsv', blob(rowsToText(parseCsv(jsonToCsv(src)), '\t'), EXTMIME.tsv));
    if (t === 'xml') return out('xml', blob(jsonToXml(src), EXTMIME.xml));
    if (t === 'xlsx') return out('xlsx', rowsToXlsx(parseCsv(jsonToCsv(src))));
    if (t === 'json' || t === 'min') return out('json', blob(minJson(src), EXTMIME.json));
    if (t === 'pretty') return out('json', blob(prettyJson(src), EXTMIME.json));
    if (t === 'base64') return out('txt', blob(await fileToBase64(file), 'text/plain'));
    return out('txt', file);
  }

  return {
    convert, image, compressImage, imageToIco, imageToPdf,    audioToWav, audioToMp3, videoTo, videoTrim, videoFrame, decodeAudio, wav,
    pdfToText, pdfToImage, pdfToImages, trimBuffer, docxFromText, docxToText, docxToHtml, docxParts,
    xlsxRows, rowsToXlsx, xmlToJson, jsonToXml, mdToHtml, mdToText, htmlToText,
    srtToVtt, vttToSrt, jsonToCsv, csvToJson, parseCsv, parseTsv, parseDelim, rowsToJson,
    fileToBase64, base64ToBlob, kindOf, KINDS, zipStore, unzipAll,
  };
})();
