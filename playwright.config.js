import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30000,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:5174",
    headless: true,
  },
  webServer: [
    {
      command: "node src/index.js",
      cwd: "./server",
      port: 3100,
      reuseExistingServer: false,
      env: {
        PORT: "3100",
        NODE_ENV: "test",
        DB_STORAGE: "./data/e2e.sqlite",
        JWT_SECRET: "e2e-test-secret",
        CORS_ORIGIN: "http://127.0.0.1:5174",
      },
    },
    {
      command: "npx vite --host 127.0.0.1 --port 5174",
      cwd: "./client",
      port: 5174,
      reuseExistingServer: false,
      env: {
        VITE_API_URL: "http://127.0.0.1:3100/api",
      },
    },
  ],
});