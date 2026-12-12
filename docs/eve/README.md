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

## Panou operator · Route Publisher (pas 3, EVE-06 + cap. 30)
Deschide **http://localhost:4100/command-center/** (după `npm run dev:eve`). Fișiere: `apps/command-center/` (index.html, panel.js, cc.css, graph-preview.js).
- Mod **⛔ Blocaje**: click pe o alee = ciornă (galben = de închis, verde = de redeschis). Butoane rapide: „Coridor central blocat” (e2,e7), „Acces scena principală” (e8), „Redeschide tot”.
- **Previzualizare traseu** (implicit Intrare → Scena principală): „Acum” vs „După publicare”, desenat pe hartă înainte să publici (același Dijkstra ca serverul, testat).
- **Publică ruta** → `POST /api/routes/publish` cu `expectedVersion` (409 = alt operator a publicat între timp → reîncarcă). Badge-ul `vN` din colț crește, toast + jurnal de evenimente `route.published` cu `eventId`.
- Mod **👥 Aglomerație**: click pe alee/loc + slider. Trimite `POST /api/routes/crowd` → routeVersion++ și `route.published` (aceleași closedEdges, motiv „Aglomerație actualizată…”), deci telefoanele recolorează și recalculează singure. „Resetează aglomerația” = `POST /api/routes/crowd/reset`.
- Se sincronizează între ferestre (polling `/api/routes/version`).

| Metodă | Rută | Body | Răspuns |
|---|---|---|---|
| POST | /api/routes/crowd | `{edgeId, crowdPenalty 1–3}` sau `{nodeId, crowd 0–200}`, `expectedVersion?` | 201 `route.published`; 400 valoare; 404 id; 409 versiune |
| POST | /api/routes/crowd/reset | – | 201 `route.published` |

## SOS pe telefon (pas 3, doar clientul; API-ul e al lui Cosmin)
Butonul roșu **SOS** de pe hartă → `apps/mobile-web/sos.html` (sos.js, sos-client.js, sos.css). Merge și `sos.html?node=info` ca să precompleteze locul.
- Categorie (medical / pierdut / pericol / altceva), loc din graf, detalii, „mă pot contacta”, „anunță crew-ul”. Buton **ține apăsat 1 s** (anti-trimitere accidentală).
- `POST /api/sos` cu `clientRequestId` + header `idempotency-key` (reîncercarea nu dublează). Contract propus în `packages/contracts/src/sos.ts` — **de aprobat de Cosmin**.
- Dacă `/api/sos` încă nu există (404/405/501) → **MOD DEMO** marcat clar („cererea NU a ajuns la nicio echipă”), cu statusuri simulate. Fără rețea → eroare explicită + reîncercare, NU mock. Forțezi demo cu `window.FESTIVAL_SOS_MOCK = true`.
- Status: `sos.updated` pe WebSocket (`window.FESTIVAL_WS_URL`) sau polling `GET /api/sos/:id`. Timeline: Trimis → Primit de echipă → Echipă pe drum → Rezolvat.

## 3D „wow” (pas 2d)
- 3D e implicit (adaugă `?2d` în URL pentru 2D). Cer înstelat, glow (bloom, se oprește singur dacă telefonul e lent), lasere pe scene, gard cu beculețe animate, copaci.
- „Reunește gașca”: camera zboară la punctul de întâlnire, prietenii merg pe trasee (~4.5 s), apoi confetti.
- Aleea nou blocată: camera zboară la ea.

## 20 prieteni + show (pas 2e)
- Crew de 20 (Teo = sharing_off, Paul = stale, Dragoș = offline ca demo T4). Listă compactă în 2 coloane, „Arată toți”.
- 3D: numele doar pentru „Eu” și membrul selectat; rutele celorlalți mai subțiri.
- Show: artificii, 420 de drone (inimă → stea → „PINK PANIC” → cerc), ring de dans, intro cinematic al camerei.
- Straturi extra: `window.FestivalMap.registerLayer({ id, draw2d, init3d, update3d })` (vezi comentariul din app.js).

## SOS v2 · anti-greșeală + echipaje live (pas 4)
**Anti-apăsare din greșeală / la mișto** (`sos.js`, `sos-client.js`):
- Glisezi butonul SOS până la capăt (o atingere nu trimite nimic), apoi **numărătoare 5 s** pe tot ecranul cu „Anulează”.
- Pe telefon: maxim **1 SOS activ**, **3 SOS / 15 min**, **1 min pauză** după o anulare. Avertisment despre alertele false. `reporterId` pseudonim per dispozitiv, ca să poată limita și Cosmin pe server.
- „Anulează SOS-ul” cere confirmare, trimite `PATCH /api/sos/:id {status:"cancelled"}` (Cosmin) și eliberează echipajul.

**Echipaje live** (Eve, rutare pe graf; contract `packages/contracts/src/responders.ts`, cod `routing/responders.ts`):
- 5 echipaje simulate (2 medicale, 2 securitate, 1 steward). Se alege cel mai apropiat de tipul potrivit (Dijkstra, fără alei închise).
- Poziția = f(timp, viteză, traseu) → aceeași pe server, telefon și panou; animație fluidă (requestAnimationFrame).
- Persoana atinge harta „m-am mutat” → echipajul recalculează din poziția curentă. Operatorul închide o alee de pe traseu → echipajul **ocolește** automat.
- `RESPONDER_SPEED=4 npm run dev:eve` schimbă viteza (implicit 5 m/s, accelerat pentru demo).

| Metodă | Rută | Body |
|---|---|---|
| GET | /api/responders | – (echipaje + misiuni + serverTime) |
| GET | /api/responders/:sosId | – |
| POST | /api/responders/dispatch | `{sosId, category?, nodeId \| x,y, teamId?, speed?}` (201 nou, 200 deja trimis, 409 niciun echipaj liber) |
| POST | /api/responders/:sosId/target | `{nodeId \| x,y}` |
| POST | /api/responders/:sosId/finish | – |

Evenimente: `responder.dispatched`, `responder.rerouted`. Integrare Cosmin: când inbox-ul lui pune un SOS pe `assigned`, cheamă `dispatch`. Până atunci telefonul îl cheamă singur.

**Pe telefon**: după „Echipă pe drum” apare cardul cu ETA (0:32 · 160 m) + harta live cu echipajul care vine spre tine. **În panou**: card „🚨 Dispecerat SOS” (bip + flash la SOS nou, ETA live, „Rezolvat”), echipajele libere stau la bază pe hartă, buton „Simulează SOS” pentru demo fără telefon.
**Harta principală** poate afișa același strat: `import { createRespondersLayer } from './responders-layer.js'` → `createRespondersLayer(svg).update(await (await fetch('/api/responders')).json())`.

## Avatare + profil (pas 2f)
- `apps/mobile-web/avatar.js`: avatarul e un subset din AvatarSpec v1 (Maria): nickname, hairId, outfitId, accentColor, secondaryColor, portraitUrl + emoji. `avatarFromSpec(spec)` îl va mapa când builder-ul Mariei e gata.
- 3D: omuleți low-poly (păr, ținută, culori din avatar) care merg/dansează, cu insignă emoji deasupra. 2D: emoji în cerc.
- „✏️ Profilul meu” + „Editează” pe prietenul selectat: nume, emoji, culoare, păr, ținută; salvat în localStorage.
- Dronele scriu PINK PANIC.

## Festival mare + look sobru (pas 2g)
- Graful v2: 35 noduri, 48 alei, 26 de locuri (camping, parcare, shuttle, casierie, Techno Tent, scenă acustică, instalație de artă, roată panoramică, VIP, food street, cocktail bar, apă, încărcare, vestiare, al doilea punct medical, toalete camping). Nodurile vechi au rămas (aceleași id-uri), doar coordonatele s-au mutat în centru.
- 3D la scară ×1.8, clădiri noi pentru fiecare tip, etichete discrete pentru zonele mici.
- Culori mai sobre: bloom slab (prag mare), tone mapping ACES, beculețe calde, lasere doar pe scena principală, fără halouri colorate sub oameni.

## Festival pe malul lacului (pas 2h)
- Inspirat din structura unui festival real lângă lac (doar amplasarea generală, nume și desen ale noastre): `areas` în fixture (lacul, doar decor), Plaja Pink, Scena de pe lac (pe ponton), parcarea lângă camping, shuttle lângă camping.
- Tipurile de zone pentru panou/SOS rămân: entrance, stage (principală), medical, info, food.

## EVE-08 · Lineup, favorite, offline (pas 5)
- **Lineup**: butonul 🎵 de pe hartă → `apps/mobile-web/lineup.html` (lineup.js, lineup-core.js, lineup.css). Date: `packages/contracts/fixtures/lineup.json` (artiști **fictivi**, 5 scene). `GET /api/lineup` pune orele pe ziua curentă a festivalului (Europe/Bucharest; după miezul nopții e tot „ziua de ieri” până la 06:00), ca la prezentare să fie mereu ceva live. Scenele care nu există în graf sunt ignorate.
- **Acum live**: card per scenă cu artistul, egalizator animat, progres, următorul set, „🚶 N min pe jos” (din `/api/routes/plan`, de la `?from=<nod>` sau intrare).
- **Program**: timeline orizontal pe scene cu linia roșie „ACUM”; seturile terminate se estompează, cele live strălucesc.
- **Favorite ★** (localStorage), filtrul „Favorite”, lista „Favoritele mele” cu „în 25 min” / LIVE, **avertizare de suprapunere** între favorite de pe scene diferite, **reamintire** cu 15 min înainte (banner + vibrație).
- „Du-mă acolo” → `./?go=<nodul scenei>` (harta pornește ruta).
- Demo: `lineup.html?at=21:15` sare la altă oră din seară.
- **Offline**: `sw.js` (service worker, întâi rețeaua, apoi ultima versiune salvată) + `offline.js` (banner „Offline · folosesc datele salvate”). Testat: oprești serverul, reîncarci și harta + lineup-ul se deschid. Service worker-ul merge doar pe `localhost`/https, deci pe laptop. Pe telefon prin IP apare doar bannerul, iar lineup-ul folosește ultima copie din localStorage.

## Pas 2i — hartă stil Snap Map / Bump
- Harta pe tot ecranul, butoane plutitoare (3D/2D, 🔥 aglomerație, 🎯 recentrare), avatarul meu sus-dreapta.
- Panou jos glisabil (trage de bara mică): butoanele, rândul cu prieteni („acum”, „3 min”), punctele de întâlnire.
- Tap pe un prieten (în rând sau pe pin în 3D) → card: unde e, de când, baterie, cine mai e acolo, „Du-mă”.
- Tap pe un pin „+N” (2D sau 3D) → lista cu toți cei de acolo; tap pe un nume → cardul lui, cu „‹ Toți” înapoi la listă.
- Pin-uri grupate în 3D („Ioana +2”) când mai mulți prieteni sunt în același loc.
- Lineup: `./?go=<nodeId>` pornește ruta direct; butonul 🎵 deschide `lineup.html?from=<locul meu>`.

## Pas 6 — aglomerație LIVE din telefoane (nu din panou)
- Fiecare telefon trimite anonim, la 10 s, unde e: `POST /api/presence { deviceId, x, y }` (id aleator, fără nume). Serverul păstrează doar ultima poziție, 90 s. Opt-out: bifa „Trimit anonim” din panou (`DELETE /api/presence/:deviceId`).
- `GET /api/presence/heat`: total, oameni pe fiecare loc/alee, nivel (liber/mediu/plin), trend pe 2 min, top zone, puncte gri anonime (cele reale „mișcate” ~1 unitate).
- Aglomerația intră direct în rutare și în punctul de întâlnire (`store.routingGraph()`). Sliderele operatorului rămân override (maximul dintre live și manual). Fără niciun telefon conectat, revin valorile demo.
- Demo: simulator cu 1.600 de oameni virtuali (`crowd-sim.ts`), headliner-ul se mută între scene la 2 min. `CROWD_SIM=off` îl oprește, `CROWD_SIM_COUNT`, `CROWD_SIM_SPEED`; `POST /api/presence/sim { running, count, speed }`.
- Eveniment nou `crowd.updated` (doar numere agregate) când o zonă își schimbă culoarea.
- Pe hartă: buline gri (oameni) care se mișcă live, care sar la scene, căldură pe zone, „🔥 312” peste zonele pline, pastila „LIVE · 1.601”, chip-uri cu zonele pline sus (tap = card zonă).

## Pas 7 — Prieteni / Toată lumea + 🔦 Lanterna gașcii
- Comutator sus: „👯 Prieteni” (doar gașca, fără mulțime) / „🌍 Toată lumea” (bulinele gri, căldura, zonele pline). Se ține minte în localStorage.
- 🔦 pe cardul unui prieten: ecranul clipește într-un cod de 3 culori unic pentru voi doi (ridici telefonul deasupra mulțimii), săgeată spre prieten (busola telefonului dacă există, altfel după hartă), distanță și minute, vibrație, ecranul nu se stinge (Wake Lock). Pe hartă apare un stâlp de lumină deasupra prietenului (3D) sau unde pulsatorii (2D). „Ne-am găsit!” = confetti.
- Momentan lanterna e doar pe telefonul tău. Sincronizarea cu telefonul prietenului se poate face prin WS-ul Anei (eveniment crew.beacon).

## Pas 8 — panou nou + 📍 Aproape + 📌 Locurile mele
- Panoul de jos refăcut: 4 acțiuni rapide (✨ Reunește gașca, 🔦 Lanternă, 📍 Aproape, 👻 Mod fantomă), secțiuni „Gașca ta” și „Locurile mele”. Pe laptop (≥900px) panoul devine coloană în stânga.
- 🔦 Lanterna se pornește din butonul strălucitor de pe hartă, din panou sau din cardul prietenului (alegi pe cine cauți).
- 📍 Aproape: cea mai bună toaletă / apă / mâncare / bar / medical / încărcare, după rută ȘI coadă (sare peste cea plină chiar dacă e mai aproape).
- 📌 Locurile mele: salvezi ⛺ cortul, 🚗 mașina (tap pe hartă), apar ca steaguri în 2D/3D, „Du-mă” oricând. Tap pe un loc de pe hartă = cardul locului.

## Command Center v3 · Festival Ops (pas 6)
- **Bandă KPI live**: oameni pe teren, cea mai aglomerată zonă (cu ▲/▼), zone cu risc în 15 min (roșu când >0), SOS active, ETA mediu echipaje.
- **🔥 Mulțime live** pe hartă: străluciri de căldură per zonă + punctele gri anonime care se mișcă pe alei (din `/api/presence/heat`, telefoane reale + simulare).
- **🔮 Prognoză 15 min** (`apps/command-center/forecast.js`, testat): trendul ultimelor ~2 min + lineup-ul (headliner care urcă pe scenă ×1.8, set nou ×1.35, final de set ×0.65) față de capacitatea zonei. Pentru zonele cu risc: **recomandări cu un click** (operatorul decide):
  - 🛣️ deviază fluxul (pune în ciornă cea mai aglomerată alee spre zonă, doar dacă zona rămâne accesibilă, cu motivul precompletat → „Publică”);
  - 🧑‍🚒 trimite preventiv un echipaj;
  - 📣 anunță publicul despre o scenă liniștită.
- **📣 Anunț către public**: `POST /api/advisories {message ≤140, level info|warning, nodeId?, ttlMin 1-60}`, `GET`, `DELETE /:id`, eveniment `crowd.advisory`. Pe telefon îl afișează `apps/mobile-web/advisories.js` (inclus în lineup și SOS; harta principală îl poate include cu un singur tag).
- **🎛 Simulare mulțime** 100–5000 oameni, Start/Stop (folosește `/api/presence/sim`).
- **⛶ Wall** (tasta W): ecran complet pentru proiector, cu harta mare, KPI mari, prognoză, dispecerat și flux live.
- **⚡ Flux live** cu toate evenimentele de pe eventBus (rute, mulțime, anunțuri, echipaje).
- Echipajele SOS folosesc acum costurile cu mulțimea live, deci ocolesc și aglomerația.
- Lineup: pe fiecare scenă apare „👥 496 · aglomerat ▲”.

## Pas 9 — 🎁 Festival Wrapped (+ meniu ascuns)
- Meniul se ascunde cu ✕ (rămâne „☰ Meniu”), se ține minte.
- 🎁 cercul colorat de lângă logo sau cardul din panou → 8 povești pe ecran plin (ca Instagram/Spotify): km + pași cu mini-harta traseului desenată animat, scena ta (bare), artistul nopții (din lineup), prietenul cu care ai stat cel mai mult + gașca, cea mai mare mulțime în care ai fost (din aglomerația live), ora până la care ai rezistat, persona (🎤 Rândul Întâi / 🦋 Fluturele Social / 🧭 Exploratorul / 🏃 Maratonistul / 🌙 Bufnița) + „📤 Share pe story” (imagine 1080×1920).
- Tap stânga/dreapta = înapoi/înainte, ținut apăsat = pauză. `?wrapped` îl deschide direct (pentru demo).
- Traseul tău se salvează DOAR pe telefon (localStorage). Dacă nu ai încă 2 ore de traseu, se arată o noapte demo construită din lineup-ul real. Logica: wrapped-core.js (+ teste).

## Pas 10 — 🚨 Exercițiu de evacuare (SIMULAT)
- Atenție (manual): aglomerația e orientativă, NU pentru evacuare reală. Funcția e un exercițiu / suport de decizie pentru operator, pornit doar de operator; nu atinge incidentele/guardian-ul lui Cosmin.
- 3 ieșiri de urgență noi pe hartă: Nord, Est, Lac (zone type `exit`, e53-e57).
- `POST /api/evacuate { zoneNodeId, radiusM?, reason? }` (operator), `DELETE /api/evacuate`, `GET /api/evacuate` (oameni în zonă + la fiecare ieșire), `GET /api/evacuate/route?node=` (telefonul). Eveniment `evacuation.drill` (simulated: true).
- Fiecare om din zonă primește ieșirea cu cel mai mic „metri + încărcare” → mulțimea se împarte pe ieșiri. Ceilalți ocolesc zona (alei ×8).
- Telefonul din zonă: ecran verde cu săgeată (busolă), ieșirea și distanța, vibrație; în afara zonei: avertizare și rute ocolitoare. Harta: zona roșie pulsând, stâlpi verzi la ieșiri cu câți oameni au ajuns, bulinele gri curg spre ieșiri.
- Demo: deschide `?operator`, tap pe un loc → „🚨 Exercițiu de evacuare”. (Panoul operatorului poate apela același API.)

## Pas 11 — 🔊 Vibe Radar (harta energiei)
- Ideea: alte hărți arată UNDE e lume; noi arătăm unde e **energie**. Telefonul măsoară cât de tare sari/dansezi (accelerometru, tap-uri sau SPACE; microfonul doar opțional și doar volumul) și trimite DOAR un număr 0-100, anonim, odată cu ping-ul de prezență (`POST /api/presence { ..., energy }`). Niciun sunet, nicio înregistrare.
- `GET /api/presence/heat` are acum `nodes[].energy`, `vibe` (energia festivalului) și `moments`: un loc devine „🔥 moment” când are energie ≥72, minim 15 oameni și a crescut cu ≥18 față de acum ~1 minut; rămâne cât timp energia e sus.
- Simulatorul: la scene oamenii dansează mai tare, la headliner și mai tare, iar la fiecare 45 s vine un „drop” de 15 s → apar momente live.
- Harta: al treilea mod **🔊 Vibe**. Mulțimea se colorează după energie (mov → roz → auriu), oamenii sar în ritm, bare de egalizator și unde pe fiecare loc, artificii deasupra momentelor + chip „X explodează acum · atinge = Du-mă”.
- Butonul 🔊: ecranul Vibe (cifra ta live, zona ta, energia festivalului). Demo pe laptop: click sau SPACE repetat.
- **Pe telefon senzorul merge doar pe HTTPS.** `npm run dev:eve` pornește acum și `https://<IP-laptop>:4443/` (certificat local generat cu `selfsigned`; la avertizare: Avansat → Continuă). Pe iPhone permisiunea „Mișcare și orientare” se cere la tap pe 🔊. Ecranul Vibe spune clar dacă senzorul e activ sau de ce nu merge.

## Pas 12 — 📍 Locație live din GPS (merge și fără internet)
- Butonul 📍 (dreapta sus) pornește GPS-ul (`watchPosition`, precizie mare). Pe telefon merge doar pe https (linkul cu :4443).
- Prima poziție se leagă de locul tău de pe hartă; **🎯 Calibrează** + tap pe un loc = „aici sunt acum”. Scara: **×8 sală** (demo: 10 pași prin sală = 80 m de festival), ×20, sau **×1 real** (la festival).
- Punctul albastru (2D + 3D, cu inel pulsatoriu și precizia ±m) se lipește de alei; locul cel mai apropiat devine „unde sunt” → rutele, punctul de întâlnire și „Aproape” pornesc de unde ești de fapt. Ping-ul anonim de prezență folosește poziția GPS.
- Fără internet: GPS-ul merge (nu are nevoie de net), harta e salvată de service worker (cache v2 cu toate fișierele), chip-ul arată „📴 Offline”, iar poziția se trimite automat când revine semnalul.
- Logica: `gps-core.js` (GPS → hartă, lipire de alei, netezire) + teste.

## Pas 13 — 📴 Mod Fără Semnal: rute pe telefon + 👣 pași și busolă
- **Rute fără net**: `offline-route.js` = același Dijkstra și același punct de întâlnire ca serverul (testat că dă aceleași rute), rulat pe ultima hartă salvată (localStorage + service worker). `api.js` trece singur pe varianta locală când nu e rețea; mesajul arată „📴 calculat pe telefon, fără net”.
- **Fără GPS** (mulțime, cort, sală): `pdr-core.js` numără pașii din accelerometru (vârfuri, min. 280 ms între pași) și ia direcția din busolă (iPhone `webkitCompassHeading`, Android `deviceorientationabsolute`); fiecare pas mută punctul 0,7 m × scara, lipit de alei.
- Chip-ul 📍: **📍 auto** = GPS când are precizie ≤30 m și e proaspăt, altfel pași; **👣 doar pași** = forțat (perfect pentru demo în sală). 🎯 Calibrează pune punctul unde atingi.
- **🤝 Pactul gașcii** (card în panou): loc + oră „dacă ne pierdem”, salvat pe telefon (localStorage) și trimis gașcii ca link `?pact=nod@HH:MM` (Web Share / copiere). Pe hartă: inel + rază verde-mentă și chip cu numărătoare inversă; cu ~5 min înainte să trebuiască să pleci (metri pe ruta offline / 65 m/min) telefonul vibrează: „Pornește spre…”. Tap pe chip = ruta (merge și fără net).

## SOS fără semnal (pas 7)
- Dacă trimiterea pică din lipsă de rețea, SOS-ul **rămâne în coadă**: card mare „FĂRĂ SEMNAL · SOS ÎN AȘTEPTARE” cu problema și locul (de arătat unui steward), apoi **reîncercare automată** la 5 s și la evenimentul `online`, cu același `clientRequestId` (nicio dublură).
- „💡 Ecran intermitent”: ecranul clipește alb/roșu pe tot ecranul ca să te găsească echipa în mulțime (wake lock).
- Testat cu Playwright: offline → card; online → SOS-ul pleacă singur și pornește echipajul.

## Pas 14 — 🔌 Legat de backend-ul Anei (date reale)
- Backend-ul Anei (main, 1f2ab49) e adus în `eve`. **`npm run dev:full`** = `createApp` al Anei (SQLite, auth cu token, WebSocket `/ws`, `/health`, `/api/demo/state|reset`) + modulele noastre prin `registerModule(ctx)` + aplicația și panoul pe același port: `http://localhost:4000/`, telefon `https://<IP>:4443/` (WS merge și pe https).
- `route.published` actualizează și starea centrală a Anei (`routeVersion`, `closedEdges`); `demo.reset` resetează și harta.
- Telefonul folosește automat WebSocket-ul Anei (detectat din `/health`), altfel polling; fiecare eveniment WS e trimis și ca `window` event `festival:event`.
- Auth: telefonul trimite `Authorization: Bearer dev-participant-token` (sau `dev-operator-token` cu `?operator`); rutele de operator cer token de operator.
- Teste: `npm test` (vitest, ale noastre) și `npm run test:ana` (node:test, ale Anei); `npm run test:all` = ambele. Necesită Node ≥ 22.13 (SQLite din Node).
- `npm run dev:eve` (serverul nostru mic, fără SQLite) merge în continuare.

## Pas 15 — 👥 Gașcă reală (cod PINK-XXXX)
- Butonul **👥 Gașcă reală** (lângă „Gașca ta”): creezi gașca → cod `PINK-XXXX` + 📤 Invită (link `?crew=COD`); prietenii intră cu codul. În gașca reală, prietenii inventați dispar și vezi doar oameni adevărați, live (GPS / pași), cu punct de întâlnire calculat pentru ei.
- API (`crew/groups.ts` + `groups.router.ts`): `POST /api/crew/groups`, `POST /:code/join`, `GET /:code?me=`, `PUT /:code/members/:id` (max 1/1,5 s), `DELETE /:code/members/:id`, `PUT /:code/pact`. Salvat în baza Anei (`db.collection('crews')`), eveniment WS `crew.updated` (doar cod + versiune, fără coordonate).
- Confidențialitate: doar membrii văd pozițiile; 👻 mod fantomă = fără poziție; >2 min fără semnal = „veche”, >10 min = offline (poziția nu se mai arată). Id-ul din gașcă e separat de id-ul anonim al aglomerației.
- Pactul gașcii se sincronizează la toată gașca (cel mai nou câștigă) și rămâne salvat offline pe fiecare telefon.
- Prietenii inventați nu mai apar implicit (doar cu `?demo`); fără gașcă reală ești doar tu + bula „➕ Adaugă prieteni”. Mulțimea simulată rămâne.
- Test real fără oameni virtuali: PowerShell `$env:CROWD_SIM="off"; npm run dev:full` (sau Stop din panoul operatorului).

## Pas 16 — 🧭 Explorează (standuri, filtre, pin-uri)
- Inspirat din funcțiile standard ale hărților de festival (căutare + filtre + pin-uri pe categorii), cu date și design proprii: 51 de standuri **fictive** în `packages/contracts/fixtures/stands.json` (12 categorii), `GET /api/stands`.
- În panou: căutare (fără diacritice, și pe etichete ca „vegan”), filtre pe categorii, listă sortată după minute de mers + coadă. Pin-uri colorate în 2D (se pot atinge) și 3D (mari când filtrezi).
- În plus: **coada estimată live** din aglomerația anonimă (`explore.js`, testat) și **minutele de mers** pe ruta offline; „Du-mă” merge și fără net (standurile sunt salvate pe telefon).
- Buton ◎ „Unde sunt eu”.
- **🔦 Lanterna sincronizată** (gașca reală): când pornești lanterna pe un prieten, telefonul lui se deschide singur pe ecranul „X te caută!” și clipește în **exact aceleași culori** (codul e calculat din id-urile reale ale amândurora). „Ne-am găsit!” pe oricare telefon oprește lanterna la amândoi, cu confetti. `PUT /api/crew/groups/:code/beacon {me, to|null, found?}`.
- Reparat: lanterna închisă imediat după pornire lăsa raza pe hartă (pornirea asincronă continua după închidere).

## 🔐 Cont email + PIN + cod de confirmare
- `POST /api/crew/account/login {email, pin}`: cont nou -> 202 `{needsVerify, sentBy: 'email'|'terminal'}`; cont confirmat -> 200 + token.
- `POST /api/crew/account/verify {email, code}` -> 201 + token. Cod de 6 cifre, valabil 15 min, maxim 5 încercări.
- Email real: `SMTP_USER` / `SMTP_PASS` în `.env` din rădăcină (vezi `.env.example`). Fără ele, codul se afișează în terminalul `npm run dev:full`.
- Fără SMTP (sau `EMAIL_CODE=off`) contul se face direct, fără cod; cu SMTP (sau `EMAIL_CODE=on`) se cere codul de pe email.
- Organizatori: `/accounts.html?operator` (lista conturilor, export CSV), API `GET /api/crew/accounts` doar cu token de operator, fără PIN-uri/hash-uri.
- Cont = email + parolă (min. 6 caractere; PIN-urile vechi de 4 cifre încă merg). Cu SMTP: mail cu buton „✅ Confirmă contul” (`GET /api/crew/account/confirm?email&code`) + cod; contul intră în baza de date DOAR după confirmare (până atunci stă în memorie 15 min). Aplicația face poll la login (`poll: true`) și te conectează singură.
