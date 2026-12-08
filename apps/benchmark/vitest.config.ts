import { defineConfig } from "vitest/config";

export default defineConfig({
  // Each test launches Chromium and loads a fixture, which takes a second or
  // two on a CI runner.
  test: { testTimeout: 30_000 },
});
