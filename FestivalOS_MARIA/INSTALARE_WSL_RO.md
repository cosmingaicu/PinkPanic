# INSTALARE / WINDOWS + WSL — FESTIVALOS MARIA

Arhiva principală are folderul-rădăcină `FestivalOS_MARIA`.

1. Fă backup folderului vechi `D:\Hackstage\PinkPanic\FestivalOS_MARIA` (de exemplu `FestivalOS_MARIA_BACKUP`). Nu șterge `.git` din `PinkPanic`; nu este inclus în această arhivă.
2. Extrage arhiva în `D:\Hackstage\PinkPanic`. Windows va suprapune fișierele Mariei; verifică dacă ai editări personale înainte de suprascriere.
3. Deschide terminalul WSL:

```bash
cd /mnt/d/Hackstage/PinkPanic/FestivalOS_MARIA
node -v                 # v20+; v22 recomandat
npm run check
npm test
npm start
```

4. În Chrome/Edge deschide `http://localhost:4173`.
5. Testează: Avatar Builder → Save → Cinematic Form → Premium Lab → Generate → Takeover → Moderator Demo.
6. Pentru AI real: `cp .env.example .env`, pune `OPENAI_API_KEY` și opțional `MESHY_API_KEY` în `.env`, repornește serverul. Nu trimite cheile în chat și nu le comite.
7. Dacă nu ai internet, deschide `AVATAR_DEMO_STANDALONE.html`. Preview-ul premium offline este **DEMO PRESET**, nu AI real.

**FĂRĂ Stripe, plăți sau abonamente.** Pentru Unity, `GET /api/premium/jobs/:id/bundle` produce pachetul Miruna. Verificarea rigului se face în Unity de Miruna.
