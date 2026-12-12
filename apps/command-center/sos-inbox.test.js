import { describe, it, expect } from 'vitest';
import { sosSource, mergeInbox, actionsFor, cameraSosRequest } from './sos-inbox.js';

describe('inbox SOS operator', () => {
  it('recunoaște sursa: cameră vs aplicație', () => {
    expect(sosSource({ reporterId: 'cam-C1' }).kind).toBe('camera');
    expect(sosSource({ message: '📷 Camera C1: persoană căzută' }).kind).toBe('camera');
    expect(sosSource({ reporterId: 'dev-abc', message: 'Am nevoie de ajutor' }).kind).toBe('app');
    expect(sosSource({ message: '📳 Cădere detectată automat' }).kind).toBe('sensor');
    expect(sosSource({ reporterId: 'fall-abc' }).kind).toBe('sensor');
  });
  it('combină listele pe echipaje fără dubluri, NOU primele', () => {
    const a = [{ id: 's1', status: 'assigned', createdAt: '2026-12-12T10:00:00Z' }, { id: 's2', status: 'new', createdAt: '2026-12-12T10:01:00Z' }];
    const b = [{ id: 's2', status: 'new', createdAt: '2026-12-12T10:01:00Z' }, { id: 's3', status: 'new', createdAt: '2026-12-12T10:02:00Z' }];
    expect(mergeInbox([a, b]).map((s) => s.id)).toEqual(['s3', 's2', 's1']);
  });
  it('butoane după status (ca tranzițiile serverului)', () => {
    expect(actionsFor('new')).toContain('assigned');
    expect(actionsFor('assigned')).toEqual(['on_scene', 'resolved']);
    expect(actionsFor('resolved')).toEqual([]);
  });
  it('alerta de cameră are formatul cerut de POST /api/sos', () => {
    const r = cameraSosRequest({ cameraId: 'C7', nodeId: 'bar', label: 'Bar', now: 5 });
    expect(r).toMatchObject({ clientRequestId: 'cam-C7-5', reporterId: 'cam-C7', category: 'medical', location: { nodeId: 'bar' }, simulated: true });
    expect(r.message.startsWith('📷')).toBe(true);
  });
});

import { nearestCrew } from './sos-inbox.js';
describe('cel mai apropiat echipaj liber', () => {
  const teams = [
    { id: 'med-1', label: 'Echipa medicală 1', kind: 'medical', status: 'available', position: { x: 10, y: 10 } },
    { id: 'med-2', label: 'Echipa medicală 2', kind: 'medical', status: 'available', position: { x: 50, y: 50 } },
    { id: 'sec-1', label: 'Securitate 1', kind: 'security', status: 'en_route', position: { x: 51, y: 51 } },
  ];
  it('alege îngerul conectat înaintea echipajului simulat, chiar dacă e mai departe', () => {
    const best = nearestCrew(teams, [{ email: 'ana@x.ro', name: 'Ana', teamId: 'med-1', online: true }], { x: 52, y: 52 }, 'medical');
    expect(best.team.id).toBe('med-1');
    expect(best.angel.name).toBe('Ana');
  });
  it('fără îngeri: cel mai aproape liber (nu cel ocupat)', () => {
    const best = nearestCrew(teams, [], { x: 52, y: 52 }, 'medical');
    expect(best.team.id).toBe('med-2');
    expect(best.meters).toBe(Math.round(Math.hypot(2, 2) * 6));
  });
});
