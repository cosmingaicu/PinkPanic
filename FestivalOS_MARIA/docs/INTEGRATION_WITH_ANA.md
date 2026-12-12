# Cum monteaza Ana rutele Mariei in backendul comun

Acesta NU este un task pe care Ana trebuie sa-l scrie in locul Mariei. Maria livreaza `routes.js`, `service.js`, `repository.js` si testele lor. Ana adapteaza infrastructura comuna.

## Cod de conectare orientativ

```js
import {handleAvatarRoutes} from './src/modules/avatars/routes.js';
import {createAvatarService} from './src/modules/avatars/service.js';

// Adapter DB, auth si event bus vin din backendul comun al Anei:
const avatarService = createAvatarService({
  repository: anaDatabaseAdapter, // read() si update(fn) sau adaptor echivalent
  publishEvent: event => anaGateway.publish(event)
});

// In HTTP routerul central, dupa ce middleware-ul de auth stabileste req.user:
const handled = await handleAvatarRoutes(req,res,{
  service: avatarService,
  auth: async req => ({userId:req.user.id,role:req.user.role})
});
if(handled)return;
```

**Important:** contractul `repository.update(fn)` din demo folosește un obiect state mutabil si serializare JSON. Pentru DB SQL, Ana si Maria aleg impreuna un repository tranzactional cu aceeasi semantica de operatii sau refactorizeaza service-ul catre interfete de DB explicite. Nu reutilizati repository-ul JSON in productie.

## Ce verifica Ana
- `req.user` provine din sesiune/JWT validat server-side, NU din `X-Demo-User` si `X-Demo-Role`.
- Rolul de moderator este acordat central.
- Datele si evenimentele au schema valida si `eventId` idempotent.
- Gateway-ul real trimite evenimentele catre clientii autorizati.
- Rutele si schema Maria nu intra in conflict cu API-urile Evei, Cosmin sau Miruna.

## Ce NU modifica Maria
- `services/api/src/core`
- gateway-ul central, middleware autentificare, configuratie DB comună
- modulele Eve / Cosmin / Unity Miruna
