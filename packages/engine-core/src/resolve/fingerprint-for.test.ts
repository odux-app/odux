import { describe, expect, it } from "vitest";
import { fingerprintFor } from "./fingerprint-for.ts";

// Which of a step's fingerprints a client plays the step by. Each fixture
// is a step's `target` and `alternates` as an author's extension would
// leave them, with the element named so that the pick can be read.

const web = (captureVersion: number | undefined, name: string) => ({
  ...(captureVersion === undefined ? {} : { captureVersion }),
  signals: { role: "button", accessibleName: name },
});
const inApp = (platform: string, captureVersion: number, name: string) => ({
  platform,
  ...web(captureVersion, name),
});
const picked = (held: readonly unknown[], platform: "web" | "ios", version: number) => {
  const found = fingerprintFor(held, platform, version);
  return (
    found && [found.index, (found.fingerprint as ReturnType<typeof web>).signals.accessibleName]
  );
};

describe("a step captured for two versions of the web's rules", () => {
  // The header bell: version 31 told it from its neighbours by its icon, and
  // recorded no twins. An engine released with version 30 can't read the icon.
  const bell = [web(31, "bell, by 31"), web(30, "bell, by 30")];

  it("is played by each engine with the fingerprint its own rules made", () => {
    expect(picked(bell, "web", 30)).toEqual([1, "bell, by 30"]);
    expect(picked(bell, "web", 31)).toEqual([0, "bell, by 31"]);
  });

  it("is played the same whichever was captured first", () => {
    const reversed = [...bell].reverse();

    expect(picked(reversed, "web", 30)).toEqual([0, "bell, by 30"]);
    expect(picked(reversed, "web", 31)).toEqual([1, "bell, by 31"]);
  });

  it("is played by a newer engine with the newest it holds, which that engine reads by the rules that made it", () => {
    expect(picked(bell, "web", 32)).toEqual([0, "bell, by 31"]);
    expect(picked([web(29, "by 29"), web(30, "by 30"), web(28, "by 28")], "web", 40)).toEqual([
      1,
      "by 30",
    ]);
  });

  it("is played by an engine between two versions with the one below it, never the one above", () => {
    expect(picked([web(33, "by 33"), web(30, "by 30")], "web", 32)).toEqual([1, "by 30"]);
  });

  it("is played by an engine older than all of them with the oldest, the nearest to its own rules", () => {
    expect(picked(bell, "web", 29)).toEqual([1, "bell, by 30"]);
    expect(picked([web(31, "by 31"), web(33, "by 33"), web(32, "by 32")], "web", 12)).toEqual([
      0,
      "by 31",
    ]);
  });
});

describe("a step captured once", () => {
  it.for([29, 30, 31])(
    "is played by an engine on version %i, older or newer than its capture",
    (version) => {
      expect(picked([web(30, "Save")], "web", version)).toEqual([0, "Save"]);
    },
  );

  it("with no capture version stated is played, and is older than any that states one", () => {
    expect(picked([web(undefined, "Save")], "web", 30)).toEqual([0, "Save"]);
    expect(picked([web(undefined, "unversioned"), web(1, "by 1")], "web", 30)).toEqual([1, "by 1"]);
    // Newer than the engine: the unversioned one is the oldest there is.
    expect(picked([web(31, "by 31"), web(undefined, "unversioned")], "web", 30)).toEqual([
      1,
      "unversioned",
    ]);
  });

  it("twice by the same version is played by the first", () => {
    expect(picked([web(30, "first"), web(30, "second")], "web", 30)).toEqual([0, "first"]);
    expect(picked([web(31, "first"), web(31, "second")], "web", 30)).toEqual([0, "first"]);
  });
});

describe("a step captured on the web and in the apps", () => {
  // Each platform numbers its own capture versions: the iOS SDK's 3 says
  // nothing of the web's 30.
  const invoices = [
    web(30, "web link, by 30"),
    inApp("ios", 3, "iOS tab, by 3"),
    inApp("android", 5, "Android tab"),
    web(31, "web link, by 31"),
    inApp("ios", 4, "iOS tab, by 4"),
  ];

  it("is played on each platform by that platform's own, at the client's version", () => {
    expect(picked(invoices, "web", 30)).toEqual([0, "web link, by 30"]);
    expect(picked(invoices, "web", 31)).toEqual([3, "web link, by 31"]);
    expect(picked(invoices, "ios", 3)).toEqual([1, "iOS tab, by 3"]);
    expect(picked(invoices, "ios", 4)).toEqual([4, "iOS tab, by 4"]);
  });

  it("is never played by another platform's, however well its version fits", () => {
    const appsOnly = [inApp("ios", 30, "iOS tab"), inApp("android", 30, "Android tab")];

    expect(fingerprintFor(appsOnly, "web", 30)).toBeUndefined();
    expect(picked(appsOnly, "ios", 30)).toEqual([0, "iOS tab"]);
  });

  it("takes a platform it has never heard of for another's", () => {
    expect(fingerprintFor([inApp("visionos", 1, "a window")], "web", 30)).toBeUndefined();
  });

  // Only a platform left out is the web's. A flow is read as it comes, and
  // one that writes `null`, a number or a list there names no platform.
  it.for([null, 7, true, ["web"], { name: "web" }, "", "WEB"])(
    "takes a platform written as %j for nobody's",
    (platform) => {
      const odd = { ...web(30, "odd"), platform };

      expect(fingerprintFor([odd], "web", 30)).toBeUndefined();
      expect(picked([odd, web(29, "by 29")], "web", 30)).toEqual([1, "by 29"]);
    },
  );
});

describe("a step that holds something that is no fingerprint", () => {
  it("is played by what is one, and by nothing where nothing is", () => {
    expect(picked([null, "Save", 4, web(30, "Save")], "web", 30)).toEqual([3, "Save"]);
    expect(fingerprintFor([null, undefined, "Save"], "web", 30)).toBeUndefined();
    expect(fingerprintFor([], "web", 30)).toBeUndefined();
  });

  it("reads a capture version that isn't a number as none", () => {
    const odd = { captureVersion: "31", signals: { role: "button", accessibleName: "odd" } };

    expect(picked([odd, web(30, "by 30")], "web", 30)).toEqual([1, "by 30"]);
    expect(picked([odd], "web", 30)).toEqual([0, "odd"]);
    // Read as 29 it would be the newest this engine knows. It states none, so 28's is.
    const older = { ...odd, captureVersion: "29" };
    expect(picked([older, web(28, "by 28")], "web", 30)).toEqual([1, "by 28"]);
  });
});
