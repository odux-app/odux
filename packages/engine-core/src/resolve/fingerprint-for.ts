import type { Platform } from "@odux/flow-schema";

/** A fingerprint a step holds, and where: 0 for its `target`, then its `alternates` in order. */
export interface Held<F> {
  readonly fingerprint: F;
  readonly index: number;
}

/**
 * The fingerprint a client plays a step by, of the ones the step holds: its
 * `target`, then its `alternates` in order. Undefined where none was made on
 * the client's platform.
 *
 * A step holds its element once for each platform it plays on, and once for
 * each version of that platform's capture rules that a client in use still
 * runs. A snippet pinned with an integrity hash, an app that bundles the
 * engine from npm and a mobile app in a store don't update themselves, and
 * a tab left open keeps yesterday's engine, so an author's extension
 * captures for each of them. The client says the platform it plays on and
 * the version of the capture rules its engine was released with:
 *
 * - **Only a fingerprint made on its own platform is read.** One that
 *   leaves the platform out is the web's. One made in the iOS app describes
 *   that app's screen, and a button named Save is on both.
 * - **Of those, the one made by the newest rules the client knows:** the
 *   highest capture version that isn't above its own. Capture version 31
 *   may tell a button from its neighbours by something an engine released
 *   with version 30 can't read, and record nothing else that would. So an
 *   engine on 30 plays the fingerprint made by 30, and one on 31 the one
 *   made by 31.
 * - **Where every one is newer than the client, the oldest of them,** which
 *   is the nearest to its own rules. Leaving the step out would break the
 *   guide for every user of a pinned snippet with nobody told, and the
 *   engine still abstains or flags by its own rules where what it can read
 *   doesn't settle the element.
 * - **Where every one is older, the newest of them,** which the engine
 *   reads by the rules that made it, so a guide plays after an engine
 *   update as it did before it. The note above `captureVersion` in
 *   engine-web's capture.ts says what that asks of a change to capture.
 *
 * One that states no capture version is older than every one that does.
 * Among fingerprints of one platform and one version, the first is played.
 *
 * Each is read as it comes, since what a flow holds was checked where it
 * was published and not by the client: anything that isn't an object is no
 * fingerprint, and a capture version that isn't a number is none.
 */
export function fingerprintFor<F>(
  held: readonly F[],
  platform: Platform,
  captureVersion: number,
): Held<F> | undefined {
  let best: (Held<F> & { readonly version: number }) | undefined;
  for (const [index, fingerprint] of held.entries()) {
    if (typeof fingerprint !== "object" || fingerprint === null) continue;
    const made = fingerprint as { readonly platform?: unknown; readonly captureVersion?: unknown };
    // Left out, and nothing else: `null` names no platform, so it is nobody's.
    if ((made.platform === undefined ? "web" : made.platform) !== platform) continue;
    const version = typeof made.captureVersion === "number" ? made.captureVersion : 0;
    // Known rules beat newer ones, then the newest of the known and the oldest of the newer.
    const better =
      best === undefined ||
      (version <= captureVersion
        ? best.version > captureVersion || version > best.version
        : best.version > captureVersion && version < best.version);
    if (better) best = { fingerprint, index, version };
  }
  return best && { fingerprint: best.fingerprint, index: best.index };
}
