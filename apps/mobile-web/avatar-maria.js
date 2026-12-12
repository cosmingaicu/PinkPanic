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
