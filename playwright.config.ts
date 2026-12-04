import { defineConfig } from "@playwright/test";

// Browser verification must never inherit the Neon application database from .env.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) throw new Error("Set TEST_DATABASE_URL to a disposable local raterready_test* PostgreSQL database.");
const url = new URL(testDatabaseUrl);
if (!["postgres:", "postgresql:"].includes(url.protocol) || !["127.0.0.1", "localhost"].includes(url.hostname)
  || !/^\/raterready_test[a-zA-Z0-9_]*$/.test(url.pathname) || url.searchParams.has("host")) {
  throw new Error("Browser tests require a local raterready_test* database without a host override.");
}

const googleEnabled = process.env.BROWSER_TEST_GOOGLE === "true";
// Next normalizes loopback OAuth callbacks to localhost. Keep all browser cookies on that host.
const baseURL = googleEnabled ? "http://localhost:3100" : "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./tests/browser",
  globalSetup: "./tests/browser/setup.ts",
  workers: 1,
  reporter: "list",
  use: { baseURL, trace: "retain-on-failure", launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } },
  webServer: {
    command: "npm run dev -- --webpack --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100/login",
    reuseExistingServer: false,
    timeout: 120000,
    env: { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=./tests/browser/resend-transport.cjs --require=./tests/browser/serper-transport.cjs ${googleEnabled ? "--require=./tests/browser/google-transport.cjs" : ""}`.trim(), DATABASE_URL: testDatabaseUrl, DIRECT_URL: testDatabaseUrl,
      GOOGLE_CLIENT_ID: googleEnabled ? "synthetic-client" : "",
      GOOGLE_CLIENT_SECRET: googleEnabled ? "synthetic-secret" : "",
      AUTH_SECRET: "DEMO - SYNTHETIC browser test secret only at least 32 characters",
      SERPER_API_KEY: "browser-test-only", AUTH_URL: baseURL, AUTH_TRUST_HOST: "true", ENABLE_LIVE_ZDR_GRADING: "false", RATERREADY_BROWSER_TEST: "true",
      ALLOW_PUBLIC_REGISTRATION: "true", AUTH_EMAIL_MODE: "email", RESEND_API_KEY: "browser-test-only", AUTH_EMAIL_FROM: "test@example.invalid", AUTH_APP_ORIGIN: "http://127.0.0.1:3100" },
  },
});
