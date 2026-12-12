# FallGuard în PINK PANIC (a 3-a sursă de SOS: senzori)

SOS-ul din PINK PANIC vine din 3 locuri:
1. 📱 **Aplicație**: omul apasă SOS (`apps/mobile-web/sos.html`)
2. 📷 **Camere**: detecția lui Cosmin (`gaicu/`), legată prin `CAMERA_URL`
3. 📳 **Senzori**: căderea simțită de telefon (acest proiect, FallGuard)

## Ce e aici
- `user/mobile/`: aplicația Flutter originală FallGuard (accelerometru + giroscop, alertă prin socket/email).
  Numerele de telefon și IP-urile au fost înlocuite cu valori de test.
- `web/backend/`: serverul Express + MongoDB original (bătrâni, îngrijitori, alerte, email + SMS).
  Parolele NU mai sunt în cod: copiază `web/backend/.env.example` în `.env` și completează.
- `web/frontend/`: panoul React adaptat la PINK PANIC (temă întunecată roz, română, fără secțiunea de articole).
  Rulare: `cd web/frontend && npm install && npm run dev` (API: `VITE_API_URL`, implicit http://localhost:3000/api).

## Cum e folosit în aplicația de festival
Algoritmul FallGuard (filtru low-pass pentru gravitație + accelerație liniară > 10 m/s²) e portat în
`apps/mobile-web/fall-core.js` și adaptat pentru festival: cere și cădere liberă, rotire bruscă și ~2 s de
nemișcare după impact, ca săriturile de la concert să nu declanșeze alarma. `apps/mobile-web/fall.js`:
comutator „📳 Detectare cădere” în panou → ecran „Ai căzut?” 15 s → SOS automat în `/api/sos`
(reporterId `fall-…`), vizibil în Command Center și în modul prezentare (`/?wall`).

Proiectul original: README-ul inițial era „NoiBemSpargemPahare”.
