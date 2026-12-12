// GPS real pe pagina SOS (Ana). Se adaugă lângă sos.js, fără să-l modifice:
// citește SOS-ul activ din localStorage, trimite poziția și arată echipajul real pe hartă.
// Poziția pleacă DOAR cât există un SOS activ trimis la server.
import { ageText, createRealMap, routeText, watchGps } from './real-map.js';

const $ = (id) => document.getElementById(id);
const BASE = window.FESTIVAL_API ?? '';
const map = createRealMap($('gps-map'));
let position = null;
let gpsError = '';
let shownId = null;

// pornit de la deschiderea paginii, ca permisiunea și poziția să fie gata când se trimite SOS-ul
watchGps((p) => { position = p; }, (msg) => { gpsError = msg; });

function activeSos() {
  try {
    const a = JSON.parse(localStorage.getItem('festivalos.sos.active'));
    return a?.mode === 'api' && !['resolved', 'cancelled'].includes(a.record.status) ? a : null;
  } catch { return null; }
}

async function tick() {
  const sos = activeSos();
  $('gps-card').classList.toggle('hidden', !sos);
  if (!sos) { if (shownId) { map.destroy(); shownId = null; } return; }
  shownId = sos.record.id;
  try {
    const res = await fetch(`${BASE}/api/sos/${encodeURIComponent(sos.record.id)}/live`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-sos-key': sos.request.clientRequestId },
      body: JSON.stringify(position ? { position } : {}),
    });
    if (!res.ok) throw new Error();
    const live = await res.json();
    $('gps-title').textContent = live.route ? routeText(live.route)
      : live.responder ? 'Echipajul a pornit, calculez ruta…'
        : live.victim ? 'Locația ta a ajuns la echipaj' : 'Echipajul știe doar locul ales de tine';
    $('gps-meta').textContent = gpsError || (live.responder ? `echipajul: ${ageText(live.responder)}` : '');
    $('gps-map').classList.toggle('hidden', !live.victim && !live.responder);
    await map.draw(live);
  } catch {
    $('gps-meta').textContent = 'Fără legătură cu serverul, reîncerc…';
  }
}

(async function loop() {
  await tick();
  setTimeout(loop, shownId ? 2500 : 700);
}());
