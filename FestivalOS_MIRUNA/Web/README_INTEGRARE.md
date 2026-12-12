# Integrarea robotului în aplicația de avatar

Pentru colega care face aplicația. Robotul (statuia care dansează pe muzică) e un build Unity pentru Web. Aplicația îl include ca **iframe** și îl controlează prin **câteva funcții JavaScript**. Merge în orice framework (React, Vue, Next, HTML simplu).

## 1. Ce primești
```
raveavatar/              ← build-ul Unity (îl face colegul din Unity: Tools ▸ Rave Avatar ▸ 4, apoi Build)
  index.html
  Build/…
raveavatar-sdk.js        ← fișierul de inclus în aplicație
exemplu-integrare.html   ← pagină de test, cu toate butoanele
```
Le pui pe site, de exemplu în `public/` la React/Next, ca să fie la `/raveavatar/index.html` și `/raveavatar-sdk.js`.

## 2. Cod minim
```html
<div id="robot" style="width:100%;height:70vh"></div>
<script src="/raveavatar-sdk.js"></script>
<script>
  const robot = RaveAvatarScreen.mount(document.getElementById("robot"), {
    src: "/raveavatar/index.html",
    background: "#140c22",   // culoarea de fundal a aplicației, ca robotul să pară parte din interfață
    interval: 10             // secunde per persoană în coadă
  });

  // când utilizatorul apasă „Create avatar” / „Transform my alter ego”:
  // al doilea parametru = desenul avatarului (același ca la „EXPORT AVATAR - PNG”):
  // un <canvas>, un <img> sau direct canvas.toDataURL("image/png")
  robot.showAvatar(avatarJson, avatarCanvas);

  // butonul de muzică (TREBUIE apelat dintr-un click — regula browserelor):
  musicButton.onclick = () => robot.startMic();
</script>
```
**React:** apelezi `mount` într-un `useEffect` pe un `ref` și păstrezi obiectul întors într-un `useRef`.

## 3. Funcții
| Funcție | Ce face |
|---|---|
| `showAvatar(json, imagine)` | arată avatarul **acum** (persoana care tocmai și l-a creat) și îl pune în coadă. `imagine` e opțională, dar cu ea robotul arată ca persoana |
| `enqueue(json, imagine)` / `enqueueMany([...])` | adaugă în coadă; fiecare persoană stă `interval` secunde, schimbarea cade pe muzică. În `enqueueMany`, imaginea stă în câmpul `image` al fiecărui obiect |
| `attachImage(id, imagine)` | imaginea vine mai târziu decât JSON-ul: o legați de persoana `id` |
| `next()`, `clearQueue()` | persoana următoare / golește coada |
| `setQueueInterval(sec)`, `setQueueEnabled(bool)` | durata per persoană / oprește rotirea |
| `startMic()`, `stopMic()` | ascultă muzica din cameră (cere permisiune; doar pe **HTTPS**) |
| `setAudioMode("demo")` | piesa demo, fără microfon (pentru test) |
| `setBackground("#hex")` | fundalul, după tema aplicației |
| `setSkinStyle("neon" \| "hologram" \| "marble")` | neon lizibil (implicit), hologramă transparentă sau statuie de marmură |
| `on(eveniment, cb)` | `ready`, `avatarShown` {name, id, index, count}, `queueChanged`, `imageFailed` {id}, `section` (Groove/Breakdown/Build/Drop), `tempo` {bpm}, `mic`, `needsMicrophone` |

### Ce face Unity cu imaginea (totul local, fără servicii externe)
1. Găsește fundalul (transparența PNG-ului sau culoarea de la margini), fața (pielea), părul (sau căciula), gâtul și umerii.
2. Proiectează fața desenată (ochi, ochelari, pistrui, gură) pe capul robotului și hanoracul pe piept; brațele și restul corpului primesc culorile citite din desen.
3. Construiește părul ca volum 3D din conturul lui: breton, șuvițe, păr lung apar cum au fost desenate, iar spatele capului e completat.
4. Durează câteva milisecunde, deci schimbarea la fiecare 10 secunde rămâne instantă.

**Cea mai bună imagine:** avatarul din față, cap + umeri, cu **fundal transparent** (PNG). Merge și cu fundal colorat (gradient), dar transparența e cea mai sigură. Mărime ideală: 400–1000 px lățime.

**Formatul JSON:** Unity recunoaște automat câmpurile după nume: `hair.style` / `hair.color`, `glasses` (sau gear/eyewear), `freckles`, `skinTone`, culoarea din `outfit` / `hoodie`, `aura` (culoarea glow-ului), `universe` (raver, cyber, punk…), `nickname`, `eyes.color`, barbă (`beard`: stubble / mustache / goatee / full), pe cap (`hat`: cap / beanie / bucket_hat / bandana + `hatColor`), `headphones`, `chain`, `earrings` și un `id` (ca aceeași persoană să nu apară de două ori). Culorile pot fi `#hex`, `rgb()` sau `hsl()`. Dacă JSON-ul vostru arată altfel, trimiteți un exemplu și ajustăm potrivirea.

## 4. Ecranul mare cu toată lumea (opțional)
Dacă oamenii își fac avatarul **pe telefonul lor**, iar coada trebuie să apară pe **un ecran comun**, avatarele trebuie salvate pe un server. Exemplu cu Supabase:
```sql
create table avatars (id uuid primary key default gen_random_uuid(), created_at timestamptz default now(), avatar jsonb not null);
alter table avatars enable row level security;
create policy "oricine adaugă" on avatars for insert to anon with check (true);
create policy "oricine citește" on avatars for select to anon using (true);
```
- **Aplicația**, la „Create avatar”: `supabase.from("avatars").insert({ avatar: { ...avatarJson, image: canvas.toDataURL("image/png") } })`. Imaginea poate sta direct în JSON (câteva sute de KB) sau în Supabase Storage, cu link-ul în câmpul `image`.
- **Ecranul mare** are două variante:
  - în Unity, pe obiectul **App**: `Remote Feed Url` = `https://<proiect>.supabase.co/rest/v1/avatars?select=*&order=created_at.asc`, `Remote Header Name` = `apikey`, `Remote Header Value` = cheia anon;
  - sau din pagina ecranului mare: citești tabelul (realtime) și apelezi `robot.enqueue(row.avatar)` pentru fiecare rând nou.

## 5. De știut
- **Prima încărcare** durează câteva secunde (zeci de MB), apoi totul rămâne în cache.
- **Microfonul** merge doar pe HTTPS și după un click. Dacă browserul blochează sunetul, pe robot apare automat butonul „🎧 Atinge ca robotul să asculte muzica”.
- **Pe telefon** rezoluția e redusă automat, ca să meargă fluent.
- **Ce afișează iframe-ul:** doar robotul, fără butoane, pe fundalul ales. Restul interfeței rămâne a aplicației.

## 6. FestivalOS (aplicația Mariei, repo PinkPanic)
Unity citește direct formatele din `FestivalOS_MARIA/packages/contracts`:
- **AvatarSpec v1/v2** (`hairId`, `skinToneId`, `eyeColorId`, `outfitId`, `accessoryIds`, `hairColor`, `accentColor`, `details`…). Merge cu `showAvatar(spec)` / `enqueue(spec)`;
- **lotul pentru scenă** `FESTIVALOS_STAGE_BATCH_1` (până la 10 persoane), cu `robot.loadBatch(batch)`. Lotul înlocuiește coada, iar fiecare persoană stă `interval` secunde, în ordinea `position`.

Fără cod în pagină: în Unity, pe obiectul **App**, `Festival Os Server` = `http://localhost:4173`. Unity întreabă la 3 s `GET /api/submissions?status=live` și, când moderatorul apasă GO LIVE pe un lot, îl pune pe ecran. (Folosește headerele demo `X-Demo-Role: moderator`, deci merge doar cu serverul local de test.)
