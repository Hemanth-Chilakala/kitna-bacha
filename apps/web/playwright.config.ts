import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  testMatch: /.*\.e2e\.ts/,
  timeout: 30_000,
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4174/",
    launchOptions: { executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome" },
    reducedMotion: "reduce",
  },
  webServer: { command: "npx vite preview --host 127.0.0.1 --port 4174 --strictPort", url: "http://127.0.0.1:4174/", reuseExistingServer: false },
  projects: [
    { name: "phone", use: { viewport: { width: 360, height: 780 } } },
    { name: "desktop", use: { viewport: { width: 1280, height: 800 }, colorScheme: "dark" } },
  ],
});
