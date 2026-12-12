# Predare: SOS + echipaje („îngeri”) → Ana

Scop: Ana construiește partea echipajelor (ce primesc salvatorii la un SOS, telefon de echipaj conectat la backend, live).
Aici e tot ce există deja pe `eve`/`main`, ca să te poți conecta **fără să strici** formularul SOS, harta și panoul operator.

Cod existent (owner Eve):
- Contracte: `packages/contracts/src/sos.ts` (PROPUNERE, încă neaprobată de Cosmin) și `packages/contracts/src/responders.ts`
- Server echipaje: `services/api/src/modules/routing/responders.ts` + `responders.router.ts` (teste: `responders.test.ts`)
- Telefon participant: `apps/mobile-web/sos.html` · `sos.js` · `sos-client.js` (teste: `sos-client.test.js`)
- Strat comun pe hartă: `apps/mobile-web/responders-layer.js`
- Panou operator: `apps/command-center/panel.js` (cardul „Dispecerat”)

Pornire: `npm run dev:full` → http://localhost:4000 (telefon: https://IP:4443). Panou: `/command-center/`.

---

## 1. Ce lipsește și e al tău

**`/api/sos` NU există încă pe server.** Telefonul primește 404 și intră în **MOD DEMO** (statusuri simulate local).
Când îl adaugi, telefonul trece singur pe API-ul real, nu trebuie schimbat nimic la el.

Ce așteaptă telefonul:

| Metodă | Cale | Body / răspuns |
|---|---|---|
| POST | `/api/sos` | body `SosCreateRequest` · header `idempotency-key: <clientRequestId>` · răspuns **201** `SosRecord` |
| GET | `/api/sos/:id` | `SosRecord` (polling la 4 s dacă nu e WebSocket) |
| PATCH | `/api/sos/:id` | `{ status: 'cancelled', by: 'reporter' }` când participantul anulează |

Reguli importante:
- **Idempotency:** același `clientRequestId` trimis de 2 ori → același SOS (răspunde 201 sau **409 cu `{id,...}`**). Telefonul reîncearcă automat la fiecare 5 s când nu are semnal, cu același id.
- 400 → telefonul arată `error` ca eroare de validare. 404/405/501 → mod demo. Eroare de rețea → coadă offline (nu demo).
- Toate cererile trimit `Authorization: Bearer <festivalos.token | dev-operator-token>`.
- Limite anti-farsă sunt doar pe client (1 SOS activ, 3 la 15 min, 60 s după anulare). **Pune și limite pe server.**

`SosCreateRequest`:
```json
{ "clientRequestId": "sos-<uuid>", "category": "medical|lost|security|other",
  "message": "max 280", "location": { "nodeId": "info", "x": 0, "y": 0, "label": "Info Point" },
  "contactOk": true, "notifyCrew": false, "reporterId": "dev-<pseudonim>", "simulated": true }
```

`SosRecord`:
```json
{ "id": "sos-123", "status": "new|acknowledged|assigned|resolved|cancelled",
  "category": "medical", "createdAt": "UTC", "updatedAt": "UTC",
  "assignedTeam": "med-1", "note": "mesaj scurt pentru participant" }
```

Statusurile pe care le afișează telefonul: `new → acknowledged → assigned → on_scene → resolved`
(`on_scene` vine din misiunea echipajului, vezi mai jos). Statusuri necunoscute sunt tolerate.

**Live pe WebSocket:** trimite pe `/ws` evenimentul `sos.updated` (plic standard: eventId, type, occurredAt, festivalId, schemaVersion 1, simulated, payload=`SosRecord`). Telefonul îl ascultă când `window.FESTIVAL_WS_URL` e setat; altfel face polling pe GET. Recomandat și `sos.created` pentru inbox-ul echipajelor.

---

## 2. Echipaje (există deja, simulate)

Echipaje implicite: `med-1`, `med-2` (medical), `sec-1`, `sec-2` (securitate), `stw-1` (steward). Categoria SOS → tip: medical→medical, security→security, lost/other→steward.
Mers pe aleile reale ale grafului (Dijkstra, aleile închise sunt ocolite automat, ține cont de aglomerație).

| Metodă | Cale | Ce face |
|---|---|---|
| GET | `/api/responders` | `RespondersSnapshot`: toate echipele (status available/en_route/on_scene + poziție) + misiunile |
| GET | `/api/responders/:sosId` | `{ serverTime, mission: MissionView }` · 404 dacă nu există |
| POST | `/api/responders/dispatch` | `{ sosId, category?, nodeId \| x,y, teamId?, speed? }` → **201** misiune nouă, **200** dacă exista deja, **409** nicio echipă liberă |
| POST | `/api/responders/:sosId/target` | `{ nodeId \| x,y }` participantul s-a mutat → echipa recalculează traseul |
| POST | `/api/responders/:sosId/finish` | închide misiunea, echipa se întoarce disponibilă |

Evenimente pe bus (deci și pe `/ws`): `responder.dispatched`, `responder.rerouted` (payload `MissionView`).

**Poziția nu se trimite continuu.** `MissionView` conține traseul (`waypoints` cu metri cumulați `at`), `legStartedAt` și `speed`.
Poziția = `positionAt(waypoints, (acum − legStartedAt) × speed)`, aceeași funcție pe server și pe client
(`responders-layer.js` → `positionAt`, `missionLive`, `fmtEta`). Așa animăm lin la 60 fps fără trafic.

**Punctul de integrare (cel mai important):** când un SOS devine `assigned` la tine, cheamă
`POST /api/responders/dispatch { sosId: <id SOS>, category, nodeId: location.nodeId }`.
`sosId` trebuie să fie **exact id-ul SOS-ului**, pentru că telefonul participantului citește misiunea după el.
(Acum telefonul face singur dispatch când vede `assigned`; dacă îl faci tu pe server, primește 200 și nu se dublează.)

---

## 3. Telefonul echipajului (de construit de tine)

Sugestie care refolosește tot ce e gata:
1. Login cu rol de echipaj (auth-ul tău), alegi `teamId`.
2. Asculți `/ws`: `sos.created` / `responder.dispatched` cu `team.id === teamId` → alertă (vibrație + sunet).
3. Hartă: încarci `/api/map` și pui stratul comun:
   ```js
   import { createRespondersLayer } from './responders-layer.js';
   const layer = createRespondersLayer(svg, { showIdle: false });
   layer.update(snapshot); // din GET /api/responders sau din evenimente
   ```
4. Butoane: „Am ajuns” / „Rezolvat” → `PATCH /api/sos/:id` (status) + `POST /api/responders/:sosId/finish`.
5. Când ai GPS real pe telefonul echipajului: **contractul rămâne**. Trimite poziția și backend-ul tău o pune în `position` (sau un endpoint nou, ex. `POST /api/responders/:teamId/position`). Spune-ne și adaptăm `responders-layer.js` să folosească poziția primită în locul celei calculate.

---

## 4. Ce să NU schimbi fără să ne spui

- Forma `MissionView` / `RespondersSnapshot` (le folosesc harta, panoul și telefonul participantului).
- Numele evenimentelor `responder.dispatched`, `responder.rerouted`, `sos.updated`.
- Răspunsul 404 → mod demo la `/api/sos` (până e gata endpoint-ul tău).
- Testele `responders.test.ts` și `sos-client.test.js` trebuie să rămână verzi: `npm test`.

Test rapid end-to-end: panou `/command-center/` → „Simulează SOS” → vezi echipajul pe hartă; sau pe telefon `sos.html` → alegi categoria → gliezi → după ~5 s „Echipă pe drum” cu ETA live.

---

## 5. SOS din camere (Cosmin) → același inbox

Panoul operator are cardul **📥 SOS primite**: aici apar toate SOS-urile deschise din `/api/sos`, cu sursa
📱 aplicație sau 📷 cameră. Operatorul poate să le preia, să trimită echipajul (serverul pornește echipajul pe hartă), apoi să le marcheze ca „a ajuns” sau „rezolvat”.

**Camerele lui Cosmin nu au nevoie de endpoint nou.** Când MediaPipe detectează ceva, serverul sau scriptul camerei trimite:

```http
POST /api/sos
content-type: application/json

{ "clientRequestId": "cam-C07-1734012345678",
  "category": "medical | security | other",
  "message": "📷 Camera C07: persoană căzută (detecție automată)",
  "location": { "nodeId": "stage-main", "label": "Scena principală" },
  "contactOk": false, "reporterId": "cam-C07", "simulated": true }
```

- `message` începe cu **📷** și `reporterId` începe cu **`cam-`**. După asta panoul recunoaște sursa (fiindcă `/api/sos-crew/ping` nu întoarce `reporterId`).
- `nodeId` este locul camerei pe graf (tabel cameră → nod la Cosmin).
- Limita serverului (1 SOS deschis pe `reporterId`) face de la sine de-duplicare: o cameră nu trimite 50 de alerte pentru același incident. Răspunsul 429 înseamnă „deja raportat”.
- Fără Cosmin: butonul **📷 Simulează alertă cameră** din panou trimite exact corpul de mai sus.
- Funcție gata de folosit: `cameraSosRequest()` din `apps/command-center/sos-inbox.js`.

## 6. Pod automat cu `gaicu/demo_app.py` (gata, fără modificări la Cosmin)

```bash
# terminal 1 (Cosmin)
cd gaicu && python demo_app.py --source http://IP_TELEFON:8080/video     # sau --mock
# terminal 2 (noi)
CAMERA_URL=http://127.0.0.1:8081 CAMERA_NODE=stage-main CAMERA_NAME=C1 npm run dev:full
# PowerShell:  $env:CAMERA_URL="http://127.0.0.1:8081"; $env:CAMERA_NODE="stage-main"; npm run dev:full
```
- Serverul citește la 2 s `GET /api/incidents`. Fiecare incident nou (`fight`, `mosh`) devine un SOS de siguranță în panou, cu poza din cameră (`/api/cameras/snapshot/:id`).
- Din panou: **✖ Fals** trimite `false_alarm` înapoi camerei. **Trimite / A ajuns / Rezolvat** trimite `confirmed`.
- Starea podului: `GET /api/cameras/status`.
