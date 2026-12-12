# 📱 PINK PANIC ca aplicație pe iPhone (Capacitor)

Aplicația nativă deschide serverul de pe laptopul cu `npm run dev:full`, dar folosește GPS-ul și bateria telefonului direct (mai precis, merge și cu ecranul în buzunar, fără avertizarea „Nesecurizat”).

## Ce îți trebuie
- un Mac cu **Xcode** (din App Store; descărcarea durează, pornește-o din timp)
- **Node 24** pe Mac (https://nodejs.org)
- un **Apple ID** (gratuit e ok: aplicația merge 7 zile pe telefonul tău, fără App Store)
- iPhone + cablu; pe iPhone: Setări → Confidențialitate și securitate → **Mod dezvoltator** = pornit (apare după primul Run din Xcode)

## Pași pe Mac
1. `git clone https://github.com/cosmingaicu/PinkPanic.git && cd PinkPanic && git checkout main` (sau `git pull` dacă îl ai)
2. `npm install`
3. Pe laptopul cu serverul: `npm run dev:full` și notează IP-ul (ex. `192.168.86.156`). Mac-ul, laptopul și iPhone-ul pe același Wi-Fi.
4. Pe Mac: `SERVER_URL=http://192.168.86.156:4000 npm run app:ios` (deschide Xcode)
5. În Xcode: stânga sus click pe **App** → tab **Signing & Capabilities** → **Team** = Apple ID-ul tău (Add Account…). Dacă cere, schimbă *Bundle Identifier* în ceva unic, ex. `ro.pinkpanic.eve`.
6. Sus alegi iPhone-ul tău (conectat cu cablu) → ▶️ **Run**.
7. Pe iPhone, prima dată: Setări → General → VPN și gestionare dispozitiv → aprobă dezvoltatorul. Apoi deschizi PINK PANIC și permiți **Locația**.

Dacă se schimbă IP-ul laptopului: repeți pasul 4 și Run.

## Android (opțional)
Android Studio instalat, apoi `SERVER_URL=http://IP:4000 npm run app:android` → ▶️ Run pe telefonul conectat (cu „Depanare USB” pornită).
