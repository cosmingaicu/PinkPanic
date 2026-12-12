# QA REPORT / FESTIVALOS MARIA PREMIUM 2.0

Date: 12 December 2026. Runtime in builder container: Node.js v22.

## Executed (PASS)

- `npm run check`: all modified JS files parsed successfully.
- `npm test`: **19/19** tests passed (avatar CRUD, contract validation, ownership, cinematic demo, submit/moderation, mock providers, 3D rigging state, HTTP routes, PNG assets, ZIP handoff and safe signed-URL mock download).
- `npm run bundle:offline`: generated offline standalone from the actual source modules.
- Chromium offline interactive smoke via Playwright: 8 basic style presets, basic SVG, premium page and 4 premium style choices, actual stage transition, click GENERATE in offline mode → honest DEMO label, export button, no JavaScript exceptions, mobile 390px no horizontal overflow.
- Local Node demo API `/api/health`: HTTP 200.
- Additional real local HTTP smoke: `POST /api/avatars` → `POST /api/premium/generate` → `GET /api/premium/jobs/:id` (image_ready / DEMO_PRESET) → `GET /api/premium/jobs/:id/bundle` (ZIP valid with manifest and AvatarSpec); static frontend and `js/premium.js` both HTTP 200.

## NOT verified live

- OpenAI **real external image generation**: requires a user's `OPENAI_API_KEY` and active network connection. Tested provider request shape with mocked HTTP responses only.
- Meshy **real external image-to-3D / rigging**: requires user's `MESHY_API_KEY` and active network connection. Tested request shape + task lifecycle with mocks only.
- No real Unity import, skeletal compatibility, skinning, dancing, retargeting, shared show, or WebSockets from Miruna's actual scene was tested.
- Production authentication and central database not integrated. Local demo uses spoofable `X-Demo-User` and `X-Demo-Role` headers. DO NOT publish it unprotected.
- No payment functions (by user request).

## Known caveats

- Original browser avatar preview uses local procedural SVG, not Bitmoji or licensed assets.
- Chrome humanoid fallback is a **2D vector concept**, not a generated/rigged 3D model.
- Meshy signed URLs expire. Download and preserve the GLB before expiry; ZIP bundle includes models when reachable.
- AI output quality and exact likeness to the original are probabilistic, not guaranteed.
- Interruption during an in-flight image request may leave the job in a `generating_image` state; restart the server and generate a new job after checking API billing.
- Some browsers disallow JS in file previews; open the standalone as a normal browser file, or start the local Node server.
