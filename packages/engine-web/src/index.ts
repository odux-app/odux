export { anchor, type AnchorOptions, type Anchoring } from "./anchor/anchor.ts";
export { computeAccessibleName } from "./signals/accessible-name.ts";
export { hostTag } from "./dom/own-host.ts";
export { domCandidateProvider } from "./candidates/candidates.ts";
export { captureFingerprint, type CaptureOptions } from "./capture/capture.ts";
export { captureVersion } from "./capture/capture-version.ts";
export { computeRole } from "./signals/role.ts";
export { pageOnRoute } from "./route/route.ts";
export { shownText } from "./signals/text.ts";
// What a flow delivers for `anchor`'s weights and thresholds, and which of a
// step's fingerprints this engine plays it by, each read by the engine's own
// rule, for a caller that has this package alone.
export { fingerprintFor, tuningOf, type Held, type Tuning } from "@odux/engine-core";
