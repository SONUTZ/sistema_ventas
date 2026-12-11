// Apply the saved/system theme before React paints, with no inline script or remote dependency.
(() => {
  let choice = null;
  try { choice = localStorage.getItem('sv_theme'); } catch {}
  const dark = choice === 'dark' || (choice !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f1917' : '#205944');
})();
