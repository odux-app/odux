// Waiting for npm to serve a version it has just accepted.
//
// `npm publish` returns once the registry has the version, and for some
// minutes after that a request can still be answered from before it:
//
// - On 12 Dec 2026 engine-web's tarball answered 404 for three minutes after
//   0.1.0 was listed.
// - On 27 Dec 2026 `npm view` listed 0.15.0 with its tarball, and `npm pack`
//   of that version a second later answered ETARGET, "No matching version
//   found". The two read different documents: `npm view` the full one, and
//   `npm pack` the short one an install reads. The registry answers each
//   from a copy up to five minutes old (`cache-control: max-age=300`). The
//   release ended red, with all three packages published.
//
// So the release's check from npm (check-packages.ts --from-npm --wait) asks
// for each version the way an install does, and asks again while npm answers
// that it has no such version. Anything else npm answers fails at once.

/** The text npm printed for a command that failed, as `execFileSync` throws it. */
const printedBy = (error: unknown): string =>
  typeof error === "object" &&
  error !== null &&
  "stderr" in error &&
  typeof error.stderr === "string"
    ? error.stderr
    : String(error);

/**
 * Whether a failed npm command says npm doesn't serve the version: it isn't
 * listed (ETARGET), or its tarball isn't there (E404). Just after a release
 * both mean "not yet".
 */
export function notServedYet(error: unknown): boolean {
  return /^npm (error|ERR!) code (ETARGET|E404)$/m.test(printedBy(error));
}

export interface Waiting {
  /** How many times to ask in all, the first included. */
  tries: number;
  /** Waits before asking again. */
  pause: () => void;
}

/**
 * What `ask` returns, asking again while it fails because npm doesn't serve
 * the version yet. Any other failure is thrown at once, and that one too
 * once the tries are used up.
 */
export function untilServed<T>(ask: () => T, { tries, pause }: Waiting): T {
  for (let asked = 1; ; asked++) {
    try {
      return ask();
    } catch (error) {
      if (asked >= tries || !notServedYet(error)) throw error;
      pause();
    }
  }
}

/** Stops for `ms` milliseconds, in a script that runs its commands one after the other. */
export function sleep(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
