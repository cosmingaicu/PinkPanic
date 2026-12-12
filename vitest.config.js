import { configDefaults, defineConfig } from 'vitest/config';

// Testele astea folosesc node:test și rulează cu `npm test` din services/api.
export default defineConfig({
  test: { exclude: [...configDefaults.exclude, '**/dist/**', 'services/api/src/*.test.ts', 'services/api/src/modules/sos-alert/**'] },
});
