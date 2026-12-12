# Hand-off Maria → Miruna (Unity)

**Arhitectura:** avatar 2D original pentru editor; `AvatarSpec v1` pentru identitatea animabila; modelul 3D+rig este responsabilitatea Mirunei. Portretul cinematic nu este o geometrie 3D.

## Catalog preliminar
- `rigFamily`: `festival-humanoid-v1`
- `hairId`: `hair-short`, `hair-long`, `hair-buzz`, `hair-mohawk`, `hair-spiky`, `hair-buns`, `hair-curly`, `hair-ponytail`
- `outfitId`: `outfit-hoodie`, `outfit-leather`, `outfit-armor`, `outfit-techwear`, `outfit-raver`
- `bodyPresetId`: `body-standard`, `body-athletic`, `body-slim`
- `accessoryIds`: `glasses`, `visor`, `mask`, `halo`, `earring`, `antenna`, `horns`

**Aceste ID-uri sunt propuneri provizorii, nu asseturi Unity existente.** Maria si Miruna trebuie sa reduca in UI optiunile care nu au prefaburi corespondente. Ideea pentru MVP: 3 avataruri (`fixtures/`) + acelasi clip Humanoid + beat drop. Optiunile foarte diferite anatomic pot rupe retargeting-ul.

## Exemplu AvatarSpec v1
Vezi `packages/contracts/fixtures/avatar_1.json`, `avatar_2.json`, `avatar_3.json` si `avatar-spec.schema.json`.

## Pipeline recomandat
1. Maria salveaza AvatarSpec prin `POST /api/avatars`.
2. Maria trimite inscriere prin `POST /api/submissions`.
3. Moderatorul aproba: `avatar.approved`.
4. Unity descarca JSON-ul o singura data prin API securizat (autentificare furnizata de Ana).
5. Miruna aplica ID-uri pe prefaburi Humanoid compatibile.
6. Miruna reda propriul timeline + audio/beat drop. Maria nu controleaza `show.started`.

## Test de acceptare
Miruna confirma maparea pentru 3 fixturi si arata aceeasi coregrafie pe 3 variante de aspect. Daca lipseste un asset, foloseste un fallback verificat si raporteaza-l ca atare.
