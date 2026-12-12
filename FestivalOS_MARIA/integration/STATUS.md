# Integrarea Maria cu Eve și Ana

## Responsabilități verificate

Eve are aplicația mobilă, profilul simplu, Crew Radar, hartă, rutare, PWA și integrarea modulelor sale cu createApp al Anei.
Ana are createApp, ModuleContext, req.user, rolurile participant/operator/show-director, SharedDb.collection și SharedEventBus.publish.
Maria are editorul detaliat, look-uri locale, exporturi, AI Stylist, înscrieri și moderare.

## Implementat în Maria

services/api/src/modules/avatars/register.js exportă registerModule(ctx), compatibil structural cu ModuleContext.
Folosește colecția maria.avatar-studio, persistă starea prin SharedDb și serializează modificările.
Identitatea provine exclusiv din req.user. Operator și show-director primesc drepturile de moderare.
Rutele existente acceptă corpul deja procesat de express.json.
Evenimentele sunt publicate în eventBus al Anei.

Frontendul servit sub /maria folosește un furnizor de sesiune global PINKPANIC_AUTH, asincron, care întoarce {token,userId}. Tokenul se folosește în Authorization și nu se salvează în look-uri sau exporturi. Furnizorul trebuie conectat de gazdă la sesiunea existentă. Fără furnizor, salvarea rămâne locală. Nu se inventează conturi sau tokenuri.

## Integrare încă neaplicată

Gazda trebuie să înregistreze registerModule în createApp și să servească directorul editorului. Nu s-au modificat fișierele sau ramurile Evei/Anei.
eve.patch include numai linkul din profil și ruta statică. Nu montează adaptorul backend.
Sincronizarea portretului cu membrii Crew Radar și afișarea portretului pe hartă nu sunt implementate.
API-ul premium legacy nu este montat de acest adaptor.

## Verificare

50 teste Node trecute, inclusiv persistență între adaptoare, modificări concurente, rollback la eroare, corp JSON procesat de Express, proprietarul avatarului, refuzul headerelor demo și moderare.
Testele noi folosesc un substitut pentru SharedDb și router. Nu reprezintă un test end-to-end cu serverul Anei și SQLite reale.

