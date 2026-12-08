// The engine's whole API, capture included: engine-web with engine-core
// bundled in. .size-limit.ts at the repo root measures this file, not
// src/index.ts, because engine-web imports only engine-core's types, so
// bundling its index alone would leave out engine-core's scorer and resolver.
// Its size is printed with no limit: the limit is on what the snippet loads,
// size-limit-snippet-entry.ts beside this file. Not part of the package's API.
export * from "./src/index.ts";
export * from "@odux/engine-core";
