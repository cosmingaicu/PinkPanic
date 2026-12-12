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
  for (const m of members) out[m.id] = m.avatar;
  try { localStorage.setItem(KEY, JSON.stringify(out)); } catch { /* mod privat */ }
}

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
  g.font = `${Math.round(size * 0.56)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(avatar.emoji || avatar.nickname[0], r, r + size * 0.04);
  return c;
}
