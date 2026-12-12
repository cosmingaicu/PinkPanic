import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { RoutingStore } from './store';
import { ResponderStore, positionAt } from './responders';
import { createDevApp } from './dev-server';
import fixture from './__fixtures__/graph-v1.json';
import type { FestivalGraph } from '../../../../../packages/contracts/src/graph';
const G = fixture as FestivalGraph;

let t = 0;
let routing: RoutingStore;
let r: ResponderStore;
beforeEach(() => {
  t = 1_000_000;
  routing = new RoutingStore(G);
  r = new ResponderStore(routing, { now: () => t, speed: 5 });
});
const advance = (sec: number) => (t += sec * 1000);

describe('Echipaje SOS · motor', () => {
  it('trimite cel mai apropiat echipaj medical, pe drumul cel mai scurt', () => {
    const { mission } = r.dispatch({ sosId: 's1', category: 'medical', nodeId: 'bar' });
    expect(mission.teamId).toBe('med-1'); // medical (gate->bar) e mai aproape decât chill
    expect(mission.waypoints.map((w) => w.nodeId)).toEqual(['medical', 'gate', 'bar']);
    expect(mission.totalMeters).toBe(205);
    expect(mission.etaSeconds).toBe(41);
    expect(mission.status).toBe('en_route');
  });

  it('categoria alege tipul: security -> Securitate, lost -> Steward', () => {
    expect(r.dispatch({ sosId: 'a', category: 'security', nodeId: 'merch' }).mission.team.kind).toBe('security');
    expect(r.dispatch({ sosId: 'b', category: 'lost', nodeId: 'wc' }).mission.team.kind).toBe('steward');
  });

  it('se mișcă în timp și ajunge (on_scene)', () => {
    r.dispatch({ sosId: 's1', category: 'medical', nodeId: 'bar' });
    advance(10);
    const mid = r.get('s1')!;
    expect(mid.remainingMeters).toBe(155);
    expect(mid.position.x).not.toBe(18);
    advance(60);
    expect(r.get('s1')!.status).toBe('on_scene');
    expect(r.get('s1')!.position).toEqual({ x: 82, y: 86 });
  });

  it('pacientul se mută -> reroute din poziția curentă', () => {
    r.dispatch({ sosId: 's1', category: 'medical', nodeId: 'bar' });
    advance(10); // la jumătatea aleii medical-gate
    const before = r.get('s1')!.position;
    const mv = r.retarget('s1', 'info');
    expect(mv.reroutes).toBe(1);
    expect(mv.position).toEqual(before); // pornește exact de unde era
    expect(mv.waypoints.at(-1)!.nodeId).toBe('info');
    expect(mv.note).toMatch(/Info Point/);
  });

  it('operatorul închide o alee de pe traseu -> echipajul o ocolește', () => {
    r.dispatch({ sosId: 's1', category: 'medical', nodeId: 'bar' });
    advance(2);
    routing.publish({ closedEdges: ['e18'] }); // gate-bar
    const changed = r.checkClosures();
    expect(changed).toHaveLength(1);
    const mv = r.get('s1')!;
    expect(mv.waypoints.map((w) => w.edgeId)).not.toContain('e18');
    expect(mv.note).toMatch(/Ocolește/);
    expect(mv.waypoints.at(-1)!.nodeId).toBe('bar');
  });

  it('dispatch idempotent per sosId; 409 când nu e niciun echipaj liber', () => {
    const a = r.dispatch({ sosId: 's1', category: 'medical', nodeId: 'bar' });
    const b = r.dispatch({ sosId: 's1', category: 'medical', nodeId: 'food' });
    expect(b.created).toBe(false);
    expect(b.mission.teamId).toBe(a.mission.teamId);
    for (let i = 2; i <= 5; i++) r.dispatch({ sosId: 's' + i, nodeId: 'info' });
    expect(() => r.dispatch({ sosId: 's6', nodeId: 'info' })).toThrow(/liber/);
    r.finish('s1');
    expect(r.dispatch({ sosId: 's6', nodeId: 'info' }).created).toBe(true);
  });

  it('positionAt interpolează pe segmente', () => {
    const wps = [{ x: 0, y: 0, at: 0 }, { x: 10, y: 0, at: 100 }, { x: 10, y: 10, at: 200 }];
    expect(positionAt(wps, 50)).toMatchObject({ x: 5, y: 0, seg: 0 });
    expect(positionAt(wps, 150)).toMatchObject({ x: 10, y: 5, seg: 1 });
    expect(positionAt(wps, 999)).toMatchObject({ x: 10, y: 10, arrived: true });
  });
});

describe('Echipaje SOS · API', () => {
  it('dispatch -> snapshot -> target -> finish, cu evenimente', async () => {
    const { app, events } = createDevApp(new RoutingStore(G));
    const d = await request(app).post('/api/responders/dispatch').send({ sosId: 'sos-1', category: 'medical', nodeId: 'bar' }).expect(201);
    expect(d.body.team.label).toMatch(/medical/);
    expect(events.at(-1)?.type).toBe('responder.dispatched');
    await request(app).post('/api/responders/dispatch').send({ sosId: 'sos-1', nodeId: 'bar' }).expect(200);
    const snap = (await request(app).get('/api/responders').expect(200)).body;
    expect(snap.missions).toHaveLength(1);
    expect(snap.teams.find((x: any) => x.id === d.body.teamId).status).toBe('en_route');
    const mv = await request(app).post('/api/responders/sos-1/target').send({ x: 50, y: 51 }).expect(200);
    expect(mv.body.targetNodeId).toBe('info');
    expect(events.at(-1)?.type).toBe('responder.rerouted');
    await request(app).get('/api/responders/sos-1').expect(200);
    await request(app).post('/api/responders/sos-1/finish').expect(200);
    await request(app).get('/api/responders/sos-1').expect(404);
  });

  it('erori: 400 fără sosId / loc, 404 nod sau misiune necunoscută', async () => {
    const { app } = createDevApp(new RoutingStore(G));
    await request(app).post('/api/responders/dispatch').send({ nodeId: 'bar' }).expect(400);
    await request(app).post('/api/responders/dispatch').send({ sosId: 'x' }).expect(400);
    await request(app).post('/api/responders/dispatch').send({ sosId: 'x', nodeId: 'nope' }).expect(404);
    await request(app).post('/api/responders/nope/target').send({ nodeId: 'bar' }).expect(404);
    await request(app).post('/api/responders/nope/finish').expect(404);
  });
});

describe('Echipaje SOS · graf diferit', () => {
  it('bazele lipsă sunt mutate pe zone existente, fără dubluri', async () => {
    const { resolveTeams, DEFAULT_TEAMS } = await import('./responders');
    const g = structuredClone(G) as any;
    g.nodes = g.nodes.map((n: any) => (n.id === 'medical' ? { ...n, id: 'med-tent' } : n));
    g.edges = g.edges.map((e: any) => ({ ...e, from: e.from === 'medical' ? 'med-tent' : e.from, to: e.to === 'medical' ? 'med-tent' : e.to }));
    g.zones = g.zones.map((z: any) => (z.nodeId === 'medical' ? { ...z, nodeId: 'med-tent' } : z));
    const teams = resolveTeams(g, DEFAULT_TEAMS);
    expect(teams.find((t) => t.id === 'med-1')!.baseNodeId).toBe('med-tent');
    expect(new Set(teams.map((t) => t.baseNodeId)).size).toBe(teams.length);
    const store = new ResponderStore(new RoutingStore(g));
    expect(store.dispatch({ sosId: 'x', category: 'medical', nodeId: 'bar' }).created).toBe(true);
  });
});
