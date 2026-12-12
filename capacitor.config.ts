import type { CapacitorConfig } from '@capacitor/cli';

// 📱 Aplicația PINK PANIC (iPhone + Android) = harta noastră într-o aplicație nativă.
// Aplicația deschide serverul de pe laptop (npm run dev:full). Pune adresa lui în SERVER_URL:
//   SERVER_URL=http://192.168.1.23:4000 npx cap sync
// (http, nu https: certificatul local nu e acceptat de iPhone într-o aplicație)
const url = process.env.SERVER_URL ?? 'http://192.168.86.156:4000';

const config: CapacitorConfig = {
  appId: 'ro.pinkpanic.festivalos',
  appName: 'PINK PANIC',
  webDir: 'apps/mobile-web',
  server: { url, cleartext: true },
  ios: { contentInset: 'never', backgroundColor: '#0f0b1a' },
  android: { backgroundColor: '#0f0b1a' },
};

export default config;
