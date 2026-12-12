# Integrare cu Eve

Verificat pe origin/eve c2a9ed70dd75dc1f9cc264b1190c22518ff145fe.

eve.patch adaugă un link în profil și servește editorul sub /maria.
Patch-ul nu este aplicat ramurii Evei. A fost verificat cu git apply --cached --check pe un index temporar.

În această integrare editorul salvează local și exportă PNG/JSON. Sincronizarea avatarului în Crew Radar, API-ul central și autentificarea nu sunt conectate încă. În modul /maria cererile API sunt dezactivate pentru a evita folosirea accidentală a rutelor backendului comun.

Pe serverul independent npm start funcționează API-ul demonstrativ Maria.

Niciun conflict de fișiere în FestivalOS_MARIA față de origin/eve la versiunea verificată. Modificările viitoare necesită o nouă verificare.

