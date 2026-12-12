import { describe, it, expect } from 'vitest';
import express from 'express';
import { EventEmitter } from 'node:events';
import { startCameraBridge, cameraSosBody } from './camera-bridge';

describe('📷 pod camere Cosmin -> SOS', () => {
  it('incident nou -> un singur SOS; Fals -> false_alarm înapoi la cameră', async () => {
    const calls: { url: string; body?: any }[] = [];
    let n = 0;
    const fake = (async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.endsWith('/api/incidents')) return new Response(JSON.stringify({ pending: [{ id: '20261212-1', label: 'fight', score: 0.81 }] }));
      if (url.endsWith('/api/sos')) return new Response(JSON.stringify({ id: `sos-${++n}` }), { status: 201 });
      return new Response('{}');
    }) as typeof fetch;
    const bus = new EventEmitter();
    const b = startCameraBridge({ router: express.Router(), eventBus: bus, selfUrl: 'http://self', cameraUrl: 'http://cam', fetchFn: fake, everyMs: 1e9 });
    await b.pull(); await b.pull();
    const sos = calls.filter((c) => c.url === 'http://self/api/sos');
    expect(sos).toHaveLength(1);
    expect(sos[0].body).toMatchObject({ category: 'security', reporterId: 'cam-20261212-1', location: { nodeId: 'stage-main' } });
    expect(sos[0].body.message).toMatch(/^📷 Camera C1: bătaie.*81%/);
    bus.emit('festival.event', { type: 'sos.updated', payload: { id: 'sos-1', status: 'cancelled' } });
    await new Promise((r) => setTimeout(r, 10));
    expect(calls.find((c) => c.url.endsWith('/verdict'))).toMatchObject({ url: 'http://cam/api/incidents/20261212-1/verdict', body: { verdict: 'false_alarm' } });
    b.stop();
  });
  it('mosh -> SOS de siguranță', () => {
    expect(cameraSosBody({ id: 'x', label: 'mosh', score: 0.5 }, { cameraName: 'C2', nodeId: 'techno' }).message).toContain('mosh');
  });
});
