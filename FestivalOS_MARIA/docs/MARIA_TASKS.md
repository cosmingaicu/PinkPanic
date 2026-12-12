# Maria — taskuri din manualul FestivalOS

| ID | Prioritate | Livrabil | In starter? | Criteriu |
|---|---|---|---|---|
| MAR-01 | P0 | Editor basic / aspect + nickname | DA | 8 stiluri, 8 categorii, preview instant |
| MAR-02 | P0 | AvatarSpec v1 / option catalog | DA | JSON valid, ID-uri stabile si rigFamily |
| MAR-03 | P0 | Before/after cinematic | DA — demo procedural | Aceeasi identitate si stil stage-ready |
| MAR-04 | P0 | Fallback fara AI | DA | Nu necesita API key sau internet |
| MAR-05 | P0 | Submit / queue / approve / reject | DA — demo | Consimtamant, status separat, moderare |
| MAR-06 | P0 | 3 avataruri + handoff catre Unity | PARTIAL | 3 fixtures valide; importul Unity cere Miruna |
| MAR-09 | P0 | API avatars / cinematic / submissions + tests | DA — dev harness | Node tests + integrare cu backend Ana |
| MAR-07 | P1 | AI real pe backend | NU | Provider, secret, moderare, storage |
| MAR-08 | P1 | Premium Avatar direct, fără plăți | NU | De facut doar dupa P0 |

## Definirea responsabilitatilor
Maria: UI, optiuni, validari, serviciile si rutele avatar. Ana: autentificare, DB, server si event gateway shared. Miruna: rig 3D, prefaburi, coregrafie, show.started.

## Nu sunt implementate aici
- Conturi autentificate real; API keys pentru AI; plati; mesh/prefab Unity; video individualizat; show-stage Unity.
- Bridge catre infrastructura reala a Anei. Handlerul `handleAvatarRoutes` este conceput pentru a fi montat ulterior.
