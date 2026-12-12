// Avatare pentru Crew Radar.
// Forma e un SUBSET din AvatarSpec v1 (manual, cap. Maria): nickname, hairId, outfitId,
// accentColor, secondaryColor, portraitUrl. Când builder-ul Mariei e gata, folosim
// avatarFromSpec(spec) și harta afișează avatarul ei; până atunci avem editorul local.

export const ACCENTS = ['#ff4fa3', '#6ec6ff', '#ffd166', '#3ddc97', '#c77dff', '#ff8a3d', '#ff3b6b', '#00e5ff', '#b4ff39', '#ffffff'];
export const HAIR_COLORS = ['#1b1b1b', '#5a3825', '#c58c4b', '#f2d16b', '#e8e8e8', '#ff4fa3', '#6ec6ff', '#a04dff'];
export const EMOJIS = ['😎', '🦄', '🔥', '🎧', '🌈', '👽', '🐱', '🦊', '🐸', '⚡', '🍕', '💖', '🎸', '🌙', '🍀', '👑', '🐼', '🤖', '🍉', '🌻'];
// ID-uri stabile, ca la Maria; pe hartă le desenăm low-poly
export const HAIR = [
  { id: 'short', label: 'Scurt' },
  { id: 'long', label: 'Lung' },
  { id: 'mohawk', label: 'Creastă' },
  { id: 'bun', label: 'Coc' },
  { id: 'cap', label: 'Șapcă' },
];
export const OUTFITS = [
  { id: 'tee', label: 'Tricou' },
  { id: 'hoodie', label: 'Hanorac' },
  { id: 'dress', label: 'Rochie' },
];

const pick = (arr, i) => arr[((i % arr.length) + arr.length) % arr.length];

export function defaultAvatar(name, i) {
  return {
    nickname: name,
    emoji: pick(EMOJIS, i * 7),
    accentColor: i === 0 ? '#ff4fa3' : pick(ACCENTS, i),
    secondaryColor: pick(HAIR_COLORS, i * 3),
    hairId: pick(HAIR, i * 2).id,
    outfitId: pick(OUTFITS, i).id,
    portraitUrl: null,
  };
}

/** Din AvatarSpec v1 (Maria) -> avatarul nostru de hartă. Câmpurile necunoscute au fallback. */
export function avatarFromSpec(spec, fallback) {
  const hair = String(spec.hairId ?? '');
  return {
    ...fallback,
    nickname: spec.nickname ?? fallback.nickname,
    accentColor: spec.accentColor ?? fallback.accentColor,
    secondaryColor: spec.secondaryColor ?? fallback.secondaryColor,
    // ex. „silver-long” -> „long”; dacă nu recunoaștem, păstrăm fallback-ul
    hairId: HAIR.find((h) => hair.includes(h.id))?.id ?? fallback.hairId,
    outfitId: OUTFITS.find((o) => String(spec.outfitId ?? '').includes(o.id))?.id ?? fallback.outfitId,
    portraitUrl: spec.portraitUrl ?? null,
    avatarId: spec.avatarId,
  };
}

// ---------- salvare locală (doar pe telefonul tău; date sintetice) ----------
const KEY = 'festivalos.crew.avatars.v1';
export function loadSaved() {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; }
}
export function saveAvatars(members) {
  const out = {};
  // pozele (PNG) nu le salvăm: se redesenează din spec-ul Avatar Mode
  for (const m of members) { const { portraitUrl, figureUrl, ...rest } = m.avatar; out[m.id] = { ...rest, portraitUrl: String(portraitUrl ?? '').startsWith('data:') ? null : portraitUrl ?? null }; }
  try { localStorage.setItem(KEY, JSON.stringify(out)); } catch { /* mod privat */ }
}

/** Imagini gata încărcate (avatar-maria.js le pune aici), ca să le putem desena sincron în canvas. */
export const IMG = new Map();
const ready = (url) => { const i = url && IMG.get(url); return i && i.complete && i.naturalWidth ? i : null; };

/** Insignă rotundă (canvas) cu emoji sau portret, pentru 2D/3D. */
export function badgeCanvas(avatar, size = 128, highlight = false) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const r = size / 2;
  g.beginPath();
  g.arc(r, r, r - 4, 0, Math.PI * 2);
  g.fillStyle = avatar.accentColor;
  g.fill();
  g.lineWidth = highlight ? 10 : 6;
  g.strokeStyle = highlight ? '#ffffff' : '#0f0b1a';
  g.stroke();
  const face = ready(avatar.portraitUrl);
  if (face) {
    g.save(); g.beginPath(); g.arc(r, r, r - 9, 0, Math.PI * 2); g.clip();
    g.drawImage(face, 9, 9, size - 18, size - 18); g.restore();
    return c;
  }
  g.font = `${Math.round(size * 0.56)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(avatar.emoji || avatar.nickname[0], r, r + size * 0.04);
  return c;
}

/** „Pin” stil Snap Map: bulă cu avatar, „+N” dacă sunt mai mulți, nume dedesubt. */
export function pinCanvas(avatar, name, count = 1, highlight = false) {
  const fig = ready(avatar.figureUrl);
  if (fig) return figureCanvas(fig, avatar, name, count, highlight);
  const W = 256, H = 210, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  // umbră
  g.fillStyle = 'rgba(0,0,0,.35)';
  g.beginPath(); g.ellipse(W / 2, 150, 46, 10, 0, 0, Math.PI * 2); g.fill();
  // bula
  g.beginPath(); g.arc(W / 2, 72, 62, 0, Math.PI * 2);
  g.fillStyle = avatar.accentColor; g.fill();
  g.lineWidth = 9; g.strokeStyle = highlight ? '#ff4fa3' : '#ffffff'; g.stroke();
  g.font = '72px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(avatar.emoji || name[0], W / 2, 78);
  if (count > 1) {
    g.beginPath(); g.arc(W / 2 + 56, 116, 28, 0, Math.PI * 2);
    g.fillStyle = '#15112a'; g.fill();
    g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = '#fff'; g.font = '800 26px system-ui, sans-serif';
    g.fillText('+' + (count - 1), W / 2 + 56, 118);
  }
  // eticheta cu numele
  g.font = '800 28px system-ui, sans-serif';
  const tw = Math.min(W - 10, g.measureText(name).width + 28);
  const x = (W - tw) / 2, y = 158, h = 42, r = 21;
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + tw, y, x + tw, y + h, r); g.arcTo(x + tw, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + tw, y, r); g.closePath();
  g.fillStyle = highlight ? '#ff4fa3' : '#ffffff'; g.fill();
  g.fillStyle = highlight ? '#ffffff' : '#15112a';
  g.fillText(name, W / 2, y + h / 2 + 1, tw - 16);
  return c;
}

const rr = (g, x, y, w, h, r) => {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
};
/** Avatarul „în picioare” pe hartă, în locul omulețului: cartonaș cu figurina + numele dedesubt. Baza = pământul. */
function figureCanvas(fig, avatar, name, count, highlight) {
  const W = 256, H = 262, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const cw = 196, ch = 206, cx = (W - cw) / 2, cy = 4;
  rr(g, cx, cy, cw, ch, 30);
  const grd = g.createLinearGradient(0, cy, 0, cy + ch);
  grd.addColorStop(0, avatar.accentColor); grd.addColorStop(1, '#15112a');
  g.fillStyle = grd; g.fill();
  g.save(); rr(g, cx, cy, cw, ch, 30); g.clip();
  g.drawImage(fig, cx + 2, cy + 6, cw - 4, (cw - 4) * (fig.naturalHeight / fig.naturalWidth));
  g.restore();
  rr(g, cx, cy, cw, ch, 30);
  g.lineWidth = 8; g.strokeStyle = highlight ? '#ff4fa3' : '#ffffff'; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (count > 1) {
    g.beginPath(); g.arc(cx + cw - 10, cy + 26, 26, 0, Math.PI * 2);
    g.fillStyle = '#15112a'; g.fill();
    g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = '#fff'; g.font = '800 24px system-ui, sans-serif';
    g.fillText('+' + (count - 1), cx + cw - 10, cy + 28);
  }
  g.font = '800 28px system-ui, sans-serif';
  const tw = Math.min(W - 10, g.measureText(name).width + 28);
  const x = (W - tw) / 2, y = 216, h = 42;
  rr(g, x, y, tw, h, 21);
  g.fillStyle = highlight ? '#ff4fa3' : '#ffffff'; g.fill();
  g.fillStyle = highlight ? '#ffffff' : '#15112a';
  g.fillText(name, W / 2, y + h / 2 + 1, tw - 16);
  return c;
}
/** Are avatar din Avatar Mode gata de desenat? (atunci îl punem în locul omulețului 3D) */
export const hasFigure = (avatar) => !!ready(avatar?.figureUrl);

/** Pastila cu numele (și „+N”), pentru omulețul-avatar din 3D. */
export function nameCanvas(name, _count = 0, highlight = false) {
  const W = 256, H = 64, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.font = '800 30px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const tw = Math.min(W - 8, g.measureText(name).width + 32);
  rr(g, (W - tw) / 2, 8, tw, 48, 24);
  g.fillStyle = highlight ? '#ff4fa3' : '#ffffff'; g.fill();
  g.fillStyle = highlight ? '#ffffff' : '#15112a';
  g.fillText(name, W / 2, 33, tw - 16);
  return c;
}
