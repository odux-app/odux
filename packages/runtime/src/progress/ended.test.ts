import { describe, expect, it } from "vitest";
import { addEnded, browserStoreOf, endedKey, readEnded } from "./ended.ts";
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

const none = { completed: [], dismissed: [] };

describe("the flows a user has ended", () => {
  it("are none until one is, and each is kept once, by how it ended", () => {
    const store = holding();
    expect(readEnded(store)).toEqual(none);

    addEnded(store, "first_invoice", "completed");
    addEnded(store, "reports_tour", "dismissed");
    addEnded(store, "invite_team", "completed");
    addEnded(store, "first_invoice", "completed");
    addEnded(store, "reports_tour", "dismissed");

    expect(readEnded(store)).toEqual({
      completed: ["first_invoice", "invite_team"],
      dismissed: ["reports_tour"],
    });
  });

  it("are kept under odux's own entry, as ids and nothing else", () => {
    const written: [string, string][] = [];
    addEnded(
      { getItem: () => null, setItem: (key, value) => written.push([key, value]) },
      "tour",
      "dismissed",
    );
    expect(written).toEqual([[endedKey, '{"completed":[],"dismissed":["tour"]}']]);
    expect(endedKey).toBe("odux:ended");
  });

  it("keep what another tab added since this one last read", () => {
    const store = holding();
    addEnded(store, "first_invoice", "completed");
    // Another tab of the same site ends two more.
    store.setItem(
      endedKey,
      '{"completed":["first_invoice","invite_team"],"dismissed":["reports_tour"]}',
    );

    addEnded(store, "exports_tour", "dismissed");

    expect(readEnded(store)).toEqual({
      completed: ["first_invoice", "invite_team"],
      dismissed: ["reports_tour", "exports_tour"],
    });
  });

  it("a flow dismissed is not a flow completed, nor the other way round", () => {
    const store = holding();
    addEnded(store, "tour", "dismissed");
    expect(readEnded(store).completed).toEqual([]);

    addEnded(store, "setup", "completed");
    expect(readEnded(store).dismissed).toEqual(["tour"]);
  });

  // A checklist starts a guide again for a user who closed it, so a flow can
  // end a second time, another way.
  it("count a flow completed for good: one dismissed and then completed is completed, and no longer dismissed", () => {
    const store = holding();
    addEnded(store, "reports_tour", "dismissed");
    addEnded(store, "tour", "dismissed");
    addEnded(store, "exports_tour", "dismissed");

    addEnded(store, "tour", "completed");

    expect(readEnded(store)).toEqual({
      completed: ["tour"],
      dismissed: ["reports_tour", "exports_tour"],
    });
  });

  it("keep a flow completed, and write nothing, when it is dismissed on a second look", () => {
    const written: string[] = [];
    const store = holding();
    addEnded(store, "tour", "completed");
    const watched: Store = {
      getItem: (key) => store.getItem(key),
      setItem: (key, value) => {
        written.push(value);
        store.setItem(key, value);
      },
    };

    addEnded(watched, "tour", "dismissed");

    expect(readEnded(store)).toEqual({ completed: ["tour"], dismissed: [] });
    expect(written).toEqual([]);
  });

  it.each([
    { case: "text that isn't JSON", held: "{" },
    { case: "JSON that is no object", held: "null" },
    { case: "a list, as nothing odux wrote is", held: '["tour"]' },
  ])("are none where the entry holds $case", ({ held }) => {
    expect(readEnded(holding(held))).toEqual(none);
  });

  it("leave out what isn't an id, and a list that isn't one", () => {
    expect(
      readEnded(holding('{"completed":["tour",7,null,"invite_team"],"dismissed":"reports_tour"}')),
    ).toEqual({ completed: ["tour", "invite_team"], dismissed: [] });
  });

  it("are none with no store, and adding one throws nothing", () => {
    expect(readEnded(undefined)).toEqual(none);
    expect(() => {
      addEnded(undefined, "tour", "dismissed");
    }).not.toThrow();
  });

  it("stay as they were where the store refuses a write, as a full one does", () => {
    const full: Store = {
      getItem: () => '{"completed":["first_invoice"],"dismissed":[]}',
      setItem: () => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      },
    };
    expect(() => {
      addEnded(full, "tour", "dismissed");
    }).not.toThrow();
    expect(readEnded(full)).toEqual({ completed: ["first_invoice"], dismissed: [] });
  });

  it("are none where the store refuses to be read", () => {
    const unreadable: Store = {
      getItem: () => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
      setItem: () => undefined,
    };
    expect(readEnded(unreadable)).toEqual(none);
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
