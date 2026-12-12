# FestivalOS MARIA 3.0 · TAKEOVER

## Pornire în WSL

Arhiva conține folderul FestivalOS_MARIA. Nu include .git, .env, datele demonstrative ale serverului sau chei. Păstrează separat propria versiune înainte de înlocuire. Un folder marcat „??” de Git are fișiere neurmărite, care nu sunt recuperabile automat din Git. Pentru un test separat poți extrage arhiva într-un folder nou și porni serverul direct de acolo.

Dacă ai instalat în locația inițială, rulează

```bash
cd /mnt/d/Hackstage/PinkPanic/FestivalOS_MARIA
git branch --show-current
git status --short
node -v
npm start
```

Pentru editări în repository verifică să fie branch-ul maria. Deschide http://localhost:4173 în Chrome sau Edge. Nu ai nevoie de npm install, CDN, Unity sau chei pentru show. Serverul este pentru demo local și are autentificare simulată. Nu îl publica pe internet.

1. Alege stilul și culorile. Apasă SAVE AVATAR.
2. Deschide PREMIUM LAB și alege forma. GENERATE MY PREMIUM ALTER EGO folosește un preset marcat CINEMATIC DEMO când lipsește cheia. Rezultatul demo este o ilustrație. Pentru furnizori externi vezi README și .env.example. Aceștia pot consuma credite.
3. PREVIEW 3D AVATAR și ENTER THE TAKEOVER deschid aceeași scenă în repaus. PLAY SHOW pornește audio la gestul utilizatorului. Schimbă camera, întrerupe, reia sau repetă spectacolul. REDUCED MOTION reduce dansul și pulsațiile și dezactivează camera automată mobilă.
4. EXPORT AVATAR descarcă AvatarSpec. PNG-ul este în editor, iar pachetul cu resurse disponibile este în Premium Lab. SUBMIT FOR TAKEOVER trimite avatarul la moderare numai cu consimțământ. Show-ul local poate rula separat.
5. Pentru varianta fără server deschide AVATAR_DEMO_STANDALONE.html. Salvarea și moderarea locală depind de permisiunile browserului pentru localStorage.

## Cum funcționează

Fișiere noi în apps/avatar-studio/js/stage/

- engine.js construiește suprafețe 3D indexate, matrice pentru articulații și shadere GLSL cu reflexii simulate. Nu încarcă texturi externe.
- performer.js construiește lanțurile bazin, coloană, piept, gât, cap și membre. Stilul, corpul, armura, accesoriile, coafura și culorile schimbă silueta. Fața este o mască stilizată. Nu reproduce portretul AI.
- score.js controlează pozițiile și camera. La 0–2 s apare sursa, la 2–4 mersul și holograma, la 4–6 armura, la 6–8 trezirea, la 8–12 buildup, la 12–16 drop, la 16–25 dansul și la 25–30 poza finală.
- audio.js programează sintetizatoare la 120 BPM. Timpul AudioContext sincronizează animația. Fără Web Audio se folosește ceasul de performanță.
- arena.js desenează portalul, platforma, particulele, arhitectura și laserele.
- player.js gestionează comenzile, FPS, reducerea rezoluției și a particulelor sub 26 FPS în două intervale consecutive, plus eliberarea resurselor.
- fallback.js proiectează formele pe Canvas 2D fără WebGL. Eticheta din dreapta sus arată motorul utilizat.

## Modele externe

Versiunea actuală folosește segmente rigide articulate. Fișierele GLB/FBX Meshy sunt exportabile separat când sunt disponibile. Nu există importator GLB sau retargeting în motorul local. Un portret, un model și un model cu schelet sunt etape distincte.

Pentru extensie adaugă un loader glTF local în player.js și verifică existența skin, joints, inverseBindMatrices, JOINTS_0 și WEIGHTS_0. Normalizează axele, scara și postura de repaus. Expune transformările din performer.js ca poziții locale ale oaselor, mapează articulațiile pe rig și aplică matricile de skinning într-un shader separat în engine.js. Selectează în arena.js modelul importat doar după validarea scheletului și a deformărilor. Păstrează personajul procedural pentru fișiere incompatibile. Actualizează scripts/build-standalone.mjs dacă adaugi module.

## Raport de verificare

În directorul proiectului rulează npm run bundle:offline după modificări, apoi npm run check și npm test. Node 24.24.0 a trecut 26 de teste, inclusiv 301 momente ale coregrafiei. Transportul audio, interfața offline și Canvas au fost testate cu obiecte simulate. Serverul npm start a fost verificat pe 4173 prin HTTP, inclusiv fișierele necesare, salvare, citire, generare demo, ZIP și aprobare. Fișierele previews/GL_ES_*.png sunt randări software Mesa EGL/OpenGL ES ale geometriei și shaderelor, fără interfață, holograma HTML sau efectele CSS. Capturile numerotate și raportul QA anterior aparțin versiunii vechi.

Nu s-au confirmat în browser WebGL, sunetul, fullscreen, layoutul mobil, descărcările sau consola. Browserul izolat nu a ajuns la server. Nu s-au rulat servicii AI live, Node 22.24.0 sau Windows/WSL. Vizitează http://localhost:4173/verify.html și pornește testul local pentru context, pixeli, pauză, cameră, drop și replay. Această pagină nouă necesită verificare în browser. Verifică separat sunetul, fullscreen, exportul și afișarea pe mobil.

## Inventar

În plus față de cele șapte module, sunt noi apps/avatar-studio/verify.html, tests/stage.test.js, acest raport și cele patru randări GL_ES. Modificările sunt în apps/avatar-studio/index.html, css/styles.css și js/app.js și js/premium.js din același director, services/api/src/modules/premium/service.js, tests/premium.test.js, package.json, scripts/build-standalone.mjs, README.md și AVATAR_DEMO_STANDALONE.html. Nu s-au făcut commit, merge sau push.
