// 🧭 Explorează: caută standuri, filtrează pe categorii, pin-uri colorate pe hartă (2D + 3D).
// Bonus față de o hartă clasică: coada estimată LIVE (din aglomerația anonimă) și minutele de mers de unde ești.
// Standurile sunt FICTIVE (packages/contracts/fixtures/stands.json).

const QUEUE_PER_MIN = { wc: 8, food: 10, coffee: 12, drinks: 12, water: 20, charging: 6, lockers: 10, shopping: 15 };
export const WALK_M_PER_MIN = 65;

/** Coada estimată (minute) din câți oameni sunt acum la locul standului, împărțit la câte standuri de acel tip sunt acolo. */
export function queueMinutes(stand, liveCount, sameSpot = 1) {
  const rate = QUEUE_PER_MIN[stand.category];
  if (!rate || !liveCount) return rate ? 0 : null;
  return Math.round(liveCount / Math.max(1, sameSpot) / rate);
}
export const queueWord = (q) => (q == null ? null : q < 3 ? { t: 'fără coadă', c: 'ok' } : q < 8 ? { t: `~${q} min coadă`, c: 'mid' } : { t: `~${q} min coadă`, c: 'bad' });

/** Căutare fără diacritice în nume, categorie, descriere și etichete. */
export function matchStand(stand, query, categories) {
  if (!query) return true;
  const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const hay = norm([stand.name, categories[stand.category]?.label, stand.desc, ...(stand.tags ?? [])].join(' '));
  return norm(query).split(/\s+/).every((w) => hay.includes(w));
}

export function pinCanvas(cat, size = 96) {
  const c = document.createElement('canvas');
  c.width = size; c.height = Math.round(size * 1.3);
  const x = c.getContext('2d');
  const r = size * 0.42, cx = size / 2, cy = r + 4;
  x.fillStyle = cat.color;
  x.beginPath();
  x.arc(cx, cy, r, Math.PI * 0.85, Math.PI * 2.15);
  x.lineTo(cx, c.height - 4);
  x.closePath();
  x.fill();
  x.lineWidth = size * 0.05; x.strokeStyle = '#ffffffcc'; x.stroke();
  x.font = `${Math.round(size * 0.42)}px serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(cat.emoji, cx, cy + 2);
  return c;
}
