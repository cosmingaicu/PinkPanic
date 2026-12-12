import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createDevApp } from '../routing/dev-server';
import { RoutingStore } from '../routing/store';
import { CrewGroups, STALE_MS, OFFLINE_MS, type CrewGroup } from './groups';

const eve = { id: 'phone-eve-01', name: 'Eve', emoji: '🦄', color: '#ff4fa3', nodeId: 'gate' };
const ana = { id: 'phone-ana-02', name: 'Ana', emoji: '🦊', color: '#36a0ff', nodeId: 'food' };
const T0 = 1_800_000_000_000;

describe('👥 gașcă reală (cod + poziții)', () => {
  it('creezi gașca -> cod PINK-XXXX; prietenul intră cu codul (și scris mic) și vă vedeți', () => {
    const g = new CrewGroups(new RoutingStore());
    const c = g.create('Pink Panic', eve, T0);
    expect(c.ok && c.group.code).toMatch(/^PINK-[A-Z2-9]{4}$/);
    const code = c.ok ? c.group.code : '';
    const j = g.join(code.toLowerCase().replace('pink-', ''), ana, T0);
    expect(j.ok && j.group.members.map((m) => m.name).sort()).toEqual(['Ana', 'Eve']);
    const v = g.get(code, eve.id, T0);
    expect(v.ok && v.group.members.find((m) => m.id === ana.id)).toMatchObject({ nodeId: 'food', status: 'sharing_on' });
  });

  it('doar membrii văd pozițiile; codul greșit -> 404', () => {
    const g = new CrewGroups(new RoutingStore());
    const c = g.create('X', eve, T0);
    const code = c.ok ? c.group.code : '';
    expect(g.get(code, 'phone-strain-99', T0)).toMatchObject({ ok: false, status: 403 });
    expect(g.join('PINK-ZZZZ', ana, T0)).toMatchObject({ ok: false, status: 404 });
  });

  it('mod fantomă ascunde poziția; fără semnal -> „veche” apoi offline', () => {
    const g = new CrewGroups(new RoutingStore());
    const c = g.create('X', eve, T0);
    const code = c.ok ? c.group.code : '';
    g.join(code, ana, T0);
    g.update(code, ana.id, { sharing: false }, T0 + 1000);
    let v = g.get(code, eve.id, T0 + 2000);
    const a = v.ok ? v.group.members.find((m) => m.id === ana.id)! : null;
    expect(a).toMatchObject({ status: 'sharing_off' });
    expect(a && 'nodeId' in a).toBe(false);
    v = g.get(code, ana.id, T0 + STALE_MS + 5000);
    expect(v.ok && v.group.members.find((m) => m.id === eve.id)!.status).toBe('stale');
    v = g.get(code, ana.id, T0 + OFFLINE_MS + 5000);
    const e = v.ok ? v.group.members.find((m) => m.id === eve.id)! : null;
    expect(e).toMatchObject({ status: 'offline' });
    expect(e && 'nodeId' in e).toBe(false);
  });

  it('pactul se salvează pentru toată gașca; se folosește baza de date dacă există', () => {
    const saved = new Map<string, CrewGroup>();
    const g = new CrewGroups(new RoutingStore(), { get: (k) => saved.get(k), set: (k, v) => saved.set(k, structuredClone(v)) });
    const c = g.create('X', eve, T0);
    const code = c.ok ? c.group.code : '';
    expect(g.setPact(code, eve.id, { nodeId: 'nu-exista', time: '22:00' }, T0)).toMatchObject({ ok: false, status: 400 });
    expect(g.setPact(code, eve.id, { nodeId: 'bar', time: '22:30' }, T0)).toMatchObject({ ok: true });
    expect(saved.get(code)!.pact).toMatchObject({ nodeId: 'bar', time: '22:30', by: eve.id });
  });

  it('API: create -> join -> PUT poziție -> GET; eveniment crew.updated fără coordonate', async () => {
    const { app, events } = createDevApp(new RoutingStore());
    const c = await request(app).post('/api/crew/groups').send({ name: 'Pink', member: eve }).expect(201);
    const code = c.body.code;
    await request(app).post(`/api/crew/groups/${code}/join`).send({ member: ana }).expect(200);
    await request(app).put(`/api/crew/groups/${code}/members/${ana.id}`).send({ nodeId: 'bar', x: 60, y: 50 }).expect(200);
    await request(app).put(`/api/crew/groups/${code}/members/${ana.id}`).send({ nodeId: 'bar' }).expect(429);
    const g = await request(app).get(`/api/crew/groups/${code}?me=${eve.id}`).expect(200);
    expect(g.body.members.find((m: { id: string }) => m.id === ana.id)).toMatchObject({ nodeId: 'bar', x: 60, y: 50 });
    const evt = events.filter((e) => e.type === 'crew.updated').at(-1)!;
    expect(JSON.stringify(evt.payload)).not.toMatch(/"x"|nodeId/);
    await request(app).delete(`/api/crew/groups/${code}/members/${ana.id}`).expect(204);
  });
});

describe('🔦 lanterna sincronizată', () => {
  it('Eve o caută pe Ana -> Ana vede lanterna; oprită (găsite) -> dispare pentru Ana', () => {
    const g = new CrewGroups(new RoutingStore());
    const c = g.create('X', eve, T0);
    const code = c.ok ? c.group.code : '';
    g.join(code, ana, T0);
    expect(g.setBeacon(code, eve.id, { to: 'phone-strain-99' }, T0)).toMatchObject({ ok: false, status: 400 });
    g.setBeacon(code, eve.id, { to: ana.id }, T0);
    let v = g.get(code, ana.id, T0 + 1000);
    expect(v.ok && v.group.beacons).toEqual([{ from: eve.id, to: ana.id, at: T0 }]);
    g.setBeacon(code, eve.id, { to: null, found: true }, T0 + 5000);
    v = g.get(code, ana.id, T0 + 6000);
    expect(v.ok && v.group.beacons.filter((b) => b.to === ana.id)).toEqual([]);
    expect(v.ok && v.group.beacons.find((b) => b.from === eve.id)).toMatchObject({ to: null, found: true });
  });
  it('🔋 baterie reală: se trimite, se validează și apare la prieten; mod avion -> „stale” în ~30s', () => {
    const g = new CrewGroups(new RoutingStore());
    const c = g.create('X', eve, T0);
    const code = c.ok ? c.group.code : '';
    g.join(code, { ...ana, battery: 17, charging: false } as any, T0);
    let v = g.get(code, eve.id, T0 + 1000);
    expect(v.ok && v.group.members.find((m) => m.id === ana.id)).toMatchObject({ battery: 17, charging: false, status: 'sharing_on' });
    g.update(code, ana.id, { battery: 250 } as any, T0 + 2000);
    v = g.get(code, eve.id, T0 + 3000);
    expect(v.ok && v.group.members.find((m) => m.id === ana.id)!.battery).not.toBe(250);
    g.update(code, ana.id, { battery: 25, batteryManual: true, batteryAgeMin: 4 } as any, T0 + 2500);
    v = g.get(code, eve.id, T0 + 2600);
    expect(v.ok && v.group.members.find((m) => m.id === ana.id)).toMatchObject({ battery: 25, batteryManual: true, batteryAgeMin: 4 });
    expect(STALE_MS).toBeLessThanOrEqual(30_000);
    v = g.get(code, eve.id, T0 + 2000 + STALE_MS + 1000);
    expect(v.ok && v.group.members.find((m) => m.id === ana.id)!.status).toBe('stale');
  });
  it('🔦 lanternă de grup: Eve caută 2 prieteni deodată, amândoi o văd', () => {
    const g = new CrewGroups(new RoutingStore());
    const c = g.create('X', eve, T0);
    const code = c.ok ? c.group.code : '';
    const mir = { ...ana, id: 'phone-mir-03', name: 'Miruna' };
    const dan = { ...ana, id: 'phone-dan-04', name: 'Dan' };
    g.join(code, ana, T0); g.join(code, mir, T0); g.join(code, dan, T0);
    expect(g.setBeacon(code, eve.id, { to: [ana.id, mir.id, eve.id] }, T0 + 1000).ok).toBe(true);
    const seen = (who: string) => { const v = g.get(code, who, T0 + 2000); return v.ok ? v.group.beacons : []; };
    expect(seen(ana.id)).toHaveLength(1);
    expect(seen(mir.id)[0].to).toEqual([ana.id, mir.id]);
    expect(seen(dan.id)).toHaveLength(0);
    expect(g.setBeacon(code, eve.id, { to: ['phone-strain'] }, T0).ok).toBe(false);
  });
  it('🚪 cine a creat gașca poate scoate oameni; ceilalți pot doar să iasă singuri', () => {
    const g = new CrewGroups(new RoutingStore());
    const c = g.create('X', eve, T0);
    const code = c.ok ? c.group.code : '';
    const mir = { ...ana, id: 'phone-mir-03', name: 'Miruna' };
    g.join(code, ana, T0); g.join(code, mir, T0);
    expect(c.ok && c.group.owner).toBe(eve.id);
    expect(g.leave(code, mir.id, ana.id)).toMatchObject({ ok: false, status: 403 }); // Ana nu e șefă
    expect(g.leave(code, mir.id, eve.id)).toMatchObject({ ok: true, kicked: true });
    expect(g.get(code, mir.id, T0)).toMatchObject({ ok: false, status: 403 });
    expect(g.leave(code, eve.id)).toMatchObject({ ok: true, kicked: false }); // Eve iese -> Ana preia
    const v = g.get(code, ana.id, T0);
    expect(v.ok && v.group.owner).toBe(ana.id);
  });
});

describe('🧑‍🎤 avatarul din Avatar Mode în gașcă', () => {
  it('spec-ul mic ajunge la prieteni; cel prea mare sau cu „<” e ignorat', async () => {
    const { cleanSpec } = await import('./groups');
    const g = new CrewGroups(new RoutingStore());
    const spec = { schemaVersion: 2, hairId: 'hair-short', accentColor: '#32F313', accessoryIds: [] };
    const c = g.create('X', { ...eve, avatarSpec: spec } as typeof eve, T0);
    const code = c.ok ? c.group.code : '';
    g.join(code, ana, T0);
    const v = g.get(code, ana.id, T0);
    expect(v.ok && v.group.members.find((m) => m.id === eve.id)?.avatarSpec).toEqual(spec);
    // heartbeat fără spec nu îl șterge (update păstrează ce era)
    g.update(code, eve.id, { nodeId: 'food' }, T0 + 1000);
    const v2 = g.get(code, ana.id, T0 + 1000);
    expect(v2.ok && v2.group.members.find((m) => m.id === eve.id)?.avatarSpec).toEqual(spec);
    expect(cleanSpec({ x: 'a'.repeat(5000) })).toBeUndefined();
    expect(cleanSpec({ x: '<script>' })).toBeUndefined();
    expect(cleanSpec([1, 2])).toBeUndefined();
  });
});
