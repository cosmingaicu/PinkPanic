/**
 * 🔌 SERVERUL COMPLET pentru demo / test pe date reale:
 *   backend-ul Anei (createApp: SQLite, auth cu token, WebSocket /ws, /health, /api/demo/*)
 * + modulele Evei (hartă, rute, crew, aglomerație live, lineup, evacuare, echipaje)
 * + aplicația de telefon și panoul operatorului, pe același port.
 *
 * Rulează (din rădăcina repo-ului):  npm run dev:full
 *   http://localhost:4000/            harta (laptop)
 *   https://<IP-laptop>:4443/         pe telefon (senzori: Vibe, GPS, busolă)
 *   ws(s)://.../ws                    evenimentele live (gateway-ul Anei)
 * Operator: Authorization: Bearer dev-operator-token (din services/api/.env)
 */
import https from 'node:https';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApp } from '../../server';
import { nearestNode, registerModule as registerRouting, respondersFor } from './index';
import { registerModule as registerCrew } from '../crew/index';
import type { CrewEngine } from '../sos/index';
import { registerSosModule } from '../sos/index';
import { defaultStore } from './store';
import { reportMailStatus } from '../crew/mailer';
import { onlineAngels } from '../crew/angels';
import { startCameraBridge } from './camera-bridge';
import { registerModule as registerMariaAvatars } from '../../../../../FestivalOS_MARIA/services/api/src/modules/avatars/register.js';

// /api/sos (Ana) -> motorul de echipaje (Eve): același efect ca POST /api/responders/dispatch și /finish
const sosCrew = (bus: { publish(evt: never): unknown }): CrewEngine => {
  const responders = respondersFor(defaultStore);
  return {
    teams: () => responders.teams,
    nearestNode: (x, y) => nearestNode(defaultStore.graph, x, y).id,
    dispatch: (input) => {
      const out = responders.dispatch(input);
      if (out.created) bus.publish(responders.event('responder.dispatched', out.mission) as never);
      return out.mission;
    },
    finish: (sosId) => responders.finish(sosId),
    reset: () => responders.reset(),
  };
};

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// baza de date SQLite stă în services/api/data/ (ignorată de git), oricare ar fi folderul de pornire
const dbPath = process.env.DB_PATH ?? here('../../../data/festival.db');
const { app, server, wss, db, eventBus } = createApp(
  [(ctx) => registerRouting(ctx as never, defaultStore), (ctx) => registerCrew(ctx as never, defaultStore), (ctx) => registerSosModule(ctx, sosCrew(ctx.eventBus)), (ctx) => registerMariaAvatars(ctx as never)],
  { dbPath },
);

// versiunea rutelor + aleile închise ajung și în starea centrală a Anei (/api/demo/state, SQLite)
eventBus.on('route.published', (evt: { payload: { routeVersion?: number; closedEdges?: string[] } }) => {
  const { routeVersion, closedEdges } = evt.payload ?? {};
  if (typeof routeVersion === 'number') db.updateState({ routeVersion, ...(closedEdges ? { closedEdges } : {}) });
});
// „Reset demo” din backend-ul Anei resetează și harta (alei, aglomerație manuală)
eventBus.on('demo.reset', () => defaultStore.reset());

// fluxul live din panoul operatorului (ops.js / panel.js citesc /dev/events): ultimele 300 de evenimente
const recentEvents: unknown[] = [];
eventBus.on('festival.event', (evt: unknown) => { recentEvents.push(evt); if (recentEvents.length > 300) recentEvents.shift(); });
app.get('/dev/events', (_req, res) => { res.json(recentEvents); });
// 🆘 în terminal: fiecare SOS și cui ajunge (îngerii cu aplicația deschisă acum)
eventBus.on('festival.event', (evt: { type?: string; payload?: { id?: string; category?: string; status?: string; assignedTeam?: string } }) => {
  const p = evt?.payload ?? {};
  if (evt?.type === 'sos.created') {
    const on = onlineAngels();
    console.log(`🆘 SOS NOU ${p.id} (${p.category}) -> ${on.length ? 'îngeri conectați: ' + on.map((a) => `${a.name ?? a.email} [${a.teamId}]`).join(', ') : '⚠️  NICIUN înger conectat acum (telefonul îngerului: aplicația deschisă, ecran aprins)'}`);
  } else if (evt?.type === 'sos.updated' && p.status && p.status !== 'new') {
    console.log(`🆘 ${p.id}: ${p.status}${p.assignedTeam ? ' · ' + p.assignedTeam : ''}`);
  }
});

// 📷 camerele lui Cosmin (gaicu/demo_app.py): CAMERA_URL=http://127.0.0.1:8081 -> incidentele devin SOS în panou
const cameraRouter = express.Router();
app.use(cameraRouter);
startCameraBridge({
  router: cameraRouter,
  eventBus: eventBus as never,
  selfUrl: `http://127.0.0.1:${Number(process.env.PORT ?? 4000)}`,
  cameraUrl: process.env.CAMERA_URL?.trim() || undefined,
  nodeId: process.env.CAMERA_NODE?.trim() || 'stage-main',
  cameraName: process.env.CAMERA_NAME?.trim() || 'C1',
  nodeLabel: (id) => defaultStore.graph.nodes.find((n) => n.id === id)?.label,
});

// aplicațiile (fără build) servite de același server
app.use('/vendor/three', express.static(here('../../../../../node_modules/three')));
app.use('/vendor/leaflet', express.static(here('../../../node_modules/leaflet/dist'))); // harta reală din alerta SOS
const fresh = { setHeaders: (res: express.Response) => res.setHeader('Cache-Control', 'no-cache') }; // telefoanele verifică mereu codul nou
app.use('/command-center', express.static(here('../../../../../apps/command-center'), fresh));
app.use(express.static(here('../../../../../apps/mobile-web'), fresh));

const port = Number(process.env.PORT ?? 4000);
server.listen(port, () => {
  console.log(`FestivalOS complet: http://localhost:${port}/  ·  /health  ·  WS /ws`);
  console.log(`Panou operator: http://localhost:${port}/command-center/`);
  console.log(`Conturi (organizatori): http://localhost:${port}/accounts.html?operator`);
  console.log(`😇 Îngeri (salvatori cu cont): http://localhost:${port}/inger.html  ·  îi marchezi din panou`);
  void reportMailStatus();
});

// 📱 https pentru telefon (senzorii merg doar pe https), cu același WebSocket
const httpsPort = Number(process.env.EVE_HTTPS_PORT ?? 4443);
void (async () => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mod = (await import('selfsigned')) as unknown as Record<string, any>;
    const pems = (mod.default ?? mod).generate([{ name: 'commonName', value: 'pinkpanic.local' }], { days: 30, keySize: 2048 });
    const secure = https.createServer({ key: pems.private, cert: pems.cert }, app);
    secure.on('upgrade', (req, socket, head) => {
      if (!req.url?.startsWith('/ws')) return socket.destroy();
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    });
    secure.listen(httpsPort, () => {
      const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
      console.log('Pe TELEFON (același Wi-Fi):');
      for (const ip of ips.length ? ips : ['<IP-ul laptopului>']) console.log(`   https://${ip}:${httpsPort}/`);
      console.log('   (la avertizare: Avansat -> Continuă / Afișează detalii -> vizitează site-ul)');
    });
  } catch (e) {
    console.log('HTTPS local indisponibil:', (e as Error).message);
  }
})();
