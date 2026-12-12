# packages/contracts

Contracte comune (tipuri TS + JSON schema + fixture-uri).

| Fișier | Owner | Ce e |
|---|---|---|
| `src/events.ts` | toți (plic) / Eve (`route.published`) | Plicul standard de eveniment + payload `route.published` |
| `src/graph.ts` | Eve | Model graf: nodes / edges / zones, stări Crew Radar |
| `schemas/route.published.schema.json` | Eve | Schema v1 pentru `route.published` |
| `fixtures/festival-graph.json` | Eve | Graful demo (intrare, 2 scene, food court, medical, info) |
| `fixtures/route.published.example.json` | Eve | Exemplu de eveniment |
| `src/sos.ts` | Cosmin (API) / Eve (client) | **Propunere** `POST /api/sos` + `sos.created`/`sos.updated`, de aprobat de Cosmin |

Reguli: numele tipurilor nu se traduc, `occurredAt` e UTC, `schemaVersion: 1`, consumatorii ignoră tipurile necunoscute și deduplică după `eventId`.
