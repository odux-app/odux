import type { Fingerprint, Signals } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import { identifiedLook, rememberedLookalikes, signature } from "./lookalikes.ts";

/** Bootstrap's modal footer button, named Close, as capture reads it. */
const footerClose: Signals = {
  role: "button",
  accessibleName: "Close",
  containerChain: [{ role: "dialog", name: "Share this dashboard" }],
  textNormalized: "close",
  classTokens: ["btn", "btn-secondary"],
  routePattern: "/dashboard",
};

/** The × in the same modal's header, named Close by its aria-label. */
const closeX: Signals = {
  role: "button",
  accessibleName: "Close",
  containerChain: [{ role: "dialog", name: "Share this dashboard" }],
  classTokens: ["btn-close"],
  routePattern: "/dashboard",
};

/** `<div class="tb-item">Export</div>`, a clickable <div> with no role and so no name. */
const exportDiv: Signals = { textNormalized: "export", classTokens: ["tb-item"] };

describe("signature", () => {
  it("doesn't change for a fingerprint stored in a flow, which compares it for years", () => {
    // Capture stored these looks, and resolving compares candidates with
    // them. A change to the hash would leave every stored lookalike
    // forgotten, with nothing to say why, so it needs a capture version bump.
    expect(signature(footerClose)).toBe("041f62f6");
    expect(signature(closeX)).toBe("373e3e00");
    expect(signature({})).toBe("32aaa723");
    expect(signature(exportDiv)).toBe("52b78cbd");
  });

  it("matches the look of an element the scorer finds exactly the same", () => {
    // The scorer folds names and ignores the order of class names, so a
    // re-render that reorders the classes or reflows the label is no change.
    expect(
      signature({
        ...footerClose,
        accessibleName: "  close ",
        classTokens: ["btn-secondary", "btn"],
      }),
    ).toBe(signature(footerClose));
  });

  it("tells the × from the footer's Close, which differ only by their classes", () => {
    expect(signature(closeX)).not.toBe(signature(footerClose));
    expect(signature({ ...footerClose, role: "link" })).not.toBe(signature(footerClose));
    expect(signature({ ...footerClose, accessibleName: "Cancel" })).not.toBe(
      signature(footerClose),
    );
  });

  it("names an element with neither a name nor text by its icon, as the scorer does", () => {
    // A page header's search, notifications and settings buttons: one role,
    // no name, and classes capture dropped as generated. Without their
    // icons the three share one look, so none is remembered for another.
    const bell: Signals = { role: "button", icon: "0dde8956" };
    const settings: Signals = { role: "button", icon: "fd664370" };
    expect(signature(bell)).not.toBe(signature(settings));
    // Stored in flows, like every look, so neither hash may change: the
    // bell's, and that of a button with no icon, which is as it was before
    // icons were read.
    expect(signature(bell)).toBe("519aa447");
    expect(signature({ role: "button" })).toBe("178a3e6f");
  });

  it("leaves the icon out of the look of an element that has a name or text", () => {
    // Web capture stores no icon for one. A candidate keeps the icon it
    // shows whatever it is called, and must still hash as the fingerprint
    // of the same element does.
    const closeWithIcon: Signals = { ...closeX, icon: "x" };
    expect(signature(closeWithIcon)).toBe(signature(closeX));
    expect(signature({ ...exportDiv, icon: "download" })).toBe(signature(exportDiv));
  });

  it("never reads the icon of an element that has a name or text", () => {
    let icons = 0;
    const named: Signals = {
      ...exportDiv,
      get icon() {
        icons++;
        return "download";
      },
    };
    signature(named);
    expect(icons).toBe(0);
  });

  it("looks at nothing but role, name and classes", () => {
    // The text repeats a button's name, and where the element sits isn't
    // how it looks: the same × in another dialog is the same lookalike.
    const elsewhere: Signals = { ...footerClose, containerChain: [], textNormalized: "x" };
    expect(signature(elsewhere)).toBe(signature(footerClose));
  });

  it("names an element with no accessible name by its text, as the scorer does", () => {
    // Three clickable <div>s in a toolbar share one class and have no role.
    // Without their text they would share one look, the step's own, and
    // Import could never be remembered as Export's neighbour.
    const importDiv: Signals = { ...exportDiv, textNormalized: "import" };
    expect(signature(importDiv)).not.toBe(signature(exportDiv));
    expect(signature({ ...exportDiv, textNormalized: " Export " })).toBe(signature(exportDiv));
  });

  it("gives a <button> that replaced a clickable <div> the look the <div> had", () => {
    // Its content names it, so its name is what the <div>'s text stood in
    // for. Only its role is new.
    const button: Signals = { ...exportDiv, accessibleName: "Export" };
    expect(signature(button)).toBe(signature(exportDiv));
    expect(signature({ ...button, role: "button" })).not.toBe(signature(exportDiv));
  });

  it("never reads the text of an element that has a name", () => {
    let texts = 0;
    const named: Signals = {
      ...footerClose,
      get textNormalized() {
        texts++;
        return "close";
      },
    };
    expect(signature(named)).toBe(signature(footerClose));
    expect(texts).toBe(0);
  });
});

describe("rememberedLookalikes", () => {
  const footer: Fingerprint = {
    signals: footerClose,
    lookalikes: [signature(closeX), signature(footerClose)],
  };

  it("knows the × for what it is", () => {
    expect(rememberedLookalikes(footer)?.(closeX)).toBe(true);
  });

  it("never rules out the step's own look, even if a fingerprint lists it", () => {
    expect(rememberedLookalikes(footer)?.(footerClose)).toBe(false);
  });

  it("is undefined for a fingerprint captured before capture remembered lookalikes", () => {
    expect(rememberedLookalikes({ signals: footerClose })).toBeUndefined();
  });
});

describe("a look remembered with a stable id", () => {
  // Flowbite's users table: each row's checkbox has one look, role checkbox,
  // named checkbox, with the same classes, and an id of its own. Remove the
  // step's row, and the next slides into the slot its nth-child path counts.
  const checkbox = (id: string): Signals => ({
    stableIds: [{ attribute: "id", value: id }],
    role: "checkbox",
    accessibleName: "checkbox",
    classTokens: ["w-4", "h-4", "rounded"],
  });
  const look = signature(checkbox("checkbox-3"));
  const step: Fingerprint = {
    signals: checkbox("checkbox-3"),
    lookalikes: [identifiedLook(look, { attribute: "id", value: "checkbox-4" })],
  };

  it("knows the next row's checkbox by its id, though it has the step's look", () => {
    expect(signature(checkbox("checkbox-4"))).toBe(look);
    expect(rememberedLookalikes(step)?.(checkbox("checkbox-4"))).toBe(true);
  });

  it("never rules out the step's own checkbox, nor one with an id nobody saw", () => {
    expect(rememberedLookalikes(step)?.(checkbox("checkbox-3"))).toBe(false);
    expect(rememberedLookalikes(step)?.(checkbox("checkbox-new"))).toBe(false);
  });

  it("never rules out the step's own id, even if a fingerprint lists it", () => {
    const listed: Fingerprint = {
      ...step,
      lookalikes: [identifiedLook(look, { attribute: "id", value: "checkbox-3" })],
    };
    expect(rememberedLookalikes(listed)?.(checkbox("checkbox-3"))).toBe(false);
  });

  it("only knows the id on an element with the step's look", () => {
    // An id names an element of one look. A link that took checkbox-4 for
    // its id is no checkbox, and its look alone says what it is.
    const link: Signals = { ...checkbox("checkbox-4"), role: "link" };
    expect(rememberedLookalikes(step)?.(link)).toBe(false);
  });
});
