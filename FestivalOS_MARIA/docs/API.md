# API Maria — Avatar Builder / Cinematic / Submissions

## Separarea responsabilitatilor
**Maria** implementeaza aceste rute si logica de business din `services/api/src/modules/avatars/`. **Ana** furnizeaza infrastructura, autentificare, DB si event gateway. In demo exista doar un server local de test: `services/api/dev-server.js`. Nu este server de productie.

## Pornire locala
`npm start` → `http://localhost:4173/`. Nu necesita `npm install`. Node >=20.

`X-Demo-User: demo-maria` si `X-Demo-Role: moderator` sunt headere artificiale de test si pot fi falsificate. NU se folosesc ca mecanism de autentificare in productie. In backendul central, Ana injecteaza userId si role din token/session server-side.

## Endpointuri efectiv implementate

| Method | Path | Scop | Rol |
|---|---|---|---|
| GET | `/api/health` | Dev server status | demo |
| GET | `/api/avatars/options` | Catalog valid de asset IDs | user |
| GET | `/api/avatars` | Avatarurile utilizatorului curent | user |
| POST | `/api/avatars` | Creare + validare AvatarSpec v1 | user |
| GET | `/api/avatars/:id` | Citire avatar | owner/moderator |
| PATCH | `/api/avatars/:id` | Editare, fara schimbare avatarId/owner/rig | owner |
| POST | `/api/avatars/:id/cinematic` | Job finalizat **DEMO_PRESET** | owner |
| GET | `/api/cinematic-jobs/:id` | Status transformare demo | owner |
| POST | `/api/submissions` | Inscriere pentru show, consimtamant obligatoriu | owner |
| GET | `/api/submissions` | Own submissions / all for moderator | user/moderator |
| GET | `/api/submissions/:id` | Status submission | owner/moderator |
| PATCH | `/api/submissions/:id` | Approve / Reject (numai din submitted) | moderator |

### Exemplu: creare avatar
```bash
curl -X POST http://localhost:4173/api/avatars \
 -H 'Content-Type: application/json' -H 'X-Demo-User: demo-maria' \
 -d @packages/contracts/fixtures/avatar_1.json
```

### Exemplu: inscriere
```json
{ "avatarId": "av-...", "festivalId": "hackstage-demo", "consentToDisplay": true }
```
Raspuns 201: `{"submissionId":"sub-...","avatarId":"av-...","status":"submitted",...}`. Dublurile sunt respinse cu 409.

### Evenimente publicate catre gateway-ul Anei
```json
{
  "eventId":"evt-...", "type":"avatar.approved",
  "occurredAt":"2026-12-12T10:00:00Z", "festivalId":"hackstage-demo",
  "schemaVersion":1, "simulated":true,
  "payload":{"submissionId":"sub-...","avatarId":"av-...","status":"approved"}
}
```
`avatar.submitted`, `avatar.approved`, `avatar.rejected` sunt generate de modul. Nu exista inca `show.started`: **Miruna** detine controlul de show, iar Ana detine distributia evenimentelor.

### Reguli critice
- `rigFamily` = `festival-humanoid-v1`; `avatarId` si `userId` nu se schimba la cinematic.
- `portraitUrl` ramane `null` in P0; transformarea este grafica procedurala, NU model AI real.
- Nu include cheia AI in frontend. Providerul AI real necesita un adaptor server-side P1.
- Endpointurile protejeaza accesul la avatar; demo-ul foloseste identitate simulata numai local.
- Joburile P0 au `mode: DEMO_PRESET`, `status: completed`.
- Un avatar aprobat nu poate fi modificat in timpul show-ului in acest demo.
- Fisierul JSON al bazei de demo se afla in `services/api/.data/` si este ignorat de Git.
