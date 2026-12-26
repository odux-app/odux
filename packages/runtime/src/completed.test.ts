import { describe, expect, it } from "vitest";
import { addCompleted, browserStoreOf, completedKey, readCompleted } from "./completed.ts";
import type { Store } from "./progress.ts";

/** A store that holds one entry, as the browser's holds odux's. */
function holding(held: string | null = null): Store & { held(): string | null } {
  return {
    getItem: () => held,
    setItem: (_, value) => {
      held = value;
    },
    held: () => held,
  };
}

describe("the flows a user has completed", () => {
  it("are none until one is, and each is kept once", () => {
    const store = holding();
    expect(readCompleted(store)).toEqual([]);

    addCompleted(store, "first_invoice");
    addCompleted(store, "invite_team");
    addCompleted(store, "first_invoice");

    expect(readCompleted(store)).toEqual(["first_invoice", "invite_team"]);
  });

  it("are kept under odux's own entry, as ids and nothing else", () => {
    const written: [string, string][] = [];
    addCompleted(
      { getItem: () => null, setItem: (key, value) => written.push([key, value]) },
      "tour",
    );
    expect(written).toEqual([[completedKey, '["tour"]']]);
    expect(completedKey).toBe("odux:completed");
  });

  it("keep what another tab added since this one last read", () => {
    const store = holding();
    addCompleted(store, "first_invoice");
    // Another tab of the same site completes a second flow.
    store.setItem(completedKey, '["first_invoice","invite_team"]');

    addCompleted(store, "reports");

    expect(readCompleted(store)).toEqual(["first_invoice", "invite_team", "reports"]);
  });

  it.each([
    { case: "text that isn't JSON", held: "{" },
    { case: "something that isn't a list", held: '{"completed":["tour"]}' },
  ])("are none where the entry holds $case", ({ held }) => {
    expect(readCompleted(holding(held))).toEqual([]);
  });

  it("leave out what isn't an id in a list that holds other things", () => {
    expect(readCompleted(holding('["tour",7,null,"invite_team"]'))).toEqual([
      "tour",
      "invite_team",
    ]);
  });

  it("are none with no store, and adding one throws nothing", () => {
    expect(readCompleted(undefined)).toEqual([]);
    expect(() => {
      addCompleted(undefined, "tour");
    }).not.toThrow();
  });

  it("stay as they were where the store refuses a write, as a full one does", () => {
    const full: Store = {
      getItem: () => '["first_invoice"]',
      setItem: () => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      },
    };
    expect(() => {
      addCompleted(full, "tour");
    }).not.toThrow();
    expect(readCompleted(full)).toEqual(["first_invoice"]);
  });
});

describe("the browser's own storage", () => {
  it("is the site's, which outlasts the tab", () => {
    expect(browserStoreOf(window)).toBe(window.localStorage);
  });

  it("is none where the browser refuses it, as with site data blocked", () => {
    const refusing = Object.create(window, {
      localStorage: {
        get: () => {
          throw new DOMException("The operation is insecure.", "SecurityError");
        },
      },
    }) as Window;
    expect(browserStoreOf(refusing)).toBeUndefined();
  });
});
