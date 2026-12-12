// 📲 Aplicație instalabilă (PWA): iconiță pe ecran, se deschide full-screen, merge offline.
// Android/Chrome: butonul „Instalează” (beforeinstallprompt). iPhone: Safari -> Distribuie -> „Adaugă pe ecranul principal”.
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true || !!window.Capacitor?.isNativePlatform?.(); // aplicația nativă = deja instalată
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let deferred = null;
if (standalone) document.body.classList.add('is-app');

function card() { return document.getElementById('install-card'); }
function show() {
  const c = card();
  if (!c || standalone || localStorage.getItem('festivalos.install.dismissed') === '1') return;
  c.classList.remove('hidden');
  c.querySelector('small').textContent = isIOS
    ? 'Safari: apasă ⬆️ Distribuie → „Adaugă pe ecranul principal”'
    : 'Iconiță pe ecran, full-screen, merge și fără semnal';
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; show(); });
window.addEventListener('appinstalled', () => { card()?.classList.add('hidden'); });
if (isIOS) show();

document.getElementById('install-card')?.addEventListener('click', async (e) => {
  if (e.target.closest('.ic-x')) {
    localStorage.setItem('festivalos.install.dismissed', '1');
    card().classList.add('hidden');
    return;
  }
  if (deferred) { deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; card().classList.add('hidden'); }
  else if (isIOS) document.getElementById('install-ios')?.showModal();
});
