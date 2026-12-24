/* Vythios — light/dark desktop theme. No dependencies. */
(() => {
  const K = 'vy_theme';
  const root = document.documentElement;
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const meta = document.querySelector('meta[name="theme-color"]');
  const read = () => { try { return localStorage.getItem(K); } catch { return null; } };
  const save = v => { try { localStorage.setItem(K, v); } catch {} };
  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.4 8.4 0 1 0 20 14.2z"/></svg>';

  let theme = read() || (mq.matches ? 'dark' : 'light');

  function apply(t, persist) {
    theme = t;
    root.dataset.theme = t;
    if (meta) meta.content = t === 'dark' ? '#17150f' : '#e9e7d8';
    if (!document.body || !document.body.classList.contains('desk')) {
      const bar = document.querySelector('.menubar');
      if (bar && !bar.querySelector('.menu-home')) {
        const a = document.createElement('a');
        a.className = 'menu-home';
        a.href = 'index.html';
        a.setAttribute('aria-label', 'Back to home');
        a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5l-7 7 7 7"/></svg><span>Home</span>';
        bar.insertBefore(a, bar.querySelector('.brand') || bar.firstChild);
      }
    }
    const b = document.getElementById('themeBtn');
    if (b) {
      b.innerHTML = t === 'dark' ? SUN : MOON;
      b.setAttribute('aria-pressed', String(t === 'dark'));
      b.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
      b.title = t === 'dark' ? 'Light mode' : 'Dark mode';
    }
    if (persist) save(t);
  }

  apply(theme, false);

  mq.addEventListener('change', e => { if (!read()) apply(e.matches ? 'dark' : 'light', false); });

  function inject() {
    const bar = document.querySelector('.menu-right');
    if (bar && !document.getElementById('themeBtn')) {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = 'themeBtn';
      b.className = 'theme-btn';
      b.addEventListener('click', () => apply(theme === 'dark' ? 'light' : 'dark', true));
      bar.insertBefore(b, bar.firstChild);
      apply(theme, false);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject);
  else inject();
})();
