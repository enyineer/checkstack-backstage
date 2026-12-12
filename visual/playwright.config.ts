import { defineConfig } from '@playwright/test';

/**
 * The visual screenshot run. It loads the built gallery over `file://` and
 * writes one PNG per surface (light and dark) into `SHOTS_DIR`.
 */
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  reporter: [['line']],
  use: {
    viewport: { width: 1440, height: 900 },
  },
});
