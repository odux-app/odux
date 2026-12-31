export * from "./signals/candidate.ts";
export * from "./signals/entropy.ts";
export { fingerprintFor, type Held } from "./resolve/fingerprint-for.ts";
export { fnv1a } from "./signals/hash.ts";
export { identifiedLook, rememberedLookalikes, signature } from "./resolve/lookalikes.ts";
export * from "./resolve/outcome.ts";
export { resolve, type ResolveOptions } from "./resolve/resolve.ts";
export { readsAsId, routeMatches, segmentFits } from "./signals/route.ts";
export * from "./scoring/score.ts";
export { foldText } from "./signals/similarity.ts";
export {
  scoreCandidates,
  scoreContenders,
  scoredSignals,
  type ScoringOptions,
} from "./scoring/scorer.ts";
export * from "./resolve/thresholds.ts";
export { tuningOf, type Tuning } from "./resolve/tuning.ts";
export { userDataOf, type UserAttributes } from "./signals/user.ts";
export * from "./scoring/weights.ts";
