# ATLAS • predarea coregrafiei

Folosește Atlas_YBot.fbx pentru personajul din Unity, cu cele 65 de oase mixamorig. Atlas_YBot.blend este varianta de lucru cu materiale procedurale. În FBX și GLB se păstrează culorile de bază, iar shaderul din browser recreează marmura. Modelul nu conține un rig facial. Mâinile și picioarele păstrează articulații din Y Bot. Verifică umerii, încheieturile și bazinul în pozițiile extreme ale clipului.

## A. Ai un AnimationClip în Unity

1. Importă Atlas_YBot.fbx în Assets. În Rig selectează Humanoid, Create From This Model, cu Optimize Game Objects dezactivat. Verifică în Configure că Avatar-ul e valid și pornește în T-pose. Păstrează scara apropiată de 1,84 m. Dacă folosești Generic, clipul trebuie să corespundă exact aceleiași ierarhii.
2. Copiază fișierul Unity/Editor/AtlasClipExporter.cs în Assets/Editor. După compilare deschide Tools → FestivalOS → Export Atlas clip.
3. Trage assetul ATLAS în Atlas FBX și clipul în Clip. Folosește un singur AnimationClip cu mișcările finale coapte pe schelet. Pentru Timeline, IK sau mai multe straturi de Animator, coace mai întâi rezultatul într-un clip. Preferă dansul pe loc fără deplasare orizontală. Păstrează mișcarea verticală pentru sărituri.
4. Exportă show.atlas.json la 30 fps. Trimite acest fișier colegei care rulează FestivalOS. În TAKEOVER se importă prin IMPORT UNITY CLIP. Pentru test folosește PREVIEW CLIP și CAMERA · FULL BODY. Recomandăm 120 BPM și 13–15 s pentru segmentul de după beat drop. Limita este 180 s și 48 MB. Nu se importă audio.
5. Acest script necesită validare în versiunea voastră Unity. Dacă avatarul nu se mapează, verifică numele oaselor, optimizarea și poziția inițială. Alternativa testată este un FBX cu animația coaptă pe scheletul original.

## B. Ai primit un FBX animat

Pe Windows cu Blender instalat, trage fișierul animat peste FBX_to_ATLAS.bat. Fișierul .atlas.json este scris lângă FBX cu același nume de bază. Folosește un nume liber pentru a evita suprascrierea. Din terminal în folderul Atlas se poate folosi și comanda de mai jos.

```bash
blender -b --factory-startup --python-exit-code 1 -P Blender/export_motion.py -- "dance.fbx" "dance.atlas.json"
```

Este necesară o singură armatură Y Bot, o singură acțiune activă, aceleași proporții și axe ca în FBX-ul de referință. Convertorul nu face retargeting între schelete diferite. TestPose.atlas.json este o probă tehnică de mișcare, separată de dans.

## Contract de date

Formatul ATLAS1 conține fps, names și frames. Fiecare cadru este un vector de câte 7 numere pe os, în ordinea names. Primele 4 sunt quaternionul normalizat x y z w, apoi translația x y z în metri. Transformările operează asupra geometriei în poziția de repaus, în coordonate glTF Y-up, și includ deja inversa matricei de repaus. Scalarea animată a oaselor nu este inclusă. Nu sunt rotații locale Unity.
