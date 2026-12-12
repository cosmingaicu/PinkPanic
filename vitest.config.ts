import { defineConfig, configDefaults } from 'vitest/config';

// Testele Anei (services/api/src/*.test.ts) și ale Mariei (FestivalOS_MARIA/tests) folosesc node:test și au runner-ele lor.
export default defineConfig({
  test: { exclude: [...configDefaults.exclude, 'services/api/src/*.test.ts', 'services/api/src/modules/sos/**', 'FestivalOS_MARIA/**', 'ios/**', 'android/**'] },
});
