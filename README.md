# PINK PANIC · FestivalOS

> Aplicația care ține gașca împreună și în siguranță la festival: hartă 3D live, prieteni pe hartă, trasee inteligente și SOS din 3 surse (aplicație, camere, senzor de cădere), cu panou pentru organizatori.
>
> *A festival companion app: live 3D map, friends on the map, smart routing and SOS from the app, AI cameras and fall sensors, plus an operator command center.* Built in one weekend at **HackStage 2026**.

## Ce face

**Pentru participanți** (`apps/mobile-web`, PWA, merge și ca „aplicație” pe ecranul telefonului)
- **Hartă 3D live** a festivalului: scene, mâncare, toalete, aglomerație în timp real, căutare de standuri.
- **Gașca ta**: creezi un grup cu un cod (`PINK-XXXX`), prietenii apar pe hartă cu avatarul lor; „Reunește gașca” calculează cel mai bun loc de întâlnire.
- **Lanterna gașcii**: toți prietenii primesc aceleași culori pe ecran ca să vă găsiți în mulțime.
- **GPS + mod fără semnal**: harta, traseele și întâlnirea merg și offline; pașii sunt numărați când GPS-ul nu prinde.
- **Vibe Radar**: energia mulțimii (anonim) colorează harta și anunță „momentele” de la scene.
- **SOS fără greșeli**: glisezi, ai 5 secunde să anulezi; gașca și echipajele primesc locul tău.
- **Detecție cădere**: dacă telefonul simte o cădere și nu răspunzi în 15 s, pleacă SOS automat.
- **Festival Wrapped**: povestea nopții tale, gata de share.

**Pentru organizatori** (`apps/command-center`)
- **Festival Ops**: KPI-uri live, heatmap, prognoză 15 minute, recomandări (deviere, stewarzi, anunțuri).
- **SOS primite** din aplicație, de la camere și de la senzori, cu trimiterea celui mai apropiat echipaj dintr-un click.
- **Îngeri**: voluntari/echipaje care primesc alerta pe telefon și pornesc spre persoană (`echipaj.html`, `inger.html`).
- **Închideri de rute**: închizi o alee, telefoanele primesc imediat traseele noi.
- **Wall mode** (`/?wall`): ecranul mare cu harta 3D, alertele și clipul camerei.

**Cele 3 surse de SOS**
1. Aplicația (`apps/mobile-web/sos.html`)
2. Camere cu detecție de bătaie / îmbulzeală (`gaicu/`, legate prin `CAMERA_URL`)
3. Senzorul de cădere (`apps/mobile-web/fall.js`, pornit din FallGuard: `FestivalOS_FALLGUARD/`)

## Pornire rapidă

Ai nevoie de **Node.js 22.13+** (pentru `node:sqlite`).

```sh
npm run dev:full
```

Apoi deschide:

| Ce | Link |
|---|---|
| Aplicația participantului | http://localhost:4000/ |
| Panoul organizatorului | http://localhost:4000/command-center/ |
| Wall (ecran mare) | http://localhost:4000/?wall |
| Telefonul echipajului | http://localhost:4000/echipaj.html |
| Program (lineup) | http://localhost:4000/lineup.html |

Pe telefon (același Wi-Fi) folosește adresa `https://<IP-laptop>:4443/` afișată în terminal (HTTPS e necesar pentru GPS și senzori).

### Pe orice telefon, prin tunel (fără același Wi-Fi)

Cu un tunel Cloudflare, aplicația primește un link public HTTPS, deci merg GPS-ul, senzorii și instalarea ca aplicație pe telefon.

1. Instalează `cloudflared` (Windows: `winget install Cloudflare.cloudflared`, macOS: `brew install cloudflared`).
2. Cu serverul pornit (`npm run dev:full`), într-un al doilea terminal:

   ```sh
   cloudflared tunnel --url http://localhost:4000
   ```

3. Deschide pe telefon linkul `https://....trycloudflare.com` afișat în terminal (panoul e la `.../command-center/`).

**Test offline:** deschide aplicația o dată cu net (se salvează harta), apoi pune telefonul pe modul avion. Harta, traseele, punctul de întâlnire și locația (GPS / pași) merg mai departe, iar SOS-ul se pune la coadă și pleacă singur când revine semnalul.

Opțional, în `.env` din rădăcină (vezi `.env.example`): `SMTP_USER` / `SMTP_PASS` pentru mailul de confirmare a contului, `CAMERA_URL` pentru camerele reale, `CROWD_SIM=off` ca să oprești mulțimea simulată.

## Teste

```sh
npm test          # testele aplicației (vitest)
npm run test:ana  # testele backend-ului central (node:test)
npm run typecheck
```

## Structura

```
apps/mobile-web/        aplicația participantului (vanilla JS + three.js, PWA)
apps/command-center/    panoul organizatorului
services/api/           backend central: SQLite, autentificare, WebSocket, SOS, îngeri, camere
  src/modules/routing   hartă, Dijkstra, închideri de rute, mulțime live, echipaje, evacuare (drill)
  src/modules/crew      gașca, conturi, punct de întâlnire
packages/contracts/     tipuri comune, graful festivalului, schema evenimentelor
gaicu/                  detecția pe camere (Python/FastAPI)
FestivalOS_MARIA/       Avatar Studio (avatarele din aplicație)
FestivalOS_MIRUNA/      robotul Unity care dansează pe muzică, cu avatarele oamenilor
FestivalOS_FALLGUARD/   FallGuard: detecția căderilor (Flutter + backend)
docs/                   documentație pe module
```

Fiecare folder are propriul README cu detalii.
