import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { CollectionLike } from './groups';
import { cleanSpec } from './groups';

/**
 * 🔐 Cont simplu cu email + PIN (fără parole, fără email trimis): ca să nu-ți pierzi gașca, numele și
 * avatarul când schimbi telefonul / tab-ul incognito. PIN-ul se păstrează doar ca hash scrypt cu sare.
 * NOTĂ: e identitatea participantului pentru demo; Ana o poate muta oricând în autentificarea centrală.
 */
export interface Account {
  email: string;
  salt: string;
  pinHash: string;
  crewId: string;
  profile: { name?: string; emoji?: string; color?: string; avatarSpec?: Record<string, unknown> };
  crewCode: string | null;
  places?: Record<string, string>; // 📌 Locurile mele: cort / mașină -> id-ul locului de pe hartă
  tokens: string[];
  createdAt: number;
  fails?: { n: number; at: number };
  verified?: boolean; // conturile vechi (fără câmp) contează ca verificate
  verify?: { hash: string; exp: number; tries: number; sentAt: number; purpose?: 'signup' | 'reset' };
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;
const PIN_RE = /^.{4,64}$/; // parolă (sau PIN-ul vechi de 4 cifre)
const NEW_PASS_RE = /^.{6,64}$/;
const secretOf = (b: Record<string, unknown>) => (typeof b.password === 'string' ? b.password : typeof b.pin === 'string' ? b.pin : '').trim();
const MAX_FAILS = 5, LOCK_MS = 10 * 60_000;

const hash = (pin: string, salt: string) => scryptSync(pin, salt, 32).toString('hex');
const cleanProfile = (p: unknown) => {
  const o = (p ?? {}) as Record<string, unknown>;
  const s = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : undefined);
  const color = s(o.color, 9);
  return { name: s(o.name, 20) || undefined, emoji: s(o.emoji, 8) || undefined, color: color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : undefined, avatarSpec: cleanSpec(o.avatarSpec) };
};
export const VERIFY_TTL_MS = 15 * 60_000;
const newCode = () => String(100000 + (randomBytes(4).readUInt32BE(0) % 900000));
const PLACE_KEYS = new Set(['tent', 'car']);
const cleanPlaces = (p: unknown) => {
  const out: Record<string, string> = {};
  if (p && typeof p === 'object') for (const [k, v] of Object.entries(p)) if (PLACE_KEYS.has(k) && typeof v === 'string' && /^[a-z0-9-]{1,40}$/i.test(v)) out[k] = v;
  return out;
};
const view = (a: Account, token: string) => ({ email: a.email, crewId: a.crewId, profile: a.profile, crewCode: a.crewCode, places: a.places ?? {}, token });

interface Pending { acc: Account; codeHash: string; exp: number; tries: number; sentAt: number }

export class Accounts {
  private mem = new Map<string, Account>();
  /** conturi noi care așteaptă confirmarea pe email: intră în baza de date abia după confirmare */
  private pending = new Map<string, Pending>();
  private byToken = new Map<string, string>();
  /** requireCode=false: contul se face direct (fără cod pe email). Implicit: cod doar când există server de mail. */
  constructor(private readonly col?: CollectionLike<Account>, private readonly requireCode = true) {}
  private load(email: string) { return this.col ? this.col.get(email) : this.mem.get(email); }
  private save(a: Account) { if (this.col) this.col.set(a.email, a); else this.mem.set(a.email, a); a.tokens.forEach((t) => this.byToken.set(t, a.email)); return a; }

  /** Intră sau își face cont (prima dată). deviceCrewId = id-ul telefonului de acum (îl păstrăm pentru cont nou). */
  login(body: unknown, now = Date.now()) {
    const b = (body ?? {}) as Record<string, unknown>;
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const pin = secretOf(b);
    if (!EMAIL_RE.test(email)) return { ok: false as const, status: 400, error: 'Email invalid' };
    if (!PIN_RE.test(pin)) return { ok: false as const, status: 400, error: 'Parola are minim 6 caractere' };
    const token = randomBytes(18).toString('hex');
    const a = this.load(email);
    if (!a) {
      // cont care așteaptă confirmarea: parola trebuie să fie aceeași; codul se retrimite doar la cerere
      const p = this.pending.get(email);
      if (p && now < p.exp) {
        if (!timingSafeEqual(Buffer.from(hash(pin, p.acc.salt), 'hex'), Buffer.from(p.acc.pinHash, 'hex'))) return { ok: false as const, status: 401, error: 'Parolă greșită pentru acest email' };
        const resend = b.poll !== true && now - p.sentAt > 30_000;
        const code = resend ? this.newPendingCode(p, now) : null;
        return { ok: true as const, created: true, needsVerify: true as const, email, code };
      }
      if (!NEW_PASS_RE.test(pin)) return { ok: false as const, status: 400, error: 'Alege o parolă de minim 6 caractere' };
      const salt = randomBytes(12).toString('hex');
      const deviceId = typeof b.deviceCrewId === 'string' && /^crew-[0-9a-f]{6,40}$/.test(b.deviceCrewId) ? b.deviceCrewId : 'crew-' + randomBytes(9).toString('hex');
      const crewCode = typeof b.crewCode === 'string' && /^PINK-[A-Z0-9]{4}$/.test(b.crewCode) ? b.crewCode : null;
      const acc: Account = { email, salt, pinHash: hash(pin, salt), crewId: deviceId, profile: cleanProfile(b.profile), crewCode, tokens: [], createdAt: now, verified: true };
      if (!this.requireCode) {
        acc.tokens = [token];
        return { ok: true as const, created: true, account: view(this.save(acc), token) };
      }
      const pend: Pending = { acc, codeHash: '', exp: 0, tries: 0, sentAt: 0 };
      const code = this.newPendingCode(pend, now);
      this.pending.set(email, pend);
      return { ok: true as const, created: true, needsVerify: true as const, email, code };
    }
    if (a.fails && a.fails.n >= MAX_FAILS && now - a.fails.at < LOCK_MS) return { ok: false as const, status: 429, error: 'Prea multe încercări. Mai încearcă peste 10 minute.' };
    const good = timingSafeEqual(Buffer.from(hash(pin, a.salt), 'hex'), Buffer.from(a.pinHash, 'hex'));
    if (!good) {
      a.fails = { n: (a.fails && now - a.fails.at < LOCK_MS ? a.fails.n : 0) + 1, at: now };
      this.save(a);
      return { ok: false as const, status: 401, error: 'Parolă greșită pentru acest email' };
    }
    a.fails = undefined;
    if (a.verified === false) {
      // contul nu e confirmat încă: retrimitem codul (cel mult o dată la 30 s)
      const code = a.verify && now - a.verify.sentAt < 30_000 ? null : this.startVerify(a, now);
      this.save(a);
      return { ok: true as const, created: false, needsVerify: true as const, email, code };
    }
    a.tokens = [...a.tokens, token].slice(-10); // max 10 telefoane/tab-uri conectate
    return { ok: true as const, created: false, account: view(this.save(a), token) };
  }

  private newPendingCode(p: Pending, now: number) {
    const code = newCode();
    Object.assign(p, { codeHash: hash(code, p.acc.salt + ':v'), exp: now + VERIFY_TTL_MS, tries: 0, sentAt: now });
    return code;
  }

  private startVerify(a: Account, now: number, purpose: 'signup' | 'reset' = 'signup') {
    const code = newCode();
    const salt = a.salt;
    a.verify = { hash: hash(code, salt + ':v'), exp: now + VERIFY_TTL_MS, tries: 0, sentAt: now, purpose };
    return code;
  }

  /** „Am uitat PIN-ul”: trimitem un cod pe email (răspunsul nu spune dacă emailul există). */
  forgot(body: unknown, now = Date.now()) {
    const b = (body ?? {}) as Record<string, unknown>;
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    if (!EMAIL_RE.test(email)) return { ok: false as const, status: 400, error: 'Email invalid' };
    const a = this.load(email);
    if (!a || (a.verify && now - a.verify.sentAt < 30_000)) return { ok: true as const, email, code: null };
    const code = this.startVerify(a, now, 'reset');
    this.save(a);
    return { ok: true as const, email, code };
  }

  /** PIN nou cu codul primit pe email (confirmă și emailul, dacă nu era). */
  reset(body: unknown, now = Date.now()) {
    const b = (body ?? {}) as Record<string, unknown>;
    const pin = secretOf(b);
    if (!NEW_PASS_RE.test(pin)) return { ok: false as const, status: 400, error: 'Parola nouă are minim 6 caractere' };
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const a = this.load(email);
    if (!a) return { ok: false as const, status: 401, error: 'Cod greșit' };
    const chk = this.checkCode(a, b.code, now);
    if (!chk.ok) return chk;
    const token = randomBytes(18).toString('hex');
    a.salt = randomBytes(12).toString('hex');
    a.pinHash = hash(pin, a.salt);
    a.verified = true;
    a.verify = undefined;
    a.fails = undefined;
    a.tokens = [token]; // celelalte telefoane trebuie să intre din nou cu PIN-ul nou
    return { ok: true as const, account: view(this.save(a), token) };
  }

  private checkCode(a: Account, raw: unknown, now: number) {
    const code = typeof raw === 'string' ? raw.replace(/\s/g, '') : '';
    const v = a.verify;
    if (!v || now > v.exp) return { ok: false as const, status: 410, error: 'Codul a expirat: cere altul' };
    if (v.tries >= 5) return { ok: false as const, status: 429, error: 'Prea multe coduri greșite: cere un cod nou' };
    if (!/^\d{6}$/.test(code) || !timingSafeEqual(Buffer.from(hash(code, a.salt + ':v'), 'hex'), Buffer.from(v.hash, 'hex'))) {
      v.tries++;
      this.save(a);
      return { ok: false as const, status: 401, error: 'Cod greșit' };
    }
    return { ok: true as const };
  }

  /** Confirmă emailul cu codul de 6 cifre primit pe mail (sau afișat în terminal în modul demo). */
  verify(body: unknown, now = Date.now()) {
    const b = (body ?? {}) as Record<string, unknown>;
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const code = typeof b.code === 'string' ? b.code.replace(/\s/g, '') : '';
    const p = this.pending.get(email);
    if (p && !this.load(email)) {
      if (now > p.exp) { this.pending.delete(email); return { ok: false as const, status: 410, error: 'Linkul a expirat: fă-ți contul din nou' }; }
      if (p.tries >= 5) return { ok: false as const, status: 429, error: 'Prea multe coduri greșite: cere un cod nou' };
      if (!/^\d{6}$/.test(code) || !timingSafeEqual(Buffer.from(hash(code, p.acc.salt + ':v'), 'hex'), Buffer.from(p.codeHash, 'hex'))) { p.tries++; return { ok: false as const, status: 401, error: 'Cod greșit' }; }
      const token = randomBytes(18).toString('hex');
      this.pending.delete(email);
      p.acc.tokens = [token];
      p.acc.createdAt = now;
      return { ok: true as const, account: view(this.save(p.acc), token) }; // ✅ abia acum intră în baza de date
    }
    const a = this.load(email);
    if (!a) return { ok: false as const, status: 404, error: 'Nu există cont cu acest email' };
    if (a.verified !== false) return { ok: false as const, status: 409, error: 'Contul e deja confirmat: intră cu PIN-ul' };
    const v = a.verify;
    if (!v || now > v.exp) return { ok: false as const, status: 410, error: 'Codul a expirat: apasă din nou „Intră” ca să primești altul' };
    if (v.tries >= 5) return { ok: false as const, status: 429, error: 'Prea multe coduri greșite: cere un cod nou' };
    if (!/^\d{6}$/.test(code) || !timingSafeEqual(Buffer.from(hash(code, a.salt + ':v'), 'hex'), Buffer.from(v.hash, 'hex'))) {
      v.tries++;
      this.save(a);
      return { ok: false as const, status: 401, error: 'Cod greșit' };
    }
    const token = randomBytes(18).toString('hex');
    a.verified = true;
    a.verify = undefined;
    a.tokens = [token];
    return { ok: true as const, account: view(this.save(a), token) };
  }

  /** Telefonul ține contul la zi: gașca curentă și profilul. */
  update(token: string, body: unknown) {
    const email = this.byToken.get(token) ?? this.findByToken(token);
    const a = email ? this.load(email) : undefined;
    if (!a || !a.tokens.includes(token)) return { ok: false as const, status: 401, error: 'Sesiune expirată: intră din nou' };
    const b = (body ?? {}) as Record<string, unknown>;
    if (b.crewCode === null || (typeof b.crewCode === 'string' && /^PINK-[A-Z0-9]{4}$/.test(b.crewCode))) a.crewCode = b.crewCode as string | null;
    if (b.places && typeof b.places === 'object') a.places = cleanPlaces(b.places);
    if (b.profile) a.profile = { ...a.profile, ...Object.fromEntries(Object.entries(cleanProfile(b.profile)).filter(([, v]) => v !== undefined)) };
    return { ok: true as const, account: view(this.save(a), token) };
  }

  /** Cine e logat cu tokenul ăsta (pentru 😇 îngeri). */
  whoami(token: string) {
    if (!token) return null;
    const email = this.byToken.get(token) ?? this.findByToken(token);
    const a = email ? this.load(email) : undefined;
    return a && a.tokens.includes(token) ? { email: a.email, name: a.profile?.name ?? null } : null;
  }

  /** Pentru organizatori: lista conturilor (fără PIN-uri, coduri sau tokenuri). */
  list() {
    const all = (this.col as unknown as { list?: () => Account[] })?.list?.() ?? [...this.mem.values()];
    return all
      .filter((a) => a?.email)
      .map((a) => ({ email: a.email, name: a.profile?.name ?? null, emoji: a.profile?.emoji ?? null, verified: a.verified !== false, crewCode: a.crewCode, places: Object.keys(a.places ?? {}), devices: a.tokens?.length ?? 0, createdAt: a.createdAt }))
      .sort((x, y) => y.createdAt - x.createdAt);
  }
  pendingCount(now = Date.now()) { return [...this.pending.values()].filter((p) => now < p.exp).length; }

  logout(token: string) {
    const email = this.byToken.get(token) ?? this.findByToken(token);
    const a = email ? this.load(email) : undefined;
    if (a) { a.tokens = a.tokens.filter((t) => t !== token); this.save(a); }
    this.byToken.delete(token);
  }

  private findByToken(token: string) {
    // după repornirea serverului harta token->email e goală: căutăm în colecție (dacă știe să listeze)
    const list = (this.col as unknown as { list?: () => Account[] })?.list?.() ?? [...this.mem.values()];
    const a = list.find((x) => x?.tokens?.includes(token));
    if (a) this.byToken.set(token, a.email);
    return a?.email;
  }
}
