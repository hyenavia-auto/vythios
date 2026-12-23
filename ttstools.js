/* Vythios text-to-speech core: Web Speech API wrapper with chunked playback.
   Speech is produced by the browser/OS. Network voices may use that vendor's speech service. */
const TTSTools = (() => {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(+v) ? +v : 1));
  let token = 0;

  function supported() {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  // Greedy word packing to max chars. A single over-long word stays in its own chunk.
  function splitText(text, max = 180) {
    const clean = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const limit = Math.max(1, max | 0);
    if (clean.length <= limit) return [clean];
    const chunks = [];
    let cur = '';
    for (const w of clean.split(' ')) {
      if (!cur) cur = w;
      else if (cur.length + 1 + w.length <= limit) cur += ' ' + w;
      else { chunks.push(cur); cur = w; }
    }
    if (cur) chunks.push(cur);
    return chunks;
  }

  const sortVoices = list => Array.from(list || []).sort((a, b) =>
    Number(!!b.default) - Number(!!a.default) ||
    Number(!!b.localService) - Number(!!a.localService) ||
    String(a.lang || '').localeCompare(String(b.lang || '')) ||
    String(a.name || '').localeCompare(String(b.name || '')));

  const voiceLabel = v => `${v.name || 'Voice'} — ${v.lang || '?'}${v.default ? ' · default' : ''}${v.localService === false ? ' · network' : ''}`;

  function stop() {
    token++;
    if (supported()) window.speechSynthesis.cancel();
  }

  // Speak text chunk by chunk. cb receives {type:'start',index,total} | {type:'end',total} | {type:'error',error}.
  function speak(text, opts = {}, cb) {
    if (!supported()) throw new Error('Speech synthesis is not supported in this browser');
    const rate = clamp(opts.rate == null ? 1 : opts.rate, 0.5, 2);
    const pitch = clamp(opts.pitch == null ? 1 : opts.pitch, 0, 2);
    const volume = clamp(opts.volume == null ? 1 : opts.volume, 0, 1);
    // Chunk length scales with rate so each utterance stays under Chrome's long-speech cutoff.
    const chunkLimit = opts.chunk != null ? Math.max(1, opts.chunk | 0) : Math.max(50, Math.round(180 * rate));
    const chunks = splitText(text, chunkLimit);
    if (!chunks.length) throw new Error('Enter some text to read aloud first');
    stop();
    const my = ++token;
    const synth = window.speechSynthesis;
    const voices = synth.getVoices ? synth.getVoices() : [];
    const voice = opts.voiceURI ? voices.find(v => v.voiceURI === opts.voiceURI) : null;
    const notify = ev => { try { cb && cb(ev); } catch (_) { /* UI callback must not break playback */ } };
    let idx = 0;
    const next = () => {
      if (my !== token) return;
      if (idx >= chunks.length) { notify({ type: 'end', total: chunks.length }); return; }
      const u = new SpeechSynthesisUtterance(chunks[idx]);
      if (voice) { u.voice = voice; if (voice.lang) u.lang = voice.lang; }
      else if (opts.lang) u.lang = opts.lang;
      u.rate = rate; u.pitch = pitch; u.volume = volume;
      const i = idx;
      u.onstart = () => { if (my === token) notify({ type: 'start', index: i, total: chunks.length }); };
      u.onend = () => { if (my !== token) return; idx++; next(); };
      u.onerror = e => {
        if (my !== token) return;
        const err = (e && e.error) || 'synthesis-failed';
        if (err === 'canceled' || err === 'interrupted') return;
        token++;
        notify({ type: 'error', error: err, index: i, total: chunks.length });
      };
      synth.speak(u);
    };
    next();
    return { chunks: chunks.length };
  }

  function pause() { if (supported()) window.speechSynthesis.pause(); }
  function resume() { if (supported()) window.speechSynthesis.resume(); }

  return { supported, splitText, clamp, sortVoices, voiceLabel, speak, stop, pause, resume };
})();
