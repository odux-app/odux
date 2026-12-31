import { captureVersion, type Anchoring } from "@odux/engine-web";
import type { Fingerprint, Flow, Step } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import {
  button,
  drawn,
  flowOf,
  memory,
  openApp,
  playOn,
  tooltipOn,
  welcome,
} from "../../test/guide.ts";
import type { Page } from "../../test/page.ts";
import { reported } from "../../test/step.ts";
import { onThisPlatform, ownTarget } from "./platform.ts";

// One guide on the web and in the mobile apps, and on engines of more than
// one version. A step with an element holds it as each platform's capture
// recorded it, and as each version of that capture did where engines of
// more than one are in use. This runtime plays the web's, by the one made
// for its own engine, and leaves the rest alone.
//
// The fingerprints made in the apps here are of a button named Export, and
// the page these tests play on has a button named Export: a runtime that
// read one would find it, and point a phone's step at the web page.

/** The Export button as the iOS, the Android or a later SDK's capture would record it. */
const inApp = (platform: string): Fingerprint =>
  // A platform this runtime has never heard of is read as it comes.
  ({
    platform,
    captureVersion: 1,
    signals: { role: "button", accessibleName: "Export", textNormalized: "export" },
  }) as Fingerprint;
const onIos = inApp("ios");

/** What the engine was asked to find, by step, and the element it found. */
function hearing() {
  const found: string[] = [];
  return {
    found,
    onOutcome: (at: { step: string }, outcome: Anchoring["outcome"]) => {
      const element =
        outcome.status === "resolved" ? outcome.match.candidate.handle.id : outcome.reason;
      found.push(`${at.step}: ${element}`);
    },
  };
}

/** A step on the app's Invite button that was captured on iOS first, and on the web after it. */
const iosFirst = (page: Page): Step => ({
  ...tooltipOn(page, "invite"),
  target: onIos,
  alternates: [inApp("android"), tooltipOn(page, "invite").target],
});

describe("the fingerprint a step is played by", () => {
  const web: Fingerprint = { signals: { role: "button", accessibleName: "Save" } };
  const stamped: Fingerprint = { ...web, platform: "web" };

  it("is the step's target where that was made on the web, named or not", () => {
    expect(ownTarget({ target: web, alternates: [onIos] })).toEqual({
      fingerprint: web,
      at: "target",
    });
    expect(ownTarget({ target: stamped })).toEqual({ fingerprint: stamped, at: "target" });
  });

  it("is the first made on the web of the others, where the target is another platform's", () => {
    expect(ownTarget({ target: onIos, alternates: [inApp("android"), stamped, web] })).toEqual({
      fingerprint: stamped,
      at: "alternates[1]",
    });
    expect(ownTarget({ target: onIos, alternates: [web] })).toEqual({
      fingerprint: web,
      at: "alternates[0]",
    });
  });

  it.each(["ios", "android", "react_native", "flutter", "", "WEB"])(
    "is none where the only one was made on %j",
    (platform) => {
      expect(ownTarget({ target: inApp(platform) })).toBeUndefined();
      expect(ownTarget({ target: inApp(platform), alternates: [inApp(platform)] })).toBeUndefined();
    },
  );

  it.each([null, 7, true, ["web"], { name: "web" }])(
    "is none where the platform is %j, which names none",
    (platform) => {
      expect(ownTarget({ target: { ...web, platform } })).toBeUndefined();
    },
  );

  it("is none for a step that holds nothing to read, and never throws", () => {
    for (const target of [undefined, null, "button", 7]) {
      expect(ownTarget({ target })).toBeUndefined();
      expect(ownTarget({ target, alternates: "ios" })).toBeUndefined();
      expect(ownTarget({ target, alternates: [null, "web", 7] })).toBeUndefined();
    }
    expect(ownTarget({})).toBeUndefined();
  });
});

describe("a step captured for engines of more than one version", () => {
  // The versions are this engine's own and its neighbours', whatever the
  // number is today. Which of them an engine of any version plays is the
  // engine's rule, and its tests are engine-core's (fingerprint-for.test.ts).
  const save = (version: number): Fingerprint => ({
    captureVersion: version,
    signals: { role: "button", accessibleName: "Save" },
  });
  const [older, own, newer] = [
    save(captureVersion - 1),
    save(captureVersion),
    save(captureVersion + 1),
  ];

  it("is played by the fingerprint this engine's own version of the rules made, wherever the step holds it", () => {
    expect(ownTarget({ target: newer, alternates: [own, older] })).toEqual({
      fingerprint: own,
      at: "alternates[0]",
    });
    expect(ownTarget({ target: older, alternates: [newer, own] })).toEqual({
      fingerprint: own,
      at: "alternates[1]",
    });
    expect(ownTarget({ target: own, alternates: [newer] })).toEqual({
      fingerprint: own,
      at: "target",
    });
  });

  it("is played by the newest made by older rules, where none is of its own version", () => {
    expect(ownTarget({ target: newer, alternates: [save(captureVersion - 2), older] })).toEqual({
      fingerprint: older,
      at: "alternates[1]",
    });
  });

  it("is played by the oldest made by newer rules, where every one is newer than this engine", () => {
    expect(ownTarget({ target: save(captureVersion + 2), alternates: [newer] })).toEqual({
      fingerprint: newer,
      at: "alternates[0]",
    });
  });

  it("is never played by another platform's, which numbers its own versions", () => {
    const inIos = { ...own, platform: "ios" } as Fingerprint;

    expect(ownTarget({ target: inIos, alternates: [older] })).toEqual({
      fingerprint: older,
      at: "alternates[0]",
    });
    expect(ownTarget({ target: inIos })).toBeUndefined();
  });
});

describe("a flow as the web plays it", () => {
  const web: Fingerprint = { signals: { role: "button", accessibleName: "Save" } };
  const tooltip = (id: string, target: Fingerprint, alternates?: Fingerprint[]): Step => ({
    type: "tooltip",
    id,
    body: id,
    target,
    ...(alternates ? { alternates } : {}),
  });
  const ids = (flow: Flow | undefined) => flow?.steps.map((step) => step.id);

  it("is the flow as it came where every step was captured on the web", () => {
    const flow = flowOf("tour", [welcome, tooltip("save", web)]);
    expect(onThisPlatform(flow)).toEqual(flow);
  });

  it("points each step by its web fingerprint, wherever the step holds it", () => {
    const flow = flowOf("tour", [tooltip("a", web, [onIos]), tooltip("b", onIos, [web])]);
    const played = onThisPlatform(flow);
    expect(played?.steps.map((step) => "target" in step && step.target)).toEqual([web, web]);
  });

  it("leaves out a step captured only on other platforms, and keeps the order of the rest", () => {
    const flow = flowOf("tour", [
      welcome,
      tooltip("a", web),
      tooltip("camera", onIos, [inApp("android")]),
      tooltip("b", web),
      { type: "banner", id: "done", body: "Done." },
    ]);
    expect(ids(onThisPlatform(flow))).toEqual(["welcome", "a", "b", "done"]);
  });

  it("is none where the steps with an element are all other platforms', whatever else the flow holds", () => {
    expect(onThisPlatform(flowOf("tour", [tooltip("a", onIos)]))).toBeUndefined();
    expect(
      onThisPlatform(
        flowOf("tour", [welcome, tooltip("a", onIos), tooltip("b", inApp("flutter"))]),
      ),
    ).toBeUndefined();
    const hotspot: Step = { type: "beacon", id: "new", body: "New.", target: inApp("android") };
    expect(onThisPlatform({ ...flowOf("hotspot", [hotspot]), plays: "alongside" })).toBeUndefined();
  });

  it("is the whole flow where no step has an element: an announcement and a banner play everywhere", () => {
    const announcement = flowOf("news", [welcome]);
    const banner = flowOf("notice", [{ type: "banner", id: "notice", body: "Back at nine." }]);
    expect(onThisPlatform(announcement)).toEqual(announcement);
    expect(onThisPlatform(banner)).toEqual(banner);
  });
});

describe("a guide captured on the web and in the apps", () => {
  it("is played by the web's fingerprint where the apps' are held beside it", async () => {
    const page = await openApp();
    const heard = hearing();
    const step = { ...tooltipOn(page, "invite"), alternates: [onIos, inApp("android")] };
    const { root } = playOn(page, [flowOf("tour", [step])], heard);
    await reported(page);

    expect(heard.found).toEqual(["invite: invite"]);
    expect(drawn(root)).toEqual(["tooltip"]);
  });

  it("is played by the web's fingerprint where an app's was captured first", async () => {
    const page = await openApp();
    const heard = hearing();
    const { root } = playOn(page, [flowOf("tour", [iosFirst(page)])], heard);
    await reported(page);

    // The Invite button the web's fingerprint is of, and never the Export button the apps' name.
    expect(heard.found).toEqual(["invite: invite"]);
    expect(drawn(root)).toEqual(["tooltip"]);
  });

  it("goes from the step before to the step after one captured only in an app", async () => {
    const page = await openApp();
    const heard = hearing();
    const camera: Step = { type: "tooltip", id: "camera", body: "Scan a receipt.", target: onIos };
    const flow = flowOf("tour", [
      welcome,
      tooltipOn(page, "new"),
      camera,
      tooltipOn(page, "invite"),
    ]);
    const { root, seen } = playOn(page, [flow], heard);

    button(root, "next").click();
    await reported(page);
    expect(button(root, "next").textContent).toBe("Next");
    button(root, "next").click();
    await reported(page);
    // The last step shown here is the guide's last.
    expect(button(root, "next").textContent).toBe("Done");
    button(root, "next").click();

    expect(seen).toEqual(["welcome", "new", "invite", undefined]);
    // The page's Export button was never looked for, though an app's step names one.
    expect(heard.found).toEqual(["new: new", "invite: invite"]);
  });

  it("ends on the last step shown here where the steps after it are an app's", async () => {
    const page = await openApp();
    const ended = memory();
    const camera: Step = { type: "tooltip", id: "camera", body: "Scan a receipt.", target: onIos };
    const { root, seen } = playOn(page, [flowOf("tour", [tooltipOn(page, "new"), camera])], {
      ended,
    });
    await reported(page);

    expect(button(root, "next").textContent).toBe("Done");
    button(root, "next").click();

    expect(seen).toEqual(["new", undefined]);
    expect(ended.kept()).toEqual({ completed: ["tour"], dismissed: [] });
  });

  it.each(["ios", "android", "react_native", "flutter"])(
    "shows nothing of a guide whose steps with an element were all captured on %s, and plays the next in its place",
    async (platform) => {
      const page = await openApp();
      const heard = hearing();
      const ended = memory();
      const theirs = flowOf("theirs", [
        welcome,
        { type: "tooltip", id: "export", body: "Export from here.", target: inApp(platform) },
      ]);
      const ours = flowOf("ours", [tooltipOn(page, "invite")]);
      const { root, seen } = playOn(page, [theirs, ours], { ...heard, ended });
      await reported(page);

      // Not its welcome either: a welcome to a tour that then shows nothing.
      expect(seen).toEqual(["invite"]);
      expect(drawn(root)).toEqual(["tooltip"]);
      expect(heard.found).toEqual(["invite: invite"]);
      // And it hasn't ended for the user, who never saw it.
      expect(ended.kept()).toBeUndefined();
    },
  );

  it("shows no hotspot captured only in an app, though the page has a button with its name", async () => {
    const page = await openApp();
    const heard = hearing();
    const hotspot: Flow = {
      ...flowOf("hotspot", [{ type: "beacon", id: "export", body: "New: CSV.", target: onIos }]),
      plays: "alongside",
    };
    const { root, player } = playOn(page, [hotspot], heard);
    await reported(page);

    expect(drawn(root)).toEqual([]);
    expect(heard.found).toEqual([]);
    expect(player.beside).toEqual([]);
  });

  it("plays an announcement beside a guide that is an app's: it has no element, so it is everyone's", async () => {
    const page = await openApp();
    const theirs = flowOf("theirs", [
      { type: "tooltip", id: "export", body: "Export from here.", target: onIos },
    ]);
    const { root, seen } = playOn(page, [theirs, flowOf("news", [welcome])]);

    expect(seen).toEqual(["welcome"]);
    expect(drawn(root)).toEqual(["modal"]);
  });
});

describe("a guide captured again after the engine's rules changed", () => {
  // The fingerprint made by the newer rules is of the Export button here,
  // and this engine's own of the Invite button, so that the element found
  // says which of the two the step was played by.
  it("is played by the fingerprint made for this engine, and never by the one newer rules made", async () => {
    const page = await openApp();
    const heard = hearing();
    const byNewer = { ...tooltipOn(page, "export").target, captureVersion: captureVersion + 1 };
    const step = { ...tooltipOn(page, "invite"), target: byNewer };
    const mine = tooltipOn(page, "invite").target;
    expect(mine.captureVersion).toBe(captureVersion);
    const { root } = playOn(page, [flowOf("tour", [{ ...step, alternates: [mine] }])], heard);
    await reported(page);

    expect(heard.found).toEqual(["invite: invite"]);
    expect(drawn(root)).toEqual(["tooltip"]);
  });

  it("is played by a fingerprint older rules made, where that is all its step holds", async () => {
    const page = await openApp();
    const heard = hearing();
    const byOlder = { ...tooltipOn(page, "invite").target, captureVersion: captureVersion - 1 };
    const { root } = playOn(
      page,
      [flowOf("tour", [{ ...tooltipOn(page, "invite"), target: byOlder }])],
      heard,
    );
    await reported(page);

    expect(heard.found).toEqual(["invite: invite"]);
    expect(drawn(root)).toEqual(["tooltip"]);
  });

  it("is played by a fingerprint newer rules made, where that is all its step holds", async () => {
    const page = await openApp();
    const heard = hearing();
    const byNewer = { ...tooltipOn(page, "invite").target, captureVersion: captureVersion + 1 };
    const { root } = playOn(
      page,
      [flowOf("tour", [{ ...tooltipOn(page, "invite"), target: byNewer }])],
      heard,
    );
    await reported(page);

    expect(heard.found).toEqual(["invite: invite"]);
    expect(drawn(root)).toEqual(["tooltip"]);
  });
});
