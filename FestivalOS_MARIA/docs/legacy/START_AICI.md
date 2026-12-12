# FestivalOS 4.0 • ATLAS

Extrage arhiva într-un folder nou. Păstrează versiunea ta și fișierul .env separat. Folderul din ZIP nu include datele locale sau istoricul Git.

## Pornire

În Windows poți deschide direct AVATAR_DEMO_STANDALONE.html în Chrome sau Edge. Modelul și poziția de repaus sunt incluse. Pentru API, moderare pe server și generare AI pornește terminalul în folderul cu package.json.

```bash
node -v
npm start
```

Deschide http://localhost:4173. Folosește Node 22.24 sau mai nou. Nu este necesar npm install. Pentru diagnostic WebGL există http://localhost:4173/verify.html. API-ul local folosește autentificare demo. Păstrează serverul în mediul de dezvoltare.

## Personaj și scenă

1. În AVATAR BUILDER creează personajul și apasă SAVE AVATAR. STAGE FACE este varianta Fantasy care urmărește trăsăturile din editor.
2. În PREMIUM LAB selectează forma și apasă GENERATE MY PREMIUM ALTER EGO. Fără chei API se folosește randarea locală. Cu cheie, portretul AI este o imagine separată. Generarea online OpenAI și Meshy poate consuma credite. Nu este necesară pentru ATLAS.
3. ENTER THE TAKEOVER deschide ATLAS. Acesta păstrează chipul sculptat și buclele de marmură. Alegerile modifică paleta, lățimea trunchiului și discret forma maxilarului, ochii și expresia. Nu reconstruiește fața din fotografie și nu schimbă coafura sculptată. LOOK permite și accesul la Fantasy și Chrome din versiunile anterioare.
4. PLAY SHOW pornește sunetul și spectacolul. Până la import, ATLAS respiră și își mișcă ușor capul și brațele. Coregrafia nu este inclusă. În modurile anterioare rămân animațiile procedurale. ATLAS GLB descarcă modelul personalizat cu schelet, fără clip.
5. Pentru probă apasă IMPORT UNITY CLIP și selectează Atlas/TestPose.atlas.json. PREVIEW CLIP arată doar mișcarea de 4 secunde fără muzică. PLAY SHOW pornește spectacolul cu introducere. Clipul începe la 12 s. Dacă e mai scurt, ultima poziție rămâne pe scenă. Pentru clipuri lungi spectacolul depășește 30 s. CLEAR CLIP revine la repaus. Importul este local în fila curentă și se pierde la reîncărcare.

## Când primești dansul

Cea mai simplă variantă este ca persoana care are Unity să exporte direct fișierul .atlas.json cu Atlas/Unity/Editor/AtlasClipExporter.cs. Trimite-i folderul Atlas și instrucțiunile din Atlas/IMPORT.md. Browserul nu citește direct .anim, .unity sau .fbx.

## Ce s-a verificat

- Testare în Node 24.24.0 cu npm run check și npm test. 34 de teste, inclusiv structura GLB, normalizarea ponderilor, clip valid și invalid, export și copia offline.
- Test HTTP local pentru server, salvare, actualizare, generare demo, pachet ZIP, moderare și descărcarea GLB.
- Blender 4.3.2 pentru export, reimport și conversia unei probe FBX de 121 de cadre. 65 de oase, aceeași ierarhie, toate vârfurile legate de schelet.
- previews/Atlas_Cycles.png este randarea de studio Blender. Atlas_Stage.png și Atlas_Motion.png sunt probe OpenGL ES software cu modelul, shaderul și pozițiile din aplicație, fără interfața HTML. Alte imagini și rapoarte vechi descriu ediții anterioare.
- Nu au fost testate editorul Unity, browserul Chrome/Edge pe Windows, WSL, autentificarea reală și furnizorii externi live. Sunetul și controalele au teste simulate. Verifică înregistrarea finală pe calculatorul folosit la eveniment. Este necesar WebGL pentru ATLAS. Rezerva 2D nu poate reda scheletul.

După editări ale fișierelor sursă rulează npm run bundle:offline pentru a actualiza HTML-ul. Modelul GLB al aplicației se află în apps/avatar-studio/assets/Atlas.glb. Acesta este un derivat simplificat pentru scenă. Nu îl înlocui cu un GLB arbitrar, deoarece rendererul folosește structura specifică ATLAS.
