# PINKPANIC Avatar Studio

Editorul Mariei pentru avataruri, look-uri salvate, exporturi și moderare.

## Pornire

Din directorul FestivalOS_MARIA, cu Node 22.24 sau mai nou

```sh
npm start
```

Deschide http://localhost:4173. Editorul manual nu necesită npm install sau servicii externe.

## Organizare

| Director sau fișier | Rol |
| --- | --- |
| apps/avatar-studio/studio.html | Pagina editorului actual |
| apps/avatar-studio/css/theme.css | Paletă și valori vizuale aliniate cu Eve |
| apps/avatar-studio/css/studio.css | Componente și afișare adaptată telefonului |
| apps/avatar-studio/js/studio.js | Interacțiuni, istoric, salvare și moderare |
| apps/avatar-studio/js/studio/catalog.js | Categorii, etichete și paletă |
| apps/avatar-studio/js/studio/png.js | Conversia SVG în PNG |
| apps/avatar-studio/js/portrait-v4.js | Desenarea avatarului |
| packages/contracts | Catalog, validare și exemple AvatarSpec |
| services/api/src/modules/avatars | API avataruri și adaptor pentru Ana |
| tests | Verificări Node și Chrome |
| integration | Patch propus pentru Eve și starea integrării |
| docs/legacy | Ghidurile istorice păstrate |

Fișierele ATLAS, Unity, stage și premium sunt păstrate la căile existente pentru compatibilitate. AVATAR_DEMO_STANDALONE.html este demonstrația legacy, nu editorul curent.

## Verificare

```sh
npm run check
npm test
```

Testul tests/browser_v4.py folosește Python Playwright și Chrome, cu serverul pornit.

## Integrare

Vezi [integration/STATUS.md](integration/STATUS.md). Serverul local are autentificare demo. Integrarea completă cu sesiunea Anei și Crew Radar nu este activată automat prin pornirea acestui modul. Patch-ul propus nu schimbă fișierele Evei până când este aplicat explicit.

AI Stylist necesită configurare backend și internet. Editorul manual, look-urile locale și exporturile funcționează fără AI.

