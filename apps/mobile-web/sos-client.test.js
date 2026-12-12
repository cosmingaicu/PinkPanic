import { describe, it, expect, vi } from 'vitest';
import { validateSos, buildSosRequest, createSosClient, SosError } from './sos-client.js';

const form = { category: 'medical', nodeId: 'info', message: '  prietena mea a leșinat ', contactOk: true };
const json = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

describe('SOS mobil · formular', () => {
  it('validare: categorie + locație obligatorii, mesaj max 280', () => {
    expect(validateSos({})).toHaveProperty('category');
    expect(validateSos({ category: 'medical' })).toHaveProperty('location');
    expect(validateSos({ ...form, message: 'x'.repeat(281) })).toHaveProperty('message');
    expect(validateSos(form)).toEqual({});
    expect(validateSos({ category: 'lost', x: 10, y: 20 })).toEqual({});
  });

  it('buildSosRequest: clientRequestId, mesaj curățat, simulated:true', () => {
    const r = buildSosRequest(form, { uuid: () => 'abc' });
    expect(r).toMatchObject({
      clientRequestId: 'sos-abc', category: 'medical', message: 'prietena mea a leșinat',
      location: { nodeId: 'info' }, contactOk: true, simulated: true,
    });
  });
});

describe('SOS mobil · trimitere', () => {
  const req = buildSosRequest(form, { uuid: () => 'r1' });

  it('API-ul lui Cosmin răspunde 201 -> mode api + idempotency-key în header', async () => {
    const fetchFn = vi.fn(async () => json(201, { id: 'sos-77', status: 'new', category: 'medical', createdAt: 'x' }));
    const out = await createSosClient({ fetchFn }).send(req);
    expect(out.mode).toBe('api');
    expect(out.record.id).toBe('sos-77');
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('/api/sos');
    expect(init.headers['idempotency-key']).toBe('sos-r1');
    expect(JSON.parse(init.body).category).toBe('medical');
  });

  it('endpoint lipsă (404) -> MOD DEMO, marcat mock', async () => {
    const out = await createSosClient({ fetchFn: async () => json(404, {}) }).send(req);
    expect(out.mode).toBe('mock');
    expect(out.record.id).toBe('mock-sos-r1');
    expect(out.why).toMatch(/404/);
  });

  it('fără rețea -> eroare explicită, NU mock', async () => {
    const client = createSosClient({ fetchFn: async () => { throw new TypeError('Failed to fetch'); } });
    await expect(client.send(req)).rejects.toMatchObject({ kind: 'network' });
  });

  it('400 -> eroare de validare; 409 cu id -> SOS deja creat; 500 -> eroare server', async () => {
    await expect(createSosClient({ fetchFn: async () => json(400, { error: 'categorie invalidă' }) }).send(req))
      .rejects.toBeInstanceOf(SosError);
    const dup = await createSosClient({ fetchFn: async () => json(409, { id: 'sos-77', status: 'acknowledged' }) }).send(req);
    expect(dup).toMatchObject({ mode: 'api', record: { id: 'sos-77' } });
    await expect(createSosClient({ fetchFn: async () => json(500, {}) }).send(req)).rejects.toMatchObject({ kind: 'server' });
  });
});

describe('SOS mobil · status', () => {
  it('mock: timeline simulat new -> acknowledged -> assigned', () => {
    const timers = [];
    const client = createSosClient({ setTimeoutFn: (f, ms) => timers.push({ f, ms }) });
    const seen = [];
    client.watch({ mode: 'mock', record: { id: 'mock-1', status: 'new' } }, (r) => seen.push(r.status));
    timers.sort((a, b) => a.ms - b.ms).forEach((t) => t.f());
    expect(seen).toEqual(['acknowledged', 'assigned']);
  });

  it('api + WebSocket: aplică doar sos.updated pentru SOS-ul meu, deduplicat după eventId', () => {
    let ws;
    class FakeWS { constructor() { ws = this; } close() {} }
    const seen = [];
    createSosClient().watch({ mode: 'api', record: { id: 'sos-77', status: 'new' } }, (r) => seen.push(r.status), { wsUrl: 'ws://x', WebSocketCtor: FakeWS });
    const send = (evt) => ws.onmessage({ data: JSON.stringify(evt) });
    send({ type: 'route.published', eventId: 'a', payload: {} });
    send({ type: 'sos.updated', eventId: 'b', payload: { id: 'altul', status: 'resolved' } });
    send({ type: 'sos.updated', eventId: 'c', payload: { id: 'sos-77', status: 'acknowledged' } });
    send({ type: 'sos.updated', eventId: 'c', payload: { id: 'sos-77', status: 'acknowledged' } });
    send({ type: 'sos.updated', eventId: 'd', payload: { id: 'sos-77', status: 'assigned', assignedTeam: 'M2' } });
    expect(seen).toEqual(['acknowledged', 'assigned']);
  });

  it('api fără WebSocket: polling GET /api/sos/:id', async () => {
    let tick;
    const fetchFn = vi.fn(async () => json(200, { id: 'sos-77', status: 'assigned' }));
    const seen = [];
    createSosClient({ fetchFn }).watch({ mode: 'api', record: { id: 'sos-77', status: 'new' } }, (r) => seen.push(r.status), {
      setIntervalFn: (f) => { tick = f; return 1; }, clearIntervalFn: () => {},
    });
    await tick();
    expect(fetchFn).toHaveBeenCalledWith('/api/sos/sos-77', expect.objectContaining({ headers: expect.objectContaining({ authorization: expect.stringMatching(/^Bearer /) }) }));
    expect(seen).toEqual(['assigned']);
  });
});

import { checkSosAllowed, SOS_LIMITS, deviceId } from './sos-client.js';
import { positionAt as clientPos, missionLive } from './responders-layer.js';
import { positionAt as serverPos } from '../../services/api/src/modules/routing/responders';

describe('SOS mobil · anti-abuz', () => {
  const now = 10_000_000;
  it('permite primul SOS', () => {
    expect(checkSosAllowed([], null, now)).toEqual({ ok: true });
  });
  it('blochează al doilea SOS cât timp unul e activ', () => {
    expect(checkSosAllowed([], { record: { status: 'assigned' } }, now).reason).toBe('active');
    expect(checkSosAllowed([], { record: { status: 'resolved' } }, now).ok).toBe(true);
  });
  it('maxim 3 în 15 minute', () => {
    const h = [{ at: now - 60_000 }, { at: now - 50_000 }, { at: now - 40_000 }];
    const r = checkSosAllowed(h, null, now);
    expect(r.reason).toBe('rate');
    expect(r.retryInSec).toBeGreaterThan(0);
    expect(checkSosAllowed(h, null, now + SOS_LIMITS.windowMs).ok).toBe(true);
  });
  it('pauză de 1 minut după anulare', () => {
    const h = [{ at: now - 20_000, cancelled: true, cancelledAt: now - 10_000 }];
    expect(checkSosAllowed(h, null, now)).toMatchObject({ ok: false, reason: 'cooldown', retryInSec: 50 });
    expect(checkSosAllowed(h, null, now + 51_000).ok).toBe(true);
  });
  it('deviceId e stabil', () => {
    const mem = new Map();
    const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    expect(deviceId(storage, () => 'x')).toBe('dev-x');
    expect(deviceId(storage, () => 'y')).toBe('dev-x');
  });
});

describe('Strat echipaje · aceeași poziție ca serverul', () => {
  const wps = [{ x: 18, y: 84, at: 0 }, { x: 50, y: 94, at: 95 }, { x: 82, y: 86, at: 205 }];
  it('positionAt client == server', () => {
    for (const d of [0, 10, 94.9, 95, 150, 205, 300]) expect(clientPos(wps, d)).toEqual(serverPos(wps, d));
  });
  it('missionLive: ETA și traseul rămas', () => {
    const m = { legStartedAt: new Date(0).toISOString(), speed: 5, waypoints: wps };
    const live = missionLive(m, 20_000); // 100 m parcurși
    expect(live.remainingMeters).toBe(105);
    expect(live.etaSeconds).toBe(21);
    expect(live.rest).toHaveLength(2);
  });
});

describe('safeUuid (http pe IP local, fără crypto.randomUUID)', () => {
  it('generează un UUID v4 valid și când randomUUID lipsește', async () => {
    const { safeUuid } = await import('./sos-client.js');
    const orig = globalThis.crypto.randomUUID;
    Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      const a = safeUuid(); const b = safeUuid();
      expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(a).not.toBe(b);
    } finally {
      Object.defineProperty(globalThis.crypto, 'randomUUID', { value: orig, configurable: true });
    }
  });
});
