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
