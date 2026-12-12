# Eve — Map, Crew Sync, Smart Routing

## Unde e codul
```
packages/contracts/
  src/events.ts                      plic eveniment + route.published (tipuri)
  src/graph.ts                       model graf (nodes/edges/zones), stări Crew Radar
  schemas/route.published.schema.json
  fixtures/festival-graph.json       graful demo
  fixtures/route.published.example.json
services/api/src/modules/
  routing/  graph.ts, dijkstra.ts, store.ts, routing.router.ts, index.ts (registerModule), dev-server.ts, *.test.ts
  crew/     meetpoint.ts, crew.router.ts, index.ts (registerModule), crew.test.ts
```

## Comenzi
```
npm install
npm test            # toate testele (T1-T5 + Dijkstra + meetpoint)
npm run dev:eve     # API local pe http://localhost:4100 (stub eventBus)
npm run typecheck
```

## Endpointuri
| Metodă | Rută | Body | Răspuns |
|---|---|---|---|
| GET | /api/map | – | graf + `routeVersion` + muchii închise marcate |
| POST | /api/crew/meetpoint | `{ members:[{id,status,nodeId \| x,y}] }` | `{status, meetingPoint, routes[], hidden[]}` |
| POST | /api/routes/plan | `{from,to}` | `{status:"ok", nodes, edges, meters}` sau `{status:"no_route", message}` |
| POST | /api/routes/publish | `{closedEdges[], reason?, affectedZones?, expectedVersion?}` | 201 + eveniment `route.published`; 400 muchie invalidă; 409 versiune veche |
| GET | /api/routes/version | – | `{routeVersion, closedEdges, updatedAt}` (pentru reconnect) |

## Integrare cu Ana
`server.ts` (Ana) face:
```ts
import { registerModule as registerRouting } from './modules/routing';
import { registerModule as registerCrew } from './modules/crew';
registerRouting({ router, db, eventBus, requireRole });
registerCrew({ router, db, eventBus, requireRole });
```
Presupunem `eventBus.publish(envelope)`. Dacă Ana alege alt nume, schimbăm doar `routing/types.ts` + apelul din `routing.router.ts`.
Starea (routeVersion, closedEdges) e în memorie până avem db.

## Graful demo
Intrare (gate) → intersecție sud → Info Point → intersecție nord → Scena principală, cu ocoliri prin vest (Scena 2, medical) și est (Food court). Muchii e1–e14; e2/e7/e8 sunt drumul scurt spre scenă.

## Aplicația de telefon (apps/mobile-web) — EVE-01, EVE-03, EVE-06
HTML + JS simplu, fără build. `npm run dev:eve` o servește pe http://localhost:4100/.
- Harta SVG se desenează din `GET /api/map` (aceleași coordonate ca graful); aleile închise apar roșu punctat.
- Crew Radar: 4 membri sintetici. Butonul de stare al prietenilor ciclează sharing_on → sharing_off → stale → offline (pentru demo). Cei cu sharing_off/offline dispar de pe hartă.
- Atinge un membru, apoi un punct de pe hartă, ca să-l muți.
- „Reunește gașca” → meeting point ★ + rute colorate; „Du-mă acolo” → ruta mea.
- `realtime.js`: la `route.published` reîncarcă harta, recalculează și afișează „Traseu actualizat de organizator”. Acum folosește polling pe `/api/routes/version`; când gateway-ul Anei e gata setăm `window.FESTIVAL_WS_URL` și trece pe WebSocket (deduplicare după eventId, resync la reconnect).

Test rapid de blocaj (PowerShell):
```
Invoke-RestMethod -Method Post -Uri http://localhost:4100/api/routes/publish -ContentType 'application/json' -Body '{"closedEdges":["e2","e7"],"reason":"coridor blocat în simulare"}'
```

## Aglomerație + variante de întâlnire (pas 2b)
- Graful are acum și Toalete, Merch, Bar, Chill zone (14 locații+intersecții, e1–e20).
- `GET /api/map` adaugă `crowdLevel` (`low`/`medium`/`high`) pe noduri și muchii, calculat din `crowdPenalty` / `crowd` și pragurile `crowdLevels` din fixture. Date sintetice, orientative.
- `POST /api/crew/meetpoint` întoarce `options` (top 3 locuri, cu `totalMeters` și `crowdLevel`) și acceptă `meetAt` ca să alegi altă variantă (400 dacă locul nu e permis, 404 dacă nu există).
- Pe telefon: butonul „Arată aglomerația” colorează aleile și pune halouri pe locurile aglomerate; sub mesaj apar variantele de întâlnire; crew-ul are 6 membri.

## Harta 3D (pas 2c)
- Butonul **2D / 3D** din colțul hărții. 3D = Three.js (`apps/mobile-web/map3d.js`), servit local din `node_modules` (fără CDN, merge și fără internet).
- Aceleași date ca 2D: `GET /api/map` + rezultatele meetpoint/plan. Nicio logică de rutare în 3D.
- Clădiri low-poly generate din cod (scene cu ecran și lumini, corturi, poartă, info point, medical, chill domes), alei colorate după aglomerație, bariere roșii pe aleile închise, rute luminoase cu puls, far roz la punctul de întâlnire, prietenii plutesc deasupra locului lor.
- Dacă WebGL lipsește sau 3D dă eroare, aplicația rămâne automat pe 2D (EVE-01).
