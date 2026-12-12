/**
 * Server LOCAL doar pentru Eve, până când Ana publică server.ts + eventBus real.
 * Rulează: npm run dev:eve   ->  http://localhost:4100/api/map
 * NU e backendul central; doar simulează registerModule + un eventBus în memorie.
 */
import express from 'express';
import { fileURLToPath } from 'node:url';
import type { EventEnvelope } from '../../../../../packages/contracts/src/events';
import { registerModule as registerRouting } from './index';
import { registerModule as registerCrew } from '../crew/index';
import { defaultStore, RoutingStore } from './store';

export function createDevApp(store: RoutingStore = defaultStore) {
  const app = express();
  app.use(express.json());
  const router = express.Router();
  const events: EventEnvelope[] = [];
  const eventBus = {
    publish(evt: EventEnvelope) {
      events.push(evt);
      console.log('[eventBus stub]', evt.type, JSON.stringify(evt.payload));
    },
  };
  registerRouting({ router, eventBus }, store);
  registerCrew({ router, eventBus }, store);
  router.get('/dev/events', (_req, res) => res.json(events));
  app.use(router);
  // Three.js servit local (fără CDN -> merge și dacă pică Wi-Fi-ul la prezentare)
  app.use('/vendor/three', express.static(fileURLToPath(new URL('../../../../../node_modules/three', import.meta.url))));
  // panoul operatorului (Command Center · Route Publisher, EVE-06)
  app.use('/command-center', express.static(fileURLToPath(new URL('../../../../../apps/command-center', import.meta.url))));
  // aplicația de telefon (apps/mobile-web) servită pe același port
  app.use(express.static(fileURLToPath(new URL('../../../../../apps/mobile-web', import.meta.url))));
  return { app, events };
}

if (process.argv[1] && /dev-server\.(ts|js)$/.test(process.argv[1])) {
  const port = Number(process.env.EVE_PORT ?? 4100);
  const { app } = createDevApp();
  app.listen(port, () => {
    console.log(`Eve dev: harta pe http://localhost:${port}/  ·  API pe http://localhost:${port}/api/map`);
    console.log(`Panou operator: http://localhost:${port}/command-center/`);
  });
  // 📱 pe telefon senzorul de mișcare (Vibe) și busola merg DOAR pe https -> pornim și un https cu certificat local
  const httpsPort = Number(process.env.EVE_HTTPS_PORT ?? 4443);
  void (async () => {
    try {
      const [{ createServer }, { networkInterfaces }, selfsigned] = await Promise.all([import('node:https'), import('node:os'), import('selfsigned')]);
      const pems = (selfsigned.default ?? selfsigned).generate([{ name: 'commonName', value: 'pinkpanic.local' }], { days: 30, keySize: 2048 });
      createServer({ key: pems.private, cert: pems.cert }, app).listen(httpsPort, () => {
        const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
        console.log('Pe TELEFON (același Wi-Fi), cu senzori (Vibe, busolă):');
        for (const ip of ips.length ? ips : ['<IP-ul laptopului>']) console.log(`   https://${ip}:${httpsPort}/`);
        console.log('   (la avertizarea „conexiune nesigură” apasă Avansat -> Continuă; e certificatul local al laptopului)');
      });
    } catch (e) {
      console.log('HTTPS local indisponibil:', (e as Error).message);
    }
  })();
}
