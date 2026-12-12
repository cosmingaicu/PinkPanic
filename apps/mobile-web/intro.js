// ✨ Intro „se aprind luminile”: cortina neagră, un fascicul roz trece peste PINK PANIC,
// apoi cortina se deschide în cerc din centru și interfața intră pe rând.
// O dată pe sesiune; sare peste la ?operator/wrapped/demo-uri cu link și la reduced-motion.
(function () {
  const el = document.getElementById('intro');
  if (!el) return;
  const q = location.search;
  const skip = /operator|wrapped|pact=|crew=|nointro/.test(q)
    || sessionStorage.getItem('festivalos.intro') === '1'
    || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const body = document.body;
  if (skip) { el.remove(); return; }
  sessionStorage.setItem('festivalos.intro', '1');
  body.classList.add('intro-on');
  let done = false;
  function finish() {
    if (done) return; done = true;
    el.classList.add('open');
    body.classList.remove('intro-on');
    body.classList.add('ui-enter');
    setTimeout(() => el.remove(), 900);
    setTimeout(() => body.classList.remove('ui-enter'), 1600);
  }
  el.addEventListener('pointerdown', finish);
  addEventListener('keydown', finish, { once: true });
  // cortina se deschide când harta e gata (dar minim 1,9 s ca să se vadă fasciculul, maxim 5 s)
  const t0 = performance.now();
  const openWhenReady = () => setTimeout(finish, Math.max(300, 1900 - (performance.now() - t0)));
  if (document.readyState === 'complete') openWhenReady(); else addEventListener('load', openWhenReady, { once: true });
  setTimeout(finish, 5000);
})();
// lumina care urmărește cursorul (setăm --mx/--my pe elementul de sub mouse)
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const SEL = '.qa, .wrap-card, .pact-card, .mypin, .live-panel, .gc-row, .friend-card, .group-card';
  document.addEventListener('pointermove', (e) => {
    const t = e.target.closest && e.target.closest(SEL);
    if (!t) return;
    const r = t.getBoundingClientRect();
    t.style.setProperty('--mx', `${e.clientX - r.left}px`);
    t.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
}
