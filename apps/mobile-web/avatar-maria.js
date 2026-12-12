// Avatarul din Avatar Mode (Maria) -> poză de profil + figurină pe hartă.
// Avatar Mode salvează spec-ul pe același telefon (localStorage „pinkpanic.saved” / „pinkpanic.draft”).
// Desenăm cu portrait() al Mariei (SVG) și îl transformăm în PNG, ca să meargă și în canvas/3D.
// Prietenii primesc DOAR spec-ul (~2 KB) prin gașcă; fiecare telefon desenează singur.
import { IMG } from './avatar.js';

const BASE = new URL('./avatar-mode/', import.meta.url).href;
let mods = null;
const load = () =>
  (mods ??= Promise.all([
    import(BASE + 'apps/avatar-studio/js/portrait-v4.js'),
    import(BASE + 'packages/contracts/avatar-spec.js'),
    import(BASE + 'packages/contracts/avatar-options.js'),
  ]).catch((e) => { mods = null; throw e; }));

/** Spec-ul tău din Avatar Mode (salvat > ciornă), sau null dacă n-ai intrat încă acolo. */
export function mySpec() {
  for (const k of ['pinkpanic.saved', 'pinkpanic.draft']) {
    try {
      const v = JSON.parse(localStorage.getItem(k) ?? 'null');
      if (v && typeof v === 'object') return v;
    } catch { /* ignorăm */ }
  }
  return null;
}

const keyOf = (spec) => { try { return JSON.stringify(spec); } catch { return ''; } };
const done = new Map(); // cheie spec -> {face, figure, spec}
const busy = new Map();

/** Sincron: imaginile gata făcute pentru spec (sau null dacă nu sunt încă). */
export function cached(spec) {
  return spec ? done.get(keyOf(spec)) ?? null : null;
}

// fața (pentru bule rotunde) și figurina (cap + umeri, cât desenează Avatar Mode)
const FACE_BOX = '62 78 296 296';
const FIG_BOX = '0 64 420 471';

function raster(svg, box, w, h) {
  const src = svg.replace(/viewBox="[^"]*"/, `viewBox="${box}"`).replace(/width="\d+" height="\d+"/, `width="${w}" height="${h}"`);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        const url = c.toDataURL('image/png');
        const out = new Image();
        out.onload = () => { IMG.set(url, out); resolve(url); };
        out.onerror = reject;
        out.src = url;
      } catch (e) { reject(e); }
    };
    img.onerror = () => reject(new Error('svg'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
  });
}

/** Desenează un spec (al tău sau al unui prieten). Spec invalid -> null (rămâne emoji-ul). */
export function render(spec) {
  const k = keyOf(spec);
  if (!spec || !k) return Promise.resolve(null);
  if (done.has(k)) return Promise.resolve(done.get(k));
  if (!busy.has(k)) {
    busy.set(k, (async () => {
      try {
        const [{ portrait }, { portable }, { OPTION_BY_ID }] = await load();
        const clean = portable(spec);
        const prefix = 'm' + Math.abs([...k].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7)).toString(36);
        const svg = portrait(clean, prefix, true);
        const [face, figure] = await Promise.all([raster(svg, FACE_BOX, 160, 160), raster(svg, FIG_BOX, 280, 314)]);
        // corpul omulețului 3D: pielea și culoarea din avatar
        const skin = OPTION_BY_ID.skin.get(clean.skinToneId)?.hex ?? null;
        const r = { face, figure, spec: clean, skin, body: clean.accentColor ?? null };
        done.set(k, r);
        return r;
      } catch (e) {
        console.warn('[avatar] nu pot desena avatarul', e?.message ?? e);
        return null;
      } finally { busy.delete(k); }
    })());
  }
  return busy.get(k);
}

/** Pune pozele pe avatarul nostru (sincron dacă sunt gata; altfel le desenează și cheamă onReady). */
export function apply(avatar, spec, onReady) {
  if (!spec) { delete avatar.mspec; avatar.portraitUrl = null; avatar.figureUrl = null; avatar.skinHex = null; avatar.bodyColor = null; return avatar; }
  avatar.mspec = spec;
  const r = cached(spec);
  const put = (x) => { avatar.portraitUrl = x.face; avatar.figureUrl = x.figure; avatar.skinHex = x.skin; avatar.bodyColor = x.body; };
  if (r) put(r);
  else render(spec).then((x) => { if (x && avatar.mspec === spec) { put(x); onReady?.(); } });
  return avatar;
}

/** HTML pentru o bulă rotundă: poza avatarului sau emoji-ul. */
export function faceHtml(avatar, fallback = '🙂') {
  return avatar?.portraitUrl ? `<img class="av-face" src="${avatar.portraitUrl}" alt="">` : (avatar?.emoji || fallback);
}

/**
 * Cine nu și-a făcut încă avatarul primește unul generat din id (același pe toate telefoanele),
 * ca pe hartă să fie toți oameni-avatar, nu cuburi. Își poate face oricând unul al lui în Avatar Mode.
 */
const HAIR_COLORS = ['#2C2540', '#5A3825', '#C58C4B', '#F2D16B', '#E8E8E8', '#FF4FA3', '#6EC6FF', '#A04DFF', '#1B1B1B'];
export async function autoSpec(seed, color) {
  const [, , { OPTIONS, DEFAULT_SPEC }] = await load();
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const pick = (arr, salt) => arr[((Math.imul(h ^ (salt * 0x9e3779b1), 0x85ebca6b) >>> 0) >>> 3) % arr.length];
  const ids = (k) => OPTIONS[k].map((x) => x.id);
  const female = (h & 1) === 1;
  return {
    ...DEFAULT_SPEC,
    nickname: 'Festivalier',
    gender: female ? 'female' : 'male',
    variant: female ? 'LYRA' : 'ATLAS',
    skinToneId: pick(ids('skin').slice(0, 4), 3),
    eyeColorId: pick(ids('eyes'), 5),
    hairId: pick(ids('hair').filter((x) => x !== 'hair-none'), 7),
    hairColor: pick(HAIR_COLORS, 9),
    outfitId: pick(['outfit-hoodie', 'outfit-raver', 'outfit-techwear'], 11),
    faceShapeId: pick(ids('face'), 13),
    expressionId: 'expr-smile',
    accentColor: /^#[0-9a-f]{6}$/i.test(color ?? '') ? color.toUpperCase() : '#FF4FA3',
    accessoryIds: [],
  };
}
