import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/browser",
  workers: 1,
  use: {
    baseURL: process.env.CRM_TEST_URL ?? "http://127.0.0.1:3286",
    launchOptions: { executablePath: process.env.CRM_BROWSER },
  },
  webServer: [
    ...(process.env.CRM_TEST_URL
      ? []
      : [
          {
            command:
              "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3286",
            url: "http://127.0.0.1:3286",
            reuseExistingServer: false,
            timeout: 90000,
          },
        ]),
    ...(process.env.CRM_PREVIEW_URL
      ? []
      : [
          {
            command: "node scripts/serve-preview.mjs",
            env: { CRM_PREVIEW_PORT: "3287" },
            url: "http://127.0.0.1:3287/crm",
            reuseExistingServer: false,
          },
        ]),
  ],
});
