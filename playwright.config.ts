import { defineConfig, devices } from '@playwright/test';

// Porta própria: 4173 é a padrão do `vite preview` e poderia reaproveitar um build velho.
const PORT = 5199;

// Sobe só o front (Vite). Toda chamada /api/** é simulada nos testes:
// nada toca no banco local em data/ nem usa a assinatura de IA.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    env: { DISABLE_HMR: 'true' },
    timeout: 120_000,
  },
});
