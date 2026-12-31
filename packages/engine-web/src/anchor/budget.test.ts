import { describe, expect, it } from "vitest";
import { timeBudget } from "./budget.ts";

// With the anchoring's numbers: a tenth of the time, 100 ms saved up. Each
// case makes up its own clock, in milliseconds, and resolving takes 40 ms,
// as it does for a page of 5,000 elements on a low-end phone.

describe("timeBudget", () => {
  it("lets a burst run at once after a quiet spell", () => {
    // A re-render on submit, another when the server answers 100 ms later,
    // and a third right after it: all three run as they come. A fourth has
    // to wait.
    const budget = timeBudget(0.1, 100, 0);
    expect(budget.wait(1000)).toBe(0);
    budget.take(40, 1040);
    expect(budget.wait(1140)).toBe(0);
    budget.take(40, 1180);
    expect(budget.wait(1180)).toBe(0);
    budget.take(40, 1220);
    expect(budget.wait(1220)).toBeCloseTo(20);
  });

  it("settles at its share of the time on a page that never stops changing", () => {
    // A minute of asking to run whenever it may.
    const budget = timeBudget(0.1, 100, 0);
    let now = 0;
    let spent = 0;
    while (now < 60_000) {
      const wait = budget.wait(now);
      if (wait > 0) {
        now += wait;
        continue;
      }
      now += 40;
      budget.take(40, now);
      spent += 40;
    }
    expect(spent / now).toBeCloseTo(0.1, 2);
  });

  it("saves up no more than its reserve, however long the quiet spell", () => {
    // After an hour without changes, a burst of 30 ms tasks: the reserve
    // pays for three, and the fourth overdraws it.
    const budget = timeBudget(0.1, 100, 0);
    const now = 3_600_000;
    let runs = 0;
    while (budget.wait(now) === 0) {
      budget.take(30, now);
      runs++;
    }
    expect(runs).toBe(4);
  });

  it("waits until an overdraft is paid back", () => {
    // One 300 ms resolve on a huge page overdraws the 100 ms reserve by
    // 200 ms, which takes two seconds to win back at a tenth.
    const budget = timeBudget(0.1, 100, 0);
    budget.take(300, 300);
    expect(budget.wait(300)).toBeCloseTo(2000);
    expect(budget.wait(1300)).toBeCloseTo(1000);
    expect(budget.wait(2300)).toBe(0);
  });
});
