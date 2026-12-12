import { defineConfig, configDefaults } from 'vitest/config';

// Testele Anei (services/api/src/*.test.ts) folosesc node:test și rulează cu `npm run test:ana`.
export default defineConfig({
  test: { exclude: [...configDefaults.exclude, 'services/api/src/*.test.ts', 'services/api/src/modules/sos-alert/**'] },
});
