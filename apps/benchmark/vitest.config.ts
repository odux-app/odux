import { defineConfig } from "vitest/config";

export default defineConfig({
  // Each test launches Chromium and loads a fixture, which takes a second or
  // two on a CI runner. A hook can run a small benchmark of its own, beside
  // the whole one: on a slow runner that has gone past the 10 seconds a hook
  // gets by default.
  test: { testTimeout: 30_000, hookTimeout: 60_000 },
});
