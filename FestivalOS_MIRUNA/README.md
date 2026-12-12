# FestivalOS · MIRUNA — robotul care dansează pe muzică (Unity)

Partea de Unity din FestivalOS: un singur robot (Y Bot, Humanoid) care ascultă muzica din sală prin microfon, îi detectează BPM-ul și secțiunile (groove, breakdown, build, drop) și dansează pe ele. Pe robot apar, pe rând, avatarele oamenilor din aplicația Mariei (`FestivalOS_MARIA`), câte 10 secunde fiecare.

## Ce e în folder

```
FestivalOS_MIRUNA/
├── Unity/Assets/RaveAvatar/      scripturi, shadere, meniul Tools ▸ Rave Avatar
├── Unity/Assets/WebGLTemplates/  pagina build-ului Web (pentru iframe în aplicație)
├── Web/                          raveavatar-sdk.js + exemplu + README_INTEGRARE.md
├── Exemple_avatare/              JSON-uri de test (format liber)
└── README_UNITY.md               ghidul complet (setup, cum funcționează, reglaj, limitări)
```

**Nu sunt în Git** (licență Mixamo / fișiere mari): `Models/` (Y Bot), `Animations/` (dansurile), `Audio/`. Le descarci de pe mixamo.com după `README_UNITY.md`, secțiunea 2.

## Cum îl pornești

1. Unity 6 (sau 2022.3 LTS), proiect nou **Universal 3D (URP)**.
2. Copiază `Unity/Assets/RaveAvatar` și `Unity/Assets/WebGLTemplates` în `Assets/` din proiect.
3. Pune Y Bot în `Assets/RaveAvatar/Models/` și dansurile în `Assets/RaveAvatar/Animations/`.
4. **Tools ▸ Rave Avatar ▸ Setup complet**, apoi Play.

## Legătura cu aplicația Mariei

Unity citește exact contractul din `FestivalOS_MARIA/packages/contracts`:

| Ce vine de la Maria | Cum ajunge în Unity |
|---|---|
| AvatarSpec v1/v2 (un avatar) | `FestivalSpecMapper`: ID-urile (`hairId`, `skinToneId`, `eyeColorId`, `outfitId`, `accessoryIds`, `details`) devin păr, culori, ochi, haine și accesorii pe robot; `accentColor` devine glow-ul |
| Lotul `FESTIVALOS_STAGE_BATCH_1` (max. 10) | înlocuiește coada; fiecare persoană stă 10 s, în ordinea `position` |
| Serverul demo (`npm start`, port 4173) | App ▸ `Festival Os Server` = `http://localhost:4173`: Unity ia singur lotul LIVE din `GET /api/submissions?status=live` |
| Fișiere exportate | `stage_batch.json` sau un AvatarSpec pus în Downloads cât rulează Play |
| Pagina web | `robot.loadBatch(batch)`, `robot.showAvatar(spec)` prin `Web/raveavatar-sdk.js` |

Headerele `X-Demo-User` / `X-Demo-Role: moderator` sunt cele de test ale serverului demo. În producție, autentificarea vine din backendul Anei.

**ID-uri fără piesă 3D încă:** `halo`, `antenna`, `horns` (ignorate), `mask` (bandană). `variant: LYRA` folosește același corp ca ATLAS.

## Ce nu face (încă)

- Un singur robot pe ecran, prin rotație. `StageAvatarManager` din `FestivalOS_MARIA/Atlas/Unity` presupune 10 personaje simultan; nu e implementat aici.
- Codul n-a fost compilat decât în Unity-ul Mirunei pentru versiunile anterioare. Modificările pentru FestivalOS (mapper, lot, feed) sunt verificate ca sintaxă, nu rulate în Unity.
