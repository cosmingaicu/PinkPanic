// Offline (EVE-08): înregistrează service worker-ul și arată un banner când nu e conexiune.
// Notă: service worker-ul merge doar pe https sau localhost (regula browserelor).
// Pe telefon prin http://IP-laptop:4100 bannerul tot apare, dar cache-ul complet e pe laptop.
const BASE = window.FESTIVAL_API ?? '';

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

let pill;
function show(on, text = 'Offline · folosesc datele salvate') {
  if (!pill) {
    pill = document.createElement('div');
    pill.className = 'fos-offline';
    pill.setAttribute('role', 'status');
    // stilul e în lineup.css; îl adăugăm inline ca să meargă pe orice pagină
    Object.assign(pill.style, {
      position: 'fixed', left: '50%', bottom: 'calc(14px + env(safe-area-inset-bottom))', transform: 'translateX(-50%)', zIndex: 80,
      background: '#3a2a00', color: '#ffb547', border: '1px solid #ffb547', borderRadius: '999px', padding: '6px 14px',
      fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap', fontFamily: 'system-ui, sans-serif',
    });
    document.body.appendChild(pill);
  }
  pill.textContent = text;
  pill.style.display = on ? '' : 'none';
}

async function ping() {
  if (!navigator.onLine) return show(true);
  try {
    const r = await fetch(BASE + '/api/routes/version', { cache: 'no-store' });
    show(!r.ok || r.status === 503);
  } catch {
    show(true, 'Serverul nu răspunde · folosesc datele salvate');
  }
}

window.addEventListener('online', ping);
window.addEventListener('offline', () => show(true));
setInterval(ping, 10_000);
ping();
