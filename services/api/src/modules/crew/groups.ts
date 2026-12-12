/**
 * 👥 Gașcă REALĂ: telefoanele intră cu un cod (PINK-XXXX) și își văd pozițiile între ele.
 * Salvat în baza Anei (db.collection('crews')) când există; altfel în memorie (teste / dev:eve).
 * Confidențialitate: poziția unui membru e trimisă DOAR membrilor aceleiași gășci (GET cu cod),
 * evenimentul WS `crew.updated` conține doar codul + versiunea, fără coordonate.
 */
import type { RoutingStore } from '../routing/store';

export type MemberStatus = 'sharing_on' | 'sharing_off' | 'stale' | 'offline';
export interface CrewMemberLive {
  id: string;
  name: string;
  emoji: string;
  color: string;
  nodeId?: string;
  x?: number;
  y?: number;
  sharing: boolean; // false = 👻 mod fantomă: ceilalți nu-i văd poziția
  energy?: number;
  battery?: number; // 0-100, doar unde browserul o poate citi (nu pe iPhone)
  charging?: boolean;
  batteryManual?: boolean; // iPhone: procentul spus de om (Safari nu dă bateria)
  batteryAgeMin?: number;
  avatarSpec?: Record<string, unknown>; // avatarul din Avatar Mode (Maria), desenat pe telefon
  lastSeen: number;
}
export interface CrewPact { nodeId: string; time: string; setAt: number; by: string }
export interface CrewGroup {
  code: string;
  name: string;
  createdAt: number;
  version: number;
  members: Record<string, CrewMemberLive>;
  owner?: string; // cine a creat gașca: poate scoate oameni din ea
  pact?: CrewPact;
  beacons?: Record<string, CrewBeacon>;
}
export interface CrewBeacon { from: string; to: string | string[] | null; at: number; found?: boolean }
export const BEACON_TTL_MS = 10 * 60_000;

export interface CollectionLike<T> {
  get(id: string): T | undefined;
  set(id: string, v: T): void;
}

export const STALE_MS = 30_000; // telefonul trimite un „sunt aici” la ~10 s; 30 s de tăcere = fără semnal
export const OFFLINE_MS = 10 * 60_000;
export const MAX_MEMBERS = 30;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // fără 0/O, 1/I/L

export class CrewGroups {
  private mem = new Map<string, CrewGroup>();
  constructor(private readonly routing: RoutingStore, private readonly col?: CollectionLike<CrewGroup>, private readonly rnd = Math.random) {}

  private load(code: string) {
    return this.col ? this.col.get(code) : this.mem.get(code);
  }
  private save(g: CrewGroup) {
    g.version++;
    if (this.col) this.col.set(g.code, g);
    else this.mem.set(g.code, g);
    return g;
  }

  create(name: unknown, member: unknown, now = Date.now()) {
    const m = this.cleanMember(member, now);
    if (!m.ok) return m;
    let code = '';
    for (let i = 0; i < 20 && (!code || this.load(code)); i++) {
      code = 'PINK-' + Array.from({ length: 4 }, () => ALPHABET[Math.floor(this.rnd() * ALPHABET.length)]).join('');
    }
    const g: CrewGroup = { code, name: cleanText(name, 24) || 'Gașca mea', createdAt: now, version: 0, owner: m.member.id, members: { [m.member.id]: m.member } };
    return { ok: true as const, group: this.view(this.save(g), m.member.id, now) };
  }

  join(code: string, member: unknown, now = Date.now()) {
    const g = this.load(normCode(code));
    if (!g) return { ok: false as const, status: 404, error: 'Nu există gașcă cu acest cod' };
    const m = this.cleanMember(member, now);
    if (!m.ok) return m;
    if (!g.members[m.member.id] && Object.keys(g.members).length >= MAX_MEMBERS) return { ok: false as const, status: 409, error: 'Gașca e plină' };
    g.members[m.member.id] = { ...g.members[m.member.id], ...m.member };
    return { ok: true as const, group: this.view(this.save(g), m.member.id, now) };
  }

  update(code: string, memberId: string, body: unknown, now = Date.now()) {
    const g = this.load(normCode(code));
    if (!g) return { ok: false as const, status: 404, error: 'Nu există gașcă cu acest cod' };
    const cur = g.members[memberId];
    if (!cur) return { ok: false as const, status: 403, error: 'Nu ești în această gașcă' };
    const m = this.cleanMember({ ...cur, ...(body as object), id: memberId }, now);
    if (!m.ok) return m;
    g.members[memberId] = m.member;
    return { ok: true as const, group: this.view(this.save(g), memberId, now) };
  }

  /** Ieși singur din gașcă (by = tu) sau, dacă ai creat-o, scoți pe cineva (by = tu, memberId = el). */
  leave(code: string, memberId: string, by: string = memberId) {
    const g = this.load(normCode(code));
    if (!g?.members[memberId]) return { ok: false as const, status: 404, error: 'Nu e în gașcă' };
    if (by !== memberId && (!g.owner || g.owner !== by)) return { ok: false as const, status: 403, error: 'Doar cine a creat gașca poate scoate oameni' };
    delete g.members[memberId];
    if (g.beacons) delete g.beacons[memberId];
    if (g.owner === memberId) g.owner = Object.keys(g.members)[0]; // șeful a plecat -> următorul preia gașca
    this.save(g);
    return { ok: true as const, kicked: by !== memberId };
  }

  setPact(code: string, memberId: string, body: unknown, now = Date.now()) {
    const g = this.load(normCode(code));
    if (!g) return { ok: false as const, status: 404, error: 'Nu există gașcă cu acest cod' };
    if (!g.members[memberId]) return { ok: false as const, status: 403, error: 'Nu ești în această gașcă' };
    const b = (body ?? {}) as Record<string, unknown>;
    if (b.nodeId === null) delete g.pact;
    else {
      if (typeof b.nodeId !== 'string' || !this.routing.hasNode(b.nodeId)) return { ok: false as const, status: 400, error: 'loc necunoscut' };
      if (typeof b.time !== 'string' || !/^\d{2}:\d{2}$/.test(b.time)) return { ok: false as const, status: 400, error: 'ora: HH:MM' };
      g.pact = { nodeId: b.nodeId, time: b.time, setAt: now, by: memberId };
    }
    return { ok: true as const, group: this.view(this.save(g), memberId, now) };
  }

  /** 🔦 lanterna: `to` = pe cine cauți (null = oprită). Telefonul prietenului clipește în același cod. */
  setBeacon(code: string, memberId: string, body: unknown, now = Date.now()) {
    const g = this.load(normCode(code));
    if (!g) return { ok: false as const, status: 404, error: 'Nu există gașcă cu acest cod' };
    if (!g.members[memberId]) return { ok: false as const, status: 403, error: 'Nu ești în această gașcă' };
    const b = (body ?? {}) as Record<string, unknown>;
    // 🔦 un prieten (string) sau mai mulți (listă) -> toți văd același cod de culori
    const raw = typeof b.to === 'string' ? [b.to] : Array.isArray(b.to) ? b.to.filter((x): x is string => typeof x === 'string') : [];
    const list = [...new Set(raw)].filter((x) => x !== memberId).slice(0, 12);
    if (list.some((x) => !g.members[x])) return { ok: false as const, status: 400, error: 'prietenul nu e în gașcă' };
    const to = list.length === 0 ? null : list.length === 1 && typeof b.to === 'string' ? list[0] : list;
    g.beacons ??= {};
    g.beacons[memberId] = { from: memberId, to, at: now, ...(b.found === true ? { found: true } : {}) };
    return { ok: true as const, group: this.view(this.save(g), memberId, now) };
  }

  get(code: string, memberId: string, now = Date.now()) {
    const g = this.load(normCode(code));
    if (!g) return { ok: false as const, status: 404, error: 'Nu există gașcă cu acest cod' };
    if (!g.members[memberId]) return { ok: false as const, status: 403, error: 'Nu ești în această gașcă' };
    return { ok: true as const, group: this.view(g, memberId, now) };
  }

  /** Ce vede un membru: statusul calculat din lastSeen; fără poziție pentru cei în mod fantomă. */
  view(g: CrewGroup, _viewer: string, now: number) {
    const members = Object.values(g.members).map((m) => {
      const age = now - m.lastSeen;
      const status: MemberStatus = !m.sharing ? 'sharing_off' : age > OFFLINE_MS ? 'offline' : age > STALE_MS ? 'stale' : 'sharing_on';
      const base = { id: m.id, name: m.name, emoji: m.emoji, color: m.color, status, seenMin: Math.floor(age / 60_000), seenSec: Math.floor(age / 1000), battery: m.battery ?? null, charging: m.charging ?? false, batteryManual: m.batteryManual ?? false, batteryAgeMin: m.batteryAgeMin ?? null, avatarSpec: m.avatarSpec ?? null };
      return m.sharing && status !== 'offline' ? { ...base, nodeId: m.nodeId, x: m.x, y: m.y, energy: m.energy } : base;
    });
    // doar lanternele care te privesc (tu cauți / ești căutat / tocmai s-a oprit una a ta), cele recente
    const beacons = Object.values(g.beacons ?? {}).filter((b) => now - b.at < BEACON_TTL_MS && (b.from === _viewer || b.to === _viewer || b.to === null || (Array.isArray(b.to) && b.to.includes(_viewer))));
    return { code: g.code, name: g.name, version: g.version, owner: g.owner ?? null, members, pact: g.pact ?? null, beacons };
  }

  private cleanMember(raw: unknown, now: number) {
    const b = (raw ?? {}) as Record<string, unknown>;
    const id = typeof b.id === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(b.id) ? b.id : null;
    if (!id) return { ok: false as const, status: 400, error: 'id: 6-64 caractere (litere, cifre, - _)' };
    const name = cleanText(b.name, 20);
    if (!name) return { ok: false as const, status: 400, error: 'nume obligatoriu (max 20)' };
    const nodeId = typeof b.nodeId === 'string' && this.routing.hasNode(b.nodeId) ? b.nodeId : undefined;
    const xy = typeof b.x === 'number' && typeof b.y === 'number' && b.x >= 0 && b.x <= 100 && b.y >= 0 && b.y <= 100;
    const member: CrewMemberLive = {
      id,
      name,
      emoji: cleanText(b.emoji, 8) || '🙂',
      color: typeof b.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(b.color) ? b.color : '#ff4fa3',
      ...(nodeId ? { nodeId } : {}),
      ...(xy ? { x: b.x as number, y: b.y as number } : {}),
      sharing: b.sharing !== false,
      ...(typeof b.energy === 'number' && b.energy >= 0 && b.energy <= 100 ? { energy: Math.round(b.energy) } : {}),
      ...(typeof b.battery === 'number' && b.battery >= 0 && b.battery <= 100 ? { battery: Math.round(b.battery) } : {}),
      ...(typeof b.charging === 'boolean' ? { charging: b.charging } : {}),
      ...(typeof b.batteryManual === 'boolean' ? { batteryManual: b.batteryManual } : {}),
      ...(typeof b.batteryAgeMin === 'number' && b.batteryAgeMin >= 0 && b.batteryAgeMin < 1440 ? { batteryAgeMin: Math.round(b.batteryAgeMin) } : {}),
      ...(cleanSpec(b.avatarSpec) ? { avatarSpec: cleanSpec(b.avatarSpec) } : {}),
      lastSeen: now,
    };
    return { ok: true as const, member };
  }
}

/** Spec-ul de avatar: doar obiect JSON mic (<4 KB), fără „<>”; telefonul îl validează iar cu portable() al Mariei. */
export function cleanSpec(v: unknown): Record<string, unknown> | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  try {
    const json = JSON.stringify(v);
    if (json.length > 4000 || /[<>]/.test(json)) return undefined;
    return JSON.parse(json);
  } catch { return undefined; }
}

function cleanText(v: unknown, max: number) {
  return typeof v === 'string' ? v.replace(/[<>]/g, '').trim().slice(0, max) : '';
}
function normCode(c: string) {
  const s = String(c ?? '').toUpperCase().replace(/\s/g, '');
  return s.startsWith('PINK-') ? s : 'PINK-' + s.replace(/^PINK/, '');
}
