export { anchor, type AnchorOptions, type Anchoring } from "./anchor.ts";
export { computeAccessibleName } from "./accessible-name.ts";
export { hostTag } from "./own-host.ts";
export { domCandidateProvider } from "./candidates.ts";
export { captureFingerprint, type CaptureOptions } from "./capture.ts";
export { captureVersion } from "./capture-version.ts";
export { computeRole } from "./role.ts";
export { pageOnRoute } from "./route.ts";
export { shownText } from "./text.ts";
// What a flow delivers for `anchor`'s weights and thresholds, and which of a
// step's fingerprints this engine plays it by, each read by the engine's own
// rule, for a caller that has this package alone.
export { fingerprintFor, tuningOf, type Held, type Tuning } from "@odux/engine-core";
