// ✨ Intro „se aprind luminile”: cortina neagră, un fascicul roz trece peste PINK PANIC,
// apoi cortina se deschide în cerc din centru și interfața intră pe rând.
// O dată pe sesiune; sare peste la ?operator/wrapped/demo-uri cu link și la reduced-motion.
(function () {
  const TPL = '<div class="intro-beam"></div><div class="intro-word"><span class="iw-a">PINK</span><span class="iw-b">PANIC</span></div><div class="intro-sub">festivalul tău, live</div>';
  const body = document.body;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let playing = false;
  // poate fi pornit și mai târziu (ex. după login): window.playIntro()
  function play(el) {
    if (playing || reduced()) { if (el && !playing) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.className = 'intro'; el.id = 'intro'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = TPL; body.prepend(el); }
    playing = true;
    sessionStorage.setItem('festivalos.intro', '1');
    body.classList.add('intro-on');
    let done = false;
    function finish() {
      if (done) return; done = true;
      el.classList.add('open');
      body.classList.remove('intro-on');
      body.classList.add('ui-enter');
      setTimeout(() => { el.remove(); playing = false; }, 900);
      setTimeout(() => body.classList.remove('ui-enter'), 1600);
      removeEventListener('keydown', finish);
    }
    el.addEventListener('pointerdown', finish);
    addEventListener('keydown', finish);
    // cortina se deschide când harta e gata (dar minim 1,9 s ca să se vadă fasciculul, maxim 5 s)
    const t0 = performance.now();
    const openWhenReady = () => setTimeout(finish, Math.max(300, 1900 - (performance.now() - t0)));
    if (document.readyState === 'complete') openWhenReady(); else addEventListener('load', openWhenReady, { once: true });
    setTimeout(finish, 5000);
  }
  window.playIntro = () => play(document.getElementById('intro'));
  const el = document.getElementById('intro');
  if (!el) return;
  const q = location.search;
  // fără cont la prima deschidere apare întâi ecranul de login; intro-ul vine DUPĂ login (app.js îl pornește)
  const loginFirst = !localStorage.getItem('festivalos.account.v1') && !localStorage.getItem('festivalos.welcome.v1')
    && !/operator|wrapped|demo|pact|wall/.test(q);
  const skip = /operator|wrapped|pact=|crew=|nointro/.test(q)
    || sessionStorage.getItem('festivalos.intro') === '1' || loginFirst;
  if (skip) { el.remove(); return; }
  play(el);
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
