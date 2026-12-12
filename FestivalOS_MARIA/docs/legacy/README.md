# FestivalOS 4.0 — Începe cu [START_AICI.md](START_AICI.md). Pentru coregrafie vezi [Atlas/IMPORT.md](Atlas/IMPORT.md). Secțiunile de mai jos sunt istoricul versiunilor anterioare.

# FestivalOS 3.1 · Fantasy

Rulează `npm start` și deschide http://localhost:4173. În TAKEOVER, butonul LOOK comută între Fantasy și Chrome. Fantasy este aspectul inițial. La secundele 6–12 palmele declanșează fisuri în sticlă. La secunda 12 camera trece în arenă. În Premium Lab, portretul demonstrativ folosește WebGL dacă este disponibil, cu ilustrația SVG ca rezervă. O imagine AI generată separat poate avea alt aspect.

Modul portrait.js construiește suprafața feței. crystal.js animă fisurile și fragmentele. Randările previews/Fantasy.png și previews/Fantasy_drop.png provin din OpenGL ES software. Nu sunt capturi din Chrome. Versiunea 3.1 are 29 de teste Node. Informațiile de mai jos despre versiunea 3.0 descriu baza proiectului.

Referințe de producție pentru scară, perspectivă și sincronizare muzicală

- https://www.j.studio/guts/built-for-the-big-screen/
- https://woodblock.tv/anyma-sphere/

# FESTIVALOS / MARIA MODULE — COMPLETE PREMIUM + TAKEOVER

**Version 3.0 — HACKSTAGE 2026**  
Node.js 22+ (v3 tested with Node 24.24.0). No `npm install` required.  
**No Stripe. No prices. No checkout. No payments.**

See [TAKEOVER v3 — instalare, verificări și limite](docs/TAKEOVER_V3_RO.md). Older delivery notes, QA reports and numbered screenshots describe v2.

## Start in WSL (Windows D: drive)

```bash
cd /mnt/d/Hackstage/PinkPanic/FestivalOS_MARIA
node -v
npm start
```

Open **http://localhost:4173** in Chrome/Edge. Keep the terminal open. Stop with `Ctrl+C`.

If you only want a frontend demo **without internet or Node**, open `AVATAR_DEMO_STANDALONE.html` in a browser. This standalone file uses a **DEMO PRESET**, with local procedural 3D and no external generation.

## What's inside

- **BASIC AVATAR**: original 2D social-cartoon editor, 8 base styles, 8 customization categories, Save/Load, PNG/JSON, 3 Unity JSON fixtures.
- **CINEMATIC FORM**: 4 preset styles and Before/After visual demonstration.
- **PREMIUM LAB**: premium UI, basic image as AI input, safe server-side provider configuration, job status/polling, real AI PNG when configured, cinematic chrome humanoid demo otherwise.
- **GENERATE 3D + SKELETON**: optional Meshy API v2 image-to-3D and Mixamo-type rigging requests. Real provider output is **not automatically Unity compatible**.
- **UNITY HANDOFF**: export ZIP with AvatarSpec, manifest, README, generated premium PNG if available; optionally includes actual GLB files downloaded from Meshy signed URLs if reachable. The full model download can be large. Meshy download URLs are also available on screen.
- **ENTER THE TAKEOVER**: 30-second WebGL show, procedural performer, synthesized music, Canvas fallback, avatar submission, demo moderator approve/reject.
- **AVATAR APIs**: kept independent from Ana's shared server and database.
- **TESTS**: `npm test` / `npm run check` / `npm run bundle:offline`.

## Configuration for REAL AI (optional)

Without keys, you get a usable, clearly marked **DEMO PRESET**. To call real providers, first obtain API keys from those providers. Image generation incurs separate API usage costs.

1. Copy template: `cp .env.example .env`
2. Edit `.env` locally, never share it:

```dotenv
PORT=4173
OPENAI_API_KEY=your_real_openai_api_key
OPENAI_IMAGE_MODEL=gpt-image-2.6-sunburst
MESHY_API_KEY=your_real_meshy_api_key
```

3. Restart `npm start` (environment values load at process startup).
4. In the app: **AVATAR BUILDER** → Save → **PREMIUM LAB** → Choose style → **GENERATE MY PREMIUM ALTER EGO**.
5. After a successful AI image, optionally click **GENERATE 3D + SKELETON**, then confirm API credit use.
6. Wait for 3D and rigging status. Download GLB / export handoff ZIP for Miruna.

There is **no front-end API key field**: secrets stay in `.env` on the server. With ChatGPT Plus, an OpenAI API key/billing is a separate setup; an account subscription alone does not grant API quota.

### AI realities / limitations

- We use the officially documented OpenAI `POST /v1/images/edits` endpoint (reference PNG + server prompt).
- We use Meshy API v2 `POST /openapi/v2/image-to-3d`, `POST /openapi/v2/rigging`, `GET /openapi/v2/tasks/:id`.
- Provider API calls were tested with injected mock responses, **not real credentials**. Real endpoint availability, quality and costs depend on the provider account.
- A generated **image != mesh != skinned humanoid != Unity-validated dancing avatar**. The local stage animates a procedural character independently.
- If Meshy rejects or fails rigging, the unrigged mesh and premium PNG can still be supplied as reference.
- Generation tasks are stored in the local development JSON repository. The server process must stay running while the image API call executes; an interrupted external image request cannot automatically resume.

## API summary

See `docs/PREMIUM_API.md` and `docs/API.md`.

```text
GET  /api/health
GET  /api/avatars/options
POST /api/avatars
GET  /api/avatars/:id
PATCH /api/avatars/:id
POST /api/avatars/:id/cinematic             (DEMO PRESET)
POST /api/submissions                        (requires consent)
GET  /api/submissions
PATCH /api/submissions/:id                   (moderator)

GET  /api/premium/config
GET  /api/premium/status?avatarId=...
POST /api/premium/generate                   (reference PNG + AvatarSpec)
GET  /api/premium/jobs/:id                   (job status / mesh polling)
GET  /api/premium/assets/:id                 (real generated PNG only)
POST /api/premium/jobs/:id/mesh              (provider credits confirmation)
GET  /api/premium/jobs/:id/handoff           (manifest JSON)
GET  /api/premium/jobs/:id/bundle            (ZIP for Miruna)
```

## Quality checks

```bash
npm run check
npm test
npm run bundle:offline
```

**Local verification in this delivery:** JS syntax pass; **19/19 Node tests** (avatar, moderation, premium, mock providers, HTTP, ZIP); offline Chromium UI checks (8 basic presets, 4 premium styles, button interactions, no JS exceptions, 390 px responsive no horizontal overflow). Local HTTP `/api/health` returns 200. See `docs/QA_REPORT.md` for precise scope.

## Respect the team branches

Only edit and commit the `FestivalOS_MARIA` module under the `maria` branch of the team repository. The ZIP is a **local export**, not a GitHub branch or commit. Ana supplies real authentication, central server/DB/deployment. Unity integration is optional. Eve and Cosmin modules are untouched.

**Important security:** `services/api/dev-server.js` uses `X-Demo-User` and `X-Demo-Role` for local testing, which can be spoofed. **Never expose this demo server publicly or deploy it as production authentication.**
