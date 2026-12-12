# GitHub — creare branch `maria` si incarcare fara a atinge alte module

**ATENTIE:** acest ZIP a fost creat local. Nu au fost facute commit-uri, push-uri sau merge-uri pe GitHub-ul tau.

## Pentru un repository EXISTENT
1. Cloneaza repository-ul vostru si intra in el.
2. Verifica ca nu ai modificari necomise: `git status`.
3. Aduce ultimele referinte: `git fetch origin`.
4. Porneste de la branchul agreat de echipa:
   - daca `maria` NU exista: `git switch main && git pull --ff-only origin main && git switch -c maria`
   - daca `maria` exista: `git switch maria && git pull --ff-only origin maria`
5. Copiaza NUMAI directoarele necesare din ZIP: `apps/avatar-studio`, `services/api/src/modules/avatars`, `packages/contracts` si `docs` relevante. **NU copia peste serverul Anei** `services/api/dev-server.js` daca exista deja infrastructura centrala.
6. Adapteaza importurile si punctul de montare la backend-ul real (Ana).
7. `git status` si `git diff --stat` — inspecteaza ce se modifica.
8. `git add apps/avatar-studio services/api/src/modules/avatars packages/contracts docs/` — nu folosi `git add .` fara verificare.
9. `git commit -m "feat(maria): avatar builder cinematic queue and API module"`.
10. `git push -u origin maria`.
11. Deschide PR `maria -> main` numai cand exista review de la Ana (API) si Miruna (Unity) si testele trec.

## Pentru un repository GOL
`git init -b maria` → copiaza continutul starterului → `git add .` → `git commit -m "feat: Maria avatar module baseline"` → `git remote add origin <URL>` → `git push -u origin maria`.

## Reguli
- Nu forta push si nu edita branchurile colegilor.
- Daca apar conflicte pe `packages/contracts`, solicita confirmarea Mirunei si Anei.
- Pentru Unity, nu muta sau redenumi asseturi fara Miruna.
- Nu comite `.env`, chei API sau JSON-ul din `.data`.
- Pentru colaborare pe aceeasi ramura, preferati task branchuri `feat/maria-builder`, `feat/maria-api`, urmate de PR spre `maria`, apoi PR spre main.
