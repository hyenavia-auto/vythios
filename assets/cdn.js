/* Shared CDN loader for both pages: one script load per URL, 20 s ceiling, offline error text. */
(function () {
  const loading = new Map();

  window.loadScript = function loadScript(src, ready, timeout = 20000) {
    if (ready()) return Promise.resolve();
    if (loading.has(src)) return loading.get(src);
    const p = new Promise((res, rej) => {
      const s = document.createElement('script');
      let done = false;
      const fail = msg => {
        if (done) return;
        done = true;
        clearTimeout(t);
        s.remove();
        loading.delete(src);
        rej(new Error(msg));
      };
      const t = setTimeout(() => fail('CDN not responding (timeout) — needs internet'), timeout);
      s.src = src;
      s.onload = () => {
        if (done) return;
        done = true;
        clearTimeout(t);
        ready() ? res() : fail('library loaded but not ready');
      };
      s.onerror = () => fail('failed to load library from CDN (needs internet)');
      document.head.append(s);
    });
    loading.set(src, p);
    return p;
  };
})();
