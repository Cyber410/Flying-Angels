import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Demo only: visible Chrome, one test at a time, 1 second between actions.
export default defineConfig({
  ...base,
  workers: 1,
  use: {
    ...base.use,
    headless: false,
    launchOptions: { slowMo: 5000 },
  },
});