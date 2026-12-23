/* Vythios audio core: decode, trim, normalize, resample, concat, peaks, WAV/MP3 encode.
   MP3 via lamejs (same-origin vendor); WAV 16-bit PCM; resample pakai OfflineAudioContext. */
window.AudioTools = (() => {
  const LAME = 'assets/vendor/lame.min.js';
  const ctx = () => new (window.AudioContext || window.webkitAudioContext)();
  const make = (len, ch, sr) => new AudioBuffer({ length: len, numberOfChannels: ch, sampleRate: sr });

  async function decode(data) {
    const c = ctx();
    try {
      const ab = data instanceof ArrayBuffer ? data : await data.arrayBuffer();
      return await c.decodeAudioData(ab);
    } catch { throw new Error('the browser cannot decode this audio'); }
    finally { c.close && c.close(); }
  }

  // Potong [start, end) detik; end <= 0 = sampai akhir; batas di luar durasi di-clamp.
  function trim(ab, start = 0, end = 0) {
    const sr = ab.sampleRate;
    const s = Math.max(0, Math.min(ab.length, Math.round((start > 0 ? start : 0) * sr)));
    const e = end > 0 ? Math.min(ab.length, Math.round(end * sr)) : ab.length;
    if (e <= s) throw new Error('trim range is empty: end must be after start');
    const out = make(e - s, ab.numberOfChannels, sr);
    for (let c = 0; c < out.numberOfChannels; c++) out.copyToChannel(ab.getChannelData(c).subarray(s, e), c);
    return out;
  }

  // Peak normalize ke `peak` (default 0.98 ~ -0.17 dBFS). Buffer hening dikembalikan apa adanya.
  function normalize(ab, peak = 0.98) {
    let max = 0;
    const data = [];
    for (let c = 0; c < ab.numberOfChannels; c++) {
      const d = ab.getChannelData(c); data.push(d);
      for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > max) max = a; }
    }
    if (!max) return ab;
    const g = peak / max;
    const out = make(ab.length, ab.numberOfChannels, ab.sampleRate);
    for (let c = 0; c < ab.numberOfChannels; c++) {
      const src = data[c], d = out.getChannelData(c);
      for (let i = 0; i < src.length; i++) d[i] = src[i] * g;
    }
    return out;
  }

  async function resample(ab, sampleRate) {
    if (ab.sampleRate === sampleRate) return ab;
    const len = Math.max(1, Math.ceil(ab.duration * sampleRate));
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Off) throw new Error('resampling is not supported in this browser');
    const off = new Off(ab.numberOfChannels, len, sampleRate);
    const src = off.createBufferSource();
    src.buffer = ab; src.connect(off.destination); src.start(0);
    return await off.startRendering();
  }

  // Gabung berurutan; sample rate tertinggi dipakai, semua di-resample; channel disamakan ke maksimum.
  async function concat(list) {
    if (!list.length) throw new Error('add at least one audio file');
    const sr = Math.max(...list.map(b => b.sampleRate));
    const bufs = [];
    for (const b of list) bufs.push(b.sampleRate === sr ? b : await resample(b, sr));
    const ch = Math.max(...bufs.map(b => b.numberOfChannels));
    const len = bufs.reduce((a, b) => a + b.length, 0);
    const out = make(len, ch, sr);
    let o = 0;
    for (const b of bufs) {
      for (let c = 0; c < ch; c++) {
        const src = b.getChannelData(Math.min(c, b.numberOfChannels - 1));
        out.getChannelData(c).set(src, o);
      }
      o += b.length;
    }
    return out;
  }

  // Amplitudo puncak per bucket (0..1) untuk gambar waveform.
  function peaks(ab, buckets = 600) {
    const n = ab.length, out = new Float32Array(buckets), step = n / buckets;
    for (let c = 0; c < ab.numberOfChannels; c++) {
      const d = ab.getChannelData(c);
      for (let b = 0; b < buckets; b++) {
        const s = Math.floor(b * step), e = Math.min(n, Math.floor((b + 1) * step));
        let m = 0;
        for (let i = s; i < e; i++) { const a = Math.abs(d[i]); if (a > m) m = a; }
        if (m > out[b]) out[b] = m;
      }
    }
    return out;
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

  async function mp3(ab, kbps = 128) {
    await window.loadScript(LAME, () => !!window.lamejs);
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
    const enc = new window.lamejs.Mp3Encoder(ch, ab.sampleRate, kbps);
    const out = [];
    for (let i = 0; i < L.length; i += 1152) {
      const l = L.subarray(i, i + 1152);
      const buf = ch > 1 ? enc.encodeBuffer(l, R.subarray(i, i + 1152)) : enc.encodeBuffer(l);
      if (buf.length) out.push(buf);
    }
    const tail = enc.flush();
    if (tail.length) out.push(tail);
    return new Blob(out, { type: 'audio/mpeg' });
  }

  async function encode(ab, format = 'wav', kbps = 128) {
    return format === 'mp3' ? mp3(ab, kbps) : wav(ab);
  }

  return { decode, trim, normalize, resample, concat, peaks, wav, mp3, encode };
})();
