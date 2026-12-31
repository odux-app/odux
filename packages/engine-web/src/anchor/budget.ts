/**
 * Main-thread time for work that a busy page could otherwise ask for without
 * end. Time accrues at `share` of the time that passes, up to `reserve`
 * milliseconds. Work may start whenever the account isn't overdrawn, and its
 * cost is taken once it's done, so the account can go below zero and then
 * has to recover.
 *
 * After a quiet spell the reserve is full, so a burst of work runs at once.
 * On a page that never stops changing, the work takes `share` of the main
 * thread over time, however slow the device.
 */
export interface Budget {
  /** Milliseconds until work may start, or 0 when it may start now. */
  wait(now: number): number;
  /** Takes the cost of work that took `spent` milliseconds and ended at `now`. */
  take(spent: number, now: number): void;
}

export function timeBudget(share: number, reserve: number, start: number): Budget {
  let left = reserve;
  let at = start;
  const accrue = (now: number) => {
    left = Math.min(reserve, left + (now - at) * share);
    at = now;
  };
  return {
    wait(now) {
      accrue(now);
      return left >= 0 ? 0 : -left / share;
    },
    take(spent, now) {
      accrue(now);
      left -= spent;
    },
  };
}
