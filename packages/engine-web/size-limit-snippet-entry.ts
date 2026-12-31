// What the end user's snippet loads of the engine: `anchor`, and what it pulls
// in from engine-web and engine-core. The snippet only anchors a fingerprint
// that was stored at authoring time. Capture runs in the extension, which has
// no size budget, so it is left out here. .size-limit.ts at the repo root
// holds this file to the engine's share of the runtime's 45 kB, and
// boundary.test.ts fails if anything it imports reaches capture.ts. Not part
// of the package's API.
export { anchor } from "./src/anchor/anchor.ts";
