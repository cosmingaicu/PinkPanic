# Integrarea Avatar Mode

Pagina statică se află în apps/mobile-web/avatar-mode la rădăcina repository-ului.
Profilul Evei are un link către ./avatar-mode/. Serverele existente o servesc prin ruta statică deja prezentă.

Nu sunt necesare modificări în server, conturi, hartă sau rutare.
Pagina funcționează cu salvare locală, look-uri, istoric, import și export.
Moderarea, înscrierea și AI Stylist sunt ascunse în această pagină deoarece API-ul Mariei nu este montat în serverul comun.
Avatarul nu se sincronizează automat cu Crew Radar.

Sursele se editează în FestivalOS_MARIA/apps/avatar-studio și packages/contracts.
După schimbări rulează python scripts/build-avatar-page.py din FestivalOS_MARIA pentru actualizarea fișierelor statice.

Adaptorul register.js pentru backendul Anei rămâne disponibil separat, fără înregistrare automată.
Patch-ul eve.patch este o propunere anterioară și nu trebuie aplicat pentru pagina statică actuală.

Ultima integrare a paginii a avut importurile locale verificate static. Testele Node și Chrome anterioare au trecut înaintea acestei ultime integrări. Reverificarea completă, actualizarea main, commit, push și merge sunt încă necesare.

