// The engine's public API, bundled and minified as the runtime will ship
// it, and injected into each fixture page as the global `dapEngine`. Only
// what the harness and `pnpm bench:explain` call is exported, so nothing
// benchmark-specific reaches the engine: it resolves the way it does for
// customers. Explain also scores every candidate and asks which are
// remembered lookalikes, with the functions `resolve` itself calls
// (page/explain.ts).
export {
  captureFingerprint,
  computeAccessibleName,
  computeRole,
  domCandidateProvider,
} from "@odux/engine-web";
export {
  defaultThresholds,
  rememberedLookalikes,
  resolve,
  scoreCandidates,
} from "@odux/engine-core";
