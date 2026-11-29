/* --- 導覽收合與主題切換腳本：hamburger ⇄ drawer + Dark/Light toggle --- */
const btn = document.querySelector('.site-menu-btn');
const nav = document.getElementById('site-nav');
if (btn && nav) {
  const close = () => {
    document.body.classList.remove('nav-open');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Open menu');
  };
  btn.addEventListener('click', () => {
    const open = document.body.classList.toggle('nav-open');
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('nav-open')) {
      close();
      (btn as HTMLElement).focus();
    }
  });
  document.addEventListener('click', (e) => {
    if (!document.body.classList.contains('nav-open')) return;
    if (nav.contains(e.target as Node) || btn.contains(e.target as Node)) return;
    close();
  });
  nav.querySelectorAll('a').forEach((a) => a.addEventListener('click', close));
  matchMedia('(min-width: 860.5px)').addEventListener('change', close);
}

/* --- 手動深淺色主題切換（預設深炭黑，寫入 localStorage） --- */
const themeBtn = document.getElementById('theme-toggle');
if (themeBtn) {
  const syncAria = () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    themeBtn.setAttribute('aria-pressed', String(cur === 'light'));
  };
  syncAria();
  themeBtn.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem('quire-theme', next);
    } catch (_) {}
    syncAria();
  });
}
