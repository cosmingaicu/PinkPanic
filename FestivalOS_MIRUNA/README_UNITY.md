# Rave Avatar — umanoid holografic care dansează pe beat (Unity, URP)

Prototip pentru Hackstage. Utilizatorul își face un avatar simplu (păr, ochelari, pistrui, hanorac, ton de piele, glow). La „PUNE-MĂ PE ECRAN”, același avatar devine un umanoid 3D uriaș, holografic, în stilul Anyma, care dansează pe ritmul melodiei, cu lasere, fum, ecran LED, silueta DJ-ului în față și publicul jos.

**Arhitectura:** un singur corp umanoid de bază (Humanoid) și un singur Animator Controller, pentru toți utilizatorii. Personalizarea vine din piese generate procedural, culori pe regiuni ale corpului și o textură de față generată. Look-ul holografic vine din shader. Totul rulează în timp real: schimbarea caracterului durează câteva milisecunde și nu atinge scheletul.

---

## 0. Modul actual: doar robotul, coadă de avatare, integrat în aplicație

- **Doar robotul-statuie dansând pe melodie**, pe fundalul aplicației, fără public, fum, lasere sau DJ. Camera îl încadrează întreg și pe telefon ținut vertical. Scena completă rămâne disponibilă: App ▸ `Scene Mode = FullStage`.
- **Ascultă microfonul** (melodia din cameră). În Unity pornește direct. Pe web pornește după un click, pentru că așa cer browserele.
- **Coadă de avatare:** fiecare persoană stă 10 s (`Queue Seconds`), iar schimbarea cade pe începutul de măsură. Cine tocmai și-a creat avatarul apare imediat.
- **Avatarele vin din:**
  - aplicația FestivalOS a Mariei: serverul local (lotul LIVE), fișierele exportate sau build-ul Web + `raveavatar-sdk.js` (vezi „Integrarea cu FestivalOS” mai jos);
  - Downloads, când rulezi în Unity pe laptop: export JSON și/sau PNG din aplicație (PNG-ul dă fața, părul și hanoracul desenate);
  - opțional, de la un server (`Remote Feed Url`, de ex. Supabase), pentru ecranul mare cu avatarele tuturor.

**Build-ul pentru aplicație:**
1. **Tools ▸ Rave Avatar ▸ 4. Pregătește build-ul Web**.
2. **File ▸ Build Profiles ▸ Web ▸ Switch Platform ▸ Build** ▸ alegi un folder gol `raveavatar`.
3. Folderul, împreună cu `Web/raveavatar-sdk.js` și `Web/README_INTEGRARE.md`, merg la colega care face aplicația. `Web/exemplu-integrare.html` e o pagină de test cu toate butoanele.

**Taste (test în Unity):** `1–3` preseturi · `4` persoana următoare din coadă · `R` robotul simplu · `L` Neon → Hologramă → Statuie · `Space` mâini spre public · `N` mișcarea următoare · `M` sursa audio · `D`/`B` drop/breakdown · `H` HUD.

**Windows:** Settings ▸ Privacy & security ▸ Microphone ▸ pornește „Let desktop apps access your microphone”.

### Integrarea cu FestivalOS (aplicația Mariei)

Avatarul se face în aplicația Mariei (`FestivalOS_MARIA`, repo PinkPanic). Unity primește de acolo:
- **un avatar** (AvatarSpec v1/v2, cu ID-uri din `packages/contracts/avatar-options.js`): `FestivalSpecMapper` îl transformă exact în profilul robotului (păr, culori, ochi, haine, accesorii, barbă, pistrui; `accentColor` devine glow-ul);
- **un lot** `FESTIVALOS_STAGE_BATCH_1` (până la 10 persoane): înlocuiește coada, în ordinea de pe scenă.

Pe unde vine:
1. **Server local** (`npm start` în `FestivalOS_MARIA`): App ▸ `Festival Os Server` = `http://localhost:4173`. La GO LIVE pe un lot, robotul începe să-i treacă pe toți, câte 10 s.
2. **Fișier**: `stage_batch.json` din ZIP-ul lotului sau un `avatar-spec.json` exportat, pus în **Downloads** cât rulează Play.
3. **Pagina web**: `robot.loadBatch(batch)` / `robot.showAvatar(spec)` (vezi `Web/README_INTEGRARE.md`).

ID-uri fără piesă 3D încă: `halo`, `antenna`, `horns` (ignorate), `mask` (devine bandană). `variant: LYRA` folosește același corp ca ATLAS.

### Look-ul „personaj de joc” (implicit)

Shader `GameToon`: robotul are culorile reale ale persoanei (piele, haine, pantaloni, pantofi), lumină moale în două tonuri și un contur subțire închis, ca personajele din jocuri. Neonul rămâne ca accent: un contur de lumină în culoarea aurei, care pulsează pe beat.
- **Fața** e desenată direct pe cap (fără plăcuță separată): ochi cu iris în culoarea aleasă, sprâncene în culoarea părului, nas, gură după expresie (zâmbet, „cool”, serios), obraji, pistrui, tuș/gene.
- **Haina** se vede pe material: hanorac mat (cu glugă), piele lucioasă, armură metalică cu panouri, techwear cu curele în culoarea de accent, raver cu dungi neon.
- **Părul** e făcut din șuvițe mai groase și netede (`HairStrandBuilder.Thickness`, `Density`).
- Tasta **L**: Game → Neon → Hologramă → Statuie.

### Look-ul Neon și skin-ul din imaginea avatarului

**Neon** (shader `NeonTwin`): suprafețe **opace**, luminate, cu **contur neon** și scanlines, ca în referințele holografice. Nimic nu se mai suprapune (păr peste față peste corp). Tasta **L**: Neon → Hologramă → Statuie.

**Imaginea avatarului → robotul (reconstrucție proprie, fără servicii externe, câteva milisecunde)**. Când primește și PNG-ul avatarului (EXPORT PNG din aplicație), Unity:
1. **citește desenul**: fundalul (transparența sau culoarea de la margini), fața (pielea + fruntea + urechile), părul sau căciula (tot ce e lipit de cap, fără ochi/ochelari și fără contururi), gâtul și umerii (`AvatarImageAnalyzer`);
2. **proiectează fața desenată** pe capul robotului (ochi, ochelari, sprâncene, pistrui, gură) și **hanoracul desenat** pe piept, cu trecere lină spre lateral; brațele și picioarele primesc culorile citite din desen;
3. **construiește părul ca volum 3D** din contur: pe fiecare rând al desenului, lățimea părului dă raza unui inel în jurul capului; în față rămân doar bucățile care chiar sunt păr în desen (breton, șuvițe, păr lung), iar spatele capului e completat până la ceafă cu firele din desen.

Fără imagine, robotul folosește piesele procedurale (păr din șuvițe, ochelari, accesorii) din JSON, ca înainte.

**Test rapid în Unity:** Play ▸ **Tools ▸ Rave Avatar ▸ 5. Testează un PNG de avatar**, sau pui PNG-ul în **Downloads** (cu sau fără JSON-ul cu același nume). În Console apare ce a găsit: `față 31x32 px, păr 219 px, umeri ±60 px`.

**Cea mai bună imagine:** din față, cap + umeri, **fundal transparent**, 400–1000 px lățime. Cu fundal colorat merge și ea, dacă fundalul diferă de păr.

### Trăsăturile persoanei, pe robot

Corpul rămâne robotul holografic. Ce face persoana unică se transpune pe el:
- **Păr din sute de șuvițe 3D**: scurt, buzz, creț, lung, coadă de cal, coc, afro, mohawk, țepos. În hologramă arată ca fibre luminoase, iar pe beat curge lumina pe ele, de la rădăcină la vârf. Sub șapcă, căciulă sau pălărie, părul iese pe la ceafă și pe laterale, nu prin ele.
- **Barbă, mustață, cioc, barbă nerasă**, tot din fire, în culoarea părului.
- **Ochii** în culoarea aleasă, holografici. Strălucesc și pe statuia de marmură.
- **Accesorii:** șapcă, căciulă, pălărie bucket, bandană, căști de DJ, lanț (legat de piept, nu se clatină cu capul), cercei, ochelari.
- **Culorile:** piele, haine, păr, accesoriu, aura → glow.

Câmpurile JSON recunoscute în plus: `eyes.color`, `beard` / `mustache` / `goatee` / `stubble`, `hat` / `cap` / `beanie` / `bucket` / `bandana` (+ `hatColor`), `headphones`, `chain` / `necklace`, `earrings` / `hoops`. Exemple gata făcute sunt în `Exemple_avatare/`.

### Look-ul „statuie Anyma” (implicit)

Robotul nu mai e un omuleț holografic roz, ci o **statuie de marmură albă cu vene**. Are plăci sparte care lasă să se vadă un material negru „cyber”, cu circuite ce luminează pe beat. Lumina vine de sus, ca la o sculptură, plus un rim light de la ecranul din spate. Ce vine din avatarul persoanei:

- **forma părului** (inclusiv stilul nou „Creț”, cu bucle sculptate ca la David) și **culoarea părului**, ca piatră colorată;
- **ochelarii**; vizorul LED luminează;
- **culoarea hainelor și a pielii**, ca nuanță discretă în marmură;
- **aura**, care dă culoarea fisurilor și a circuitelor.

Plăcile sparte se înmulțesc cu energia piesei și **explodează la drop**, apoi revin în ~8 s. Când vine un avatar nou, statuia se dizolvă și se reface cu margini luminoase. Tasta **L** comută între statuie și hologramă.

**Ca să arate ca David (cu față și mușchi):** Y Bot e un manechin fără trăsături. Pentru un corp realist, înlocuiești doar modelul de bază; restul codului se adaptează singur:
1. **MakeHuman** (gratuit, modelele exportate sunt CC0): bărbat atletic, **fără păr, sprâncene sau haine** (le punem noi) ▸ Export **FBX**.
2. Pe **mixamo.com** ▸ **Upload Character** ▸ încarci FBX-ul ▸ pui markerii (bărbie, încheieturi, coate, genunchi, inghinal) ▸ Next ▸ **Download** (FBX for Unity, T-pose).
3. În Unity: ștergi Y Bot din `Models`, pui noul FBX ▸ **Tools ▸ Rave Avatar ▸ Setup complet**.

Dansurile rămân aceleași: scheletul Mixamo e la fel.

## 1. Ce e în pachet

```
Assets/RaveAvatar/
├── Models/          ← AICI pui Y Bot (Mixamo)                     [tu]
├── Animations/      ← AICI pui dansurile (Mixamo)                 [tu]
├── Audio/           ← opțional: melodia ta (mp3/wav/ogg)          [tu]
├── Animation/       RaveDance.controller + DanceLibrary.asset     [generat de setup]
├── Prefabs/         CharacterRoot.prefab                          [generat de setup]
├── Scenes/          RaveAvatar.unity                              [generat de setup]
├── Shaders/
│   ├── CyberMarble.shader   look-ul statuie Anyma: marmură, plăci sparte, circuite pe beat, relief, dizolvare
│   ├── Hologram.shader      look-ul hologramă (rim, circuite, scanlines, pulsație, glitch)
│   ├── LEDScreen.shader     ecranul LED procedural
│   └── AdditiveGlow.shader  lasere, fum, benzi LED
└── Scripts/
    ├── Runtime/
    │   ├── AvatarProfile.cs           datele avatarului + 3 preseturi demo + palete
    │   ├── CharacterBuilder.cs        aplică profilul pe modelul de bază
    │   ├── AvatarPartFactory.cs       păr (7 stiluri), ochelari (5), glugă, plăcuța feței
    │   ├── MeshBuilder.cs             generator de mesh-uri (sferă, con, tor etc.)
    │   ├── AvatarTextureGenerator.cs  textura feței 3D + avatarul 2D „Bitmoji”
    │   ├── DanceController.cs         dans pe beat, alegere după energie, reacție la drop/breakdown/build, IK, mod DJ
    │   ├── MusicAnalyzer.cs           „urechea”: energie, bas/mijloc/înalte, kick, secțiuni GROOVE/BREAKDOWN/BUILD/DROP
    │   ├── ProceduralGroove.cs        strat de groove peste orice dans: head-bang, piept, umeri, trunchi
    │   ├── DanceLibrary.cs            lista de mișcări (beat-uri pe buclă, offset, energie)
    │   ├── BeatClock.cs               ceasul de beat: melodie / microfon / manual + tap tempo
    │   ├── TempoEstimator.cs          detectare BPM + fază (onset → autocorelație → rafinare)
    │   ├── LiveBeatDetector.cs        BPM live din microfon sau line-in
    │   ├── DemoBeatSynth.cs           piesă techno generată din cod, cu groove → breakdown → build → drop
    │   ├── HologramEffect.cs          parametrii shader-ului + pulsație pe beat + swap cu glitch
    │   ├── RaveStageBuilder.cs        scena: ecran, truss, cabina DJ, DJ, lasere, fum, public
    │   ├── LaserRig.cs / CrowdController.cs / StageLightsDriver.cs
    │   ├── CameraRig.cs               cameră de jos, două încadrări, sway, kick pe downbeat
    │   ├── PostFXDriver.cs            Bloom, ACES, vignetă, aberație cromatică pe beat
    │   ├── AppController.cs           punctul de intrare: robotul pe scenă, microfon, avatare din Downloads, taste
    │   ├── AvatarImport/              MiniJson + FestivalSpecMapper (AvatarSpec/lot FestivalOS → robot) + AvatarJsonMapper (alte JSON-uri) + AvatarInbox (Downloads) + RemoteAvatarFeed (server)
    │   ├── AvatarImage/               AvatarImageAnalyzer (citește fața/părul/umerii din PNG) + AvatarImageStore (încarcă și ține minte imaginile)
    │   ├── KeyInput.cs                compatibil cu Input Manager și Input System
    │   └── UI/ AvatarEditorUI.cs, StageHUD.cs, UIFactory.cs
    └── Editor/
        ├── RaveAvatarImporter.cs      setări automate de import (Humanoid, loop, Decompress)
        └── RaveAvatarSetup.cs         meniul Tools ▸ Rave Avatar (Animator, prefab, scenă)
```

**Corespondența cu prefab-urile cerute:**

| Ce ai cerut | Unde e |
|---|---|
| `CharacterRoot` | `Prefabs/CharacterRoot.prefab`, creat de setup (Y Bot + Animator + cele 3 scripturi) |
| `HairVariants` | slotul `HeadSpace/HairVariants`, creat la runtime și atașat de osul capului. Cele 7 stiluri sunt generate procedural. Opțional, poți pune prefab-uri din Blender în `CharacterBuilder ▸ Hair Overrides` |
| `Glasses` | slotul `HeadSpace/Glasses`, cu 5 tipuri procedurale + `Glasses Overrides` |
| `OutfitMaterials` | materialele holografice per instanță (corp pe regiuni, păr, ramă, lentile, față, glugă), create de `CharacterBuilder` |
| `RaveStage` | construit de `RaveStageBuilder` la pornire (vezi secțiunea 6 dacă vrei să-l salvezi ca prefab) |

---

## 2. Asset-uri gratuite necesare

Shaderele și piesele avatarului sunt scrise în cod, deci nu ai nevoie de alt asset pentru ele.

| Ce | De unde | Setări la download | Unde îl pui |
|---|---|---|---|
| **Modelul de bază** | mixamo.com (cont Adobe gratuit) ▸ Characters ▸ **Y Bot** | Format: **FBX for Unity (.fbx)**, Pose: **T-pose** | `Assets/RaveAvatar/Models/` |
| **Dansuri** (5–8 bucăți) | mixamo.com ▸ Animations, caută „dance”. Exemple de nume: *Hip Hop Dancing*, *House Dancing*, *Shuffling*, *Silly Dancing*, *Samba Dancing*, *Wave Hip Hop Dance*, *Robot Hip Hop Dance*, *Rumba Dancing*. Orice dans merge | FBX for Unity, **With Skin** (cel mai sigur), 30 fps, bifează **In Place** dacă apare | `Assets/RaveAvatar/Animations/` |
| **Melodie** (opțional) | piesa voastră, cu drept de folosire la eveniment | mp3/wav/ogg | `Assets/RaveAvatar/Audio/` |

- Ține dansurile în același tempo-zonă (house/techno), ca să arate bine la 120–130 BPM.
- Nu-ți trebuie o animație „brațe spre public”: mișcarea-emblemă e făcută cu IK, peste orice dans.
- Dacă Mixamo nu merge la eveniment, **Quaternius Universal Animation Library** (CC0) are animații pentru rig-uri umanoide. Pui FBX-urile în aceleași foldere.
- Mixamo permite folosirea gratuită în proiecte, dar nu publica FBX-urile brute într-un repo public. Adaugă `Models/` și `Animations/` în `.gitignore`.
- Fără melodie, aplicația generează din cod un loop techno de 126 BPM, original și fără probleme de drepturi.

---

## 3. Pași de implementare (ce faci tu / ce face codul)

**Pasul 1. Proiectul** · *tu*
Unity Hub ▸ New project ▸ template **Universal 3D** (URP). Merge pe Unity 2022.3 LTS sau Unity 6.
*Codul:* nimic încă. Fără URP, shaderele ies roz.

**Pasul 2. Copiezi pachetul** · *tu*
Copiază folderul `Assets/RaveAvatar` în `Assets/` din proiect.
*Codul:* Unity compilează scripturile. Apare meniul **Tools ▸ Rave Avatar**.

**Pasul 3. Importi modelul** · *tu*
Trage `Y Bot.fbx` în `Assets/RaveAvatar/Models/`. Pune-l **înaintea** dansurilor.
*Codul (`RaveAvatarImporter`):* setează Rig ▸ Animation Type = **Humanoid**, Avatar Definition = **Create From This Model** și oprește importul de materiale.
*Verifici tu:* selectezi FBX-ul ▸ Rig ▸ **Configure…**. Toate oasele trebuie să fie verzi. La Y Bot sunt verzi din start.

**Pasul 4. Importi dansurile** · *tu*
Trage FBX-urile de dans în `Assets/RaveAvatar/Animations/`.
*Codul:* Rig = Humanoid, Avatar Definition = Create From This Model (de aceea descarci dansurile „With Skin”), bifează **Loop Time** + **Loop Pose**, pune Root Transform Rotation/Y/XZ pe **Bake Into Pose** (dansul stă pe loc) și redenumește clipul ca fișierul.

**Pasul 5. (Opțional) Melodia** · *tu*
Pune melodia în `Assets/RaveAvatar/Audio/`.
*Codul:* setează Load Type = **Decompress On Load**, ca BPM-ul să poată fi analizat instant la pornire.

**Pasul 6. Setup** · *tu*
**Tools ▸ Rave Avatar ▸ Setup complet (1 + 2 + 3)**.
*Codul:*
1. Creează `RaveDance.controller` cu o stare per dans, **IK Pass** bifat pe Base Layer, plus `DanceLibrary.asset`, cu o estimare a beat-urilor pe buclă pentru fiecare mișcare.
2. Creează `CharacterRoot.prefab`: Y Bot + Animator (Avatar, controller, fără root motion, Always Animate) + `CharacterBuilder` + `DanceController` + `HologramEffect`.
3. Creează scena `RaveAvatar.unity` cu Main Camera (+ `CameraRig`) și GameObject-ul **App** (+ `AppController`), cu toate referințele completate, și o adaugă în Build Settings.

**Pasul 7. Play** · *tu*
*Codul:* construiește ceasul de beat și pornește muzica (detectează BPM-ul), creează post-FX, camera editorului, scena de rave (ascunsă), caracterul, DJ-ul, publicul și UI-ul.

**Pasul 8. Reglaj fin (5–10 min)** · *tu*
Vezi secțiunea 5. De obicei ajustezi doar `beatsPerLoop` la 1–2 mișcări.

---

## 4. Cum funcționează (pe scurt, fișier cu fișier)

### `AvatarProfile`
Datele avatarului simplu: `hairStyle`, `hairColor`, `glassesType`, `freckles`, `hoodieColor`, `skinTone` și opțional `glowColor` (dacă lipsește, se derivă din hanorac). E serializabil JSON (`ToJson` / `FromJson`), deci poate veni direct din aplicația web sau mobilă. `DemoPresets` conține Ana, Vlad și Nova.

### `CharacterBuilder`: din profil pe modelul de bază
- **Regiuni ale corpului fără texturi pictate.** Pentru fiecare vertex citește greutățile oaselor Humanoid (cap, gât și mâini = piele; trunchi și brațe = hanorac; șold și picioare = pantaloni) și scrie regiunea în culoarea vertexului. Shader-ul colorează apoi hanoracul, pielea și pantalonii din 3 culori. Merge pe orice model Humanoid, nu doar pe Y Bot.
- **Măsurarea capului.** Ia vertecșii legați de osul `Head`, le calculează cutia (în T-pose, la instanțiere) și creează un `HeadSpace` atașat de os. Toate piesele (păr, ochelari, glugă, față) sunt construite în acest spațiu, deci stau pe cap indiferent de model și se mișcă rigid cu el, fără skinning.
- **Fața.** `AvatarTextureGenerator` desenează în ~2 ms o textură cu ochi luminoși, sprâncene în culoarea părului, zâmbet și pistrui (poziții stabile, din seed-ul profilului). Textura e pusă pe o plăcuță curbă din fața capului.
- **`Apply(profile)`** schimbă doar culori, mesh-uri de păr sau ochelari (păstrate în cache) și textura. Asta face swap-ul live instant.

### `DanceController`: dansul pe beat
- **Viteza.** `animator.speed = (BPM/60) × durata_clipului / beatsPerLoop`, astfel încât o buclă de clip să dureze exact `beatsPerLoop` beat-uri ale melodiei.
- **Phase lock.** În fiecare cadru compară faza clipului cu faza beat-ului și corectează viteza cu ±35%. Peste o eroare de 30% (după tap tempo sau seek) se aliniază direct.
- **Tranziții.** Schimbă mișcarea doar pe downbeat (începutul măsurii), la fiecare `barsPerMove` măsuri (implicit 4), cu crossfade de 1 beat (`CrossFadeInFixedTime`).
- **Mișcarea-emblemă „mâinile spre public”.** Se face cu IK Humanoid peste dansul curent: mâinile se întind în V spre cameră, adică spre public; coatele sunt ghidate, capul se uită spre public, iar brațele „respiră” pe beat. Pornește automat la fiecare a 2-a schimbare de mișcare, timp de 2 măsuri, la intrarea pe scenă și manual cu **Space**. Laserele converg atunci spre public, iar publicul ridică mâinile.
- **Pump.** Corpul coboară puțin pe fiecare beat (`bodyPosition` în IK).
- **Mod DJ.** Dacă `leftHandTarget`/`rightHandTarget` sunt setate, mâinile stau pe console. Același script animă silueta DJ-ului.

### Dansul se schimbă după melodie (`MusicAnalyzer` + `DanceController` + `ProceduralGroove`)
Nu doar tempo-ul contează. Aplicația „ascultă” în timp real ce se întâmplă în piesă și dansul reacționează:

| În melodie | Ce detectează codul | Ce face umanoidul |
|---|---|---|
| **Groove** (kick normal) | energie medie, kick pe beat | mișcări alese după energia curentă; la energie mare schimbă la 2 măsuri în loc de 4 |
| **Breakdown** (dispare kick-ul) | 2 măsuri fără kick sau energie mică | trece pe mișcarea cea mai calmă, la **jumătate de tempo** (half-time), cu **mâinile sus legănându-se**; groove-ul se domolește, publicul ridică mâinile |
| **Build-up** (crește tensiunea) | energia urcă fără kick | „pump”-ul și head-bang-ul cresc treptat până la drop |
| **DROP** | primul kick puternic după breakdown/build, **detectat chiar pe downbeat** | sare instant pe cea mai energică mișcare, **mâinile spre public**, glitch pe hologramă, lasere spre public, schimbă mișcarea la fiecare 2 măsuri |

Cum se obține un dans mai complex decât clipurile:
- **Energia fiecărei mișcări** e calculată automat la setup, din viteza mușchilor din clip (0 = calm, 1 = exploziv). O poți corecta în `DanceLibrary`.
- **Variante în oglindă:** setup-ul creează pentru fiecare dans și varianta stânga↔dreapta, deci 5 clipuri dau 10 mișcări.
- **`ProceduralGroove`**, un strat calculat în fiecare cadru peste orice animație: capul dă din cap pe beat, pieptul pompează pe kick, umerii rulează pe contratimp (mai tare când sunt hi-hat-uri), trunchiul se legănă pe 2 beat-uri și se răsucește pe măsură. Amplitudinea depinde de energie și de secțiune.
- Toate se combină: aceeași mișcare arată diferit în groove, la drop sau în half-time.

În HUD vezi live secțiunea, energia și dacă e kick. Taste de rezervă pentru pitch: **D** forțează drop-ul, **B** forțează breakdown-ul.

### `BeatClock` + `TempoEstimator`: sincronizarea
- **Melodie.** La pornire analizează primele 60 s: anvelopă de onset cu accent pe kick (low-pass ~150 Hz) → autocorelație cu preferință pentru 100–160 BPM (evită erorile de octavă) → rafinare fină a tempo-ului și a fazei pe toată fereastra. Testat pe semnale sintetice (100–140 BPM, cu zgomot și offset): eroare sub 0,02 BPM, fază sub 10 ms, derapaj sub ~10 ms/minut.
- **Microfon / line-in.** Pentru melodia care se aude în sală: reestimare la fiecare secundă pe ultimele 8 s, cu median pe ultimele 5 estimări și ajustare lină a tempo-ului și a fazei. Se prinde în ~6–8 s.
- **Manual.** BPM ± sau **tap tempo** (apeși T pe beat de 4+ ori; ultimul tap devine început de măsură).

### `HologramEffect` + `Hologram.shader`: look-ul Anyma
Parametrii sunt în Inspector și se reglează live: culoare glow, intensitate, opacitate (0 = hologramă aditivă, 1 = solid), rim, circuite, scanlines, flicker, pulsație pe beat (downbeat 100%, restul 60%), glitch la fiecare 8 măsuri. Glow-ul real vine din Bloom-ul URP (`PostFXDriver`).
- `SetLook(EditorPreview)`: aproape solid, culorile se văd clar în editor.
- `SetLook(Stage)`: holografic complet.
- `SwapRoutine`: așteaptă beat-ul următor → glitch + fade-out pe ½ beat → aplică noul profil → fade-in.

### UI
- **Editor** (`AvatarEditorUI`): panou cu păr ◂▸, culori, ochelari ◂▸, pistrui, hanorac, piele, glow, preseturi și Random, plus preview 2D „Bitmoji” generat din profil. Umanoidul 3D din dreapta se actualizează instant.
- **Scenă** (`StageHUD`): BPM, sursa audio, beat-ul curent, cine e pe ecran, mișcarea curentă, plus butoane pentru swap, mâini, next move, tap, BPM±, sursă, glitch și înapoi.

---

## 5. Reglaj fin

| Simptom | Ce ajustezi |
|---|---|
| O mișcare pare „pe contratimp” sau prea lentă/rapidă | `DanceLibrary.asset` ▸ mișcarea ▸ `beatsPerLoop` (încearcă jumătate sau dublu) și `downbeatOffset` |
| Părul sau ochelarii stau puțin greșit pe alt model | `CharacterBuilder` ▸ `headCenterOffset` / `headSizeMultiplier`, din Play Mode |
| Umanoidul e prea mic sau prea mare pe ecran | `AppController` ▸ `giantScale` (implicit 9 ≈ 16 m) |
| Vizualurile vin înainte sau după sunet | `BeatClock` ▸ `latencyOffset` (de ex. 0,05–0,15 s cu boxele mari) |
| BPM detectat la jumătate sau dublu | ↑/↓ (BPM ±1) sau tap tempo; ori pune melodia pe Decompress On Load |
| Prea mult sau prea puțin glow | `HologramEffect` ▸ `glowIntensity`, `opacity`; `PostFXDriver` ▸ bloom |
| La drop alege o mișcare prea calmă (sau invers) | `DanceLibrary` ▸ `energy` pe mișcarea respectivă (0–1) |
| Vrei și mai multă reacție pe beat (sau mai puțină) | Hero ▸ `DanceController` ▸ `beatAccent` (cât „lovește” mișcarea pe kick), `fistPumps` (pumni în aer la drop), `dropJump` (săritura de la drop), `bounceAmount` |
| Head-bang-ul sau legănatul sunt prea tari | Hero ▸ `ProceduralGroove` ▸ `intensity` sau amplitudinile individuale |
| Nu vrei half-time sau mâini sus în breakdown | Hero ▸ `DanceController` ▸ `halfTimeInBreakdown` / `handsUpInBreakdown` |

---

## 6. Modul demo (2 minute de pitch)

1. **Editor:** apeși *Random* de 2–3 ori ca să arăți că orice combinație merge instant, apoi alegi ceva cu ochelari și pistrui.
2. **PUNE-MĂ PE ECRAN** (sau Enter): glitch de intrare, umanoid uriaș cu mâinile spre public.
3. Pe scenă: **1 / 2 / 3** schimbă live între Ana, Vlad și Nova pe același dans, același schelet și același beat. **4** te readuce pe tine.
4. Lași piesa demo să curgă (~45 s): vezi cum umanoidul trece în half-time cu mâinile sus la breakdown, crește la build și explodează la drop, cu mâinile spre public.
5. **Space**: mâinile spre public (laserele converg, publicul ridică mâinile). **N**: mișcarea următoare. **G**: glitch. **D / B**: forțezi drop sau breakdown, ca rezervă.
6. **M**: treci pe microfon și lași DJ-ul să pună altă piesă. După ~8 s, umanoidul prinde noul tempo și începe să reacționeze la secțiunile ei.

Taste: `1–3` preseturi · `4` avatarul tău · `Space` mâini · `N` next · `D` drop · `B` breakdown · `T` tap tempo · `↑↓` BPM · `M` sursa audio · `G` glitch · `H` ascunde HUD · `Esc` editor · `Enter` (în editor) pe ecran.

**Ca să salvezi scena de rave ca prefab** (dacă vrei să o aranjezi de mână): Play ▸ selectezi `App/RaveStage` în Hierarchy ▸ Copy ▸ Stop ▸ Paste în scenă ▸ tragi în `Prefabs/`. Lasere, public și lumini rămân funcționale, pentru că își găsesc singure `BeatClock.Instance`.

**Ca să adaugi păr sau haine făcute în Blender:** modelezi piesa în spațiul capului (origine = centrul capului, 1 unitate = jumătate din înălțimea capului, +Z = fața), exporți FBX, faci prefab și îl pui în `CharacterBuilder ▸ Hair Overrides` pentru stilul respectiv. Materialul holografic se aplică automat.

---

## 7. Probleme frecvente

- **Totul e roz:** proiectul nu e pe URP. Folosește template-ul Universal 3D sau setează un URP Asset în Project Settings ▸ Graphics.
- **Personajul stă în T-pose:** `DanceLibrary` e gol (rulează Setup) sau clipurile nu sunt Humanoid (Rig ▸ Humanoid pe FBX-ul de dans, apoi din nou pasul 1 din meniu).
- **Mâinile nu se întind spre public:** în `RaveDance.controller` ▸ Base Layer ▸ ⚙ trebuie bifat **IK Pass**. Setup-ul îl bifează; dacă ai refăcut controller-ul de mână, bifează-l tu.
- **Personajul alunecă sau iese din cadru:** pe clipul de dans, Root Transform Position (XZ) ▸ **Bake Into Pose**.
- **Microfonul nu pornește:** pe macOS dai permisiune la Unity în System Settings ▸ Privacy ▸ Microphone. La eveniment, ideal e un line-in de la mixer.
- **Erori legate de Input:** `KeyInput` și `UIFactory` aleg automat între Input Manager și Input System. Dacă tot apar erori, Project Settings ▸ Player ▸ Active Input Handling = **Both**.
- **Diacriticele apar ca pătrățele:** fontul încorporat al Unity nu are glifa pe sistemul respectiv. Schimbă fontul în `UIFactory.Font`.

---

## 8. Limitări oneste

- **Necompilat în Unity de mine.** Codul a fost scris acum, pentru acest eveniment, fără cod refolosit din alte proiecte. Am verificat sintaxa tuturor fișierelor C# cu un parser C# și am testat algoritmul de BPM pe o copie Python, dar n-am avut Unity disponibil ca să compilez și să rulez. La primul import pot apărea 1–2 erori mici de API, specifice versiunii; mesajele din Console indică exact linia.
- **Look-ul stilizat.** Corpul e manechinul Y Bot (neted, robotic), care se potrivește cu estetica Anyma. Nu e un portret realist al utilizatorului: identitatea vine din păr, ochelari, față, culori și glugă.
- **Piesele procedurale sunt simple** (păr din calote și conuri, ochelari din tori și cutii). Arată bine ca hologramă, dar nu sunt de nivel AAA. Calea de upgrade sunt override-urile din Blender.
- **Hainele sunt doar culoare pe regiuni.** Nu există geometrie de haine separată, în afară de glugă, și nici simulare de material.
- **Detectarea BPM și a secțiunilor** e făcută pentru muzică electronică 4/4 cu kick clar. Am testat-o pe o simulare a piesei demo: drop-ul e prins pe primul kick, build-up-ul la timp, iar breakdown-ul cu 1–2 măsuri întârziere. Pe piese fără kick sau cu tempo variabil, folosește tap tempo și tastele D/B.
- **Complexitatea dansului** depinde în continuare de clipurile descărcate. Codul le combină, le oglindește, le pune în half-time și adaugă groove peste ele, dar nu inventează pași noi. 8–12 clipuri variate (shuffle, house, jumping, hip hop) dau cel mai bun rezultat.
- **Sincronizarea dansului** depinde de `beatsPerLoop`, estimat automat pe baza unei presupuneri (~120 BPM nativ). Merită verificat din ochi pentru fiecare clip.
- **Skin-ul din imagine pornește de la o singură vedere din față.** Fața și hanoracul sunt „pictate” pe robot (proiecție), nu sculptate: nasul și gura nu au relief. Părul are volum din contur, dar spatele lui e ghicit (completat cu firele din desen). Pe fundaluri care au aceeași culoare ca părul, părul se poate pierde; un PNG cu fundal transparent elimină problema. Am testat analiza și construcția părului pe o copie Python, pe un avatar real din aplicație, nu în Unity.
- **Personajul uriaș** e în scena 3D, în fața ecranului LED, și pare că e pe ecran doar din unghiul camerei. Pentru un ecran LED fizic, ieșirea Unity merge pe un al doilea monitor sau procesor video.

---

## 9. După hackathon

1. **Extragerea automată a parametrilor dintr-o imagine de avatar.** Un model de viziune primește imaginea (avatarul 2D sau selfie-ul) și răspunde strict în schema `AvatarProfile` (enum-uri + culori hex). FestivalOS are deja un mod `avatar` în edge function care întoarce trăsături ca enum-uri dintr-un selfie, deci e nevoie doar de un mapper JSON → `AvatarProfile`.
2. **Reconstrucție mai fină din imagine:** estimarea adâncimii feței din umbrele desenului (shape-from-shading) și o a doua vedere (profil) exportată din aplicație, ca părul și nasul să aibă volum real, nu doar contur.
3. **Mai multe variante de păr și haine:** un pachet făcut în Blender (10–20 coafuri, hanorac, geacă, tricou ca mesh-uri skinned pe același schelet), încărcat prin override-uri. Mai departe, blendshape-uri pentru forma feței.
4. **Expresii faciale:** textura feței are deja ochi și gură; le poți anima (clipit, gura pe kick) din `AvatarTextureGenerator` sau prin UV offset.
5. **Ieșire către LED wall:** Spout (Windows) sau Syphon (macOS), ori NDI spre softul de VJ (Resolume), ca umanoidul să fie layer în setul vizual.
6. **Coadă de utilizatori:** fiecare raver trimite profilul din aplicația FestivalOS, iar ecranul rotește un caracter nou la fiecare 16 măsuri, cu swap pe beat.
7. **Beat tracking mai robust:** un model de beat tracking dedicat sau sincronizare directă prin Ableton Link sau MIDI clock de la mixerul DJ-ului, cu sincronizare exactă și fără microfon.
