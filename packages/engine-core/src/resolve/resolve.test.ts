import type { Fingerprint, Row, Signals } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import type { Candidate, CandidateProvider, RecordedSelectorName } from "../signals/candidate.ts";
import { fnv1a } from "../signals/hash.ts";
import { signature } from "./lookalikes.ts";
import type { ResolveOutcome } from "./outcome.ts";
import { resolve } from "./resolve.ts";

// Whole pages, resolved: a fingerprint, the candidates a provider would hand
// over, and whether the engine may point at one of them. Each case is a
// situation real apps put a guide through.

const candidate = (handle: string, signals: Signals): Candidate<string> => ({ handle, signals });

/** The candidate on a page whose router says it served it with this template, where one is given. */
const servedWith = (
  found: Candidate<string>,
  path?: string,
  routes?: readonly string[],
): Candidate<string> =>
  path === undefined ? found : { ...found, template: () => ({ path, ...(routes && { routes }) }) };

const page = (...candidates: Candidate<string>[]): CandidateProvider<string> => ({
  candidates: () => candidates,
});

/** A page whose provider looks recorded selectors up: each finds the candidate it maps to. */
const pageWithSelectors = (
  found: Readonly<Record<string, Candidate<string>>>,
  ...candidates: Candidate<string>[]
): CandidateProvider<string> => ({
  candidates: () => candidates,
  follow: (name, selector) => (name === "css" ? found[selector] : undefined),
});

/** The tier, then the handle the engine points at or why it won't: "exact pay", "low too_weak". */
function verdict(outcome: ResolveOutcome<string>): string {
  const what = outcome.status === "resolved" ? outcome.match.candidate.handle : outcome.reason;
  return `${outcome.tier} ${what}`;
}

/** The signals a healed outcome reports as drifted, or none for any other. */
function drifted(outcome: ResolveOutcome<string>): readonly string[] {
  return outcome.tier === "healed" ? outcome.drifted : [];
}

/** The checkout button from flow-schema's web-checkout-button fixture. */
const payNow: Fingerprint = {
  signals: {
    stableIds: [
      { attribute: "data-testid", value: "checkout-submit" },
      { attribute: "id", value: "pay-now" },
    ],
    role: "button",
    accessibleName: "Pay now",
    containerChain: [{ role: "form", name: "Payment details" }, { role: "main" }],
    textNormalized: "pay now",
    classTokens: ["btn", "btn-primary"],
    routePattern: "/checkout/:cartId",
  },
  locale: "en-US",
};

/** The same button as rendered on the page, with the route the provider read. */
const payNowOnPage: Signals = { ...payNow.signals, routePattern: "/checkout/c_91" };

/** The checkout's way back, a button in the same form. */
const backToCart = candidate("back", {
  role: "button",
  accessibleName: "Back to cart",
  containerChain: payNow.signals.containerChain,
  textNormalized: "back to cart",
  classTokens: ["btn", "btn-secondary"],
  routePattern: "/checkout/c_91",
});

/** flow-schema's web-icon-button-after-hash-stripping fixture: only a role is left to score. */
const iconButton: Fingerprint = {
  signals: { role: "button", routePattern: "/projects/:id" },
};

/** A plain "Save" button, with no stable ids to lean on. */
const save: Fingerprint = {
  signals: {
    role: "button",
    accessibleName: "Save",
    containerChain: [{ role: "form", name: "Billing details" }, { role: "main" }],
    textNormalized: "save",
    classTokens: ["btn", "btn-primary"],
  },
  locale: "en-US",
};

/** The Save button, relabelled. */
const saveLabelled = (label: string) =>
  candidate("save", {
    ...save.signals,
    accessibleName: label,
    textNormalized: label.toLowerCase(),
  });

const saveAsDraft: Signals = {
  role: "button",
  accessibleName: "Save as draft",
  containerChain: [{ role: "form", name: "Billing details" }, { role: "main" }],
  textNormalized: "save as draft",
  classTokens: ["btn", "btn-secondary"],
};

/** The pay button with no stable ids, captured in English. */
const payWithoutIds: Fingerprint = {
  signals: {
    role: "button",
    accessibleName: "Pay now",
    containerChain: [{ role: "form", name: "Payment details" }, { role: "main" }],
    classTokens: ["btn", "btn-primary"],
  },
  locale: "en-US",
};

/** The pay button translated to German. */
const jetztBezahlen = candidate("pay", {
  role: "button",
  accessibleName: "Jetzt bezahlen",
  containerChain: [{ role: "form", name: "Zahlungsdaten" }, { role: "main" }],
  classTokens: ["btn", "btn-primary"],
});

/**
 * A half-translated checkout: the form is in German, but a third-party
 * widget in the sidebar still says "Pay now".
 */
const halfTranslatedCheckout = page(
  candidate("widget", {
    role: "button",
    accessibleName: "Pay now",
    containerChain: [{ role: "complementary" }],
    classTokens: ["widget-cta"],
  }),
  jetztBezahlen,
);

/** The invoices toolbar, where none of the buttons has a stable id. */
const invoicesToolbar = { containerChain: [{ role: "main" }], routePattern: "/invoices" };

const invoicesButton = (handle: string, name: string, classTokens = ["btn"]) =>
  candidate(handle, {
    role: "button",
    accessibleName: name,
    textNormalized: name.toLowerCase(),
    classTokens,
    ...invoicesToolbar,
  });

const exportButton = invoicesButton("export", "Export invoices", ["btn", "btn-primary"]);
const importButton = invoicesButton("import", "Import invoices");
const exportInvoices: Fingerprint = { signals: exportButton.signals };

/** Every row of an invoices table has the same "More actions" button. */
const moreActions: Fingerprint = {
  signals: { role: "button", accessibleName: "More actions" },
};

const row = (n: number) =>
  candidate(`row ${n}`, { role: "button", accessibleName: "More actions" });

describe("exact", () => {
  it("finds a button alone on the page, with no runner-up to compare", () => {
    expect(verdict(resolve(payNow, page(candidate("pay", payNowOnPage))))).toBe("exact pay");
  });

  it("puts Save clear of Save as draft next to it, with no stable id needed to be exact", () => {
    // A step a PM picked without a developer has no stable id. On an
    // unchanged page it must report nothing, or every view would be a heal.
    const outcome = resolve(
      save,
      page(candidate("draft", saveAsDraft), candidate("save", save.signals)),
    );
    expect(verdict(outcome)).toBe("exact save");
  });

  it("finds a translated button with no stable id by its role, form and classes", () => {
    // Text isn't compared across languages, so role (4), container roles (2)
    // and classes (1) are all the evidence there is. 7 clears the minimum.
    // The translation isn't drift, and the names aren't checked: neither was
    // compared.
    const outcome = resolve(payWithoutIds, halfTranslatedCheckout, { locale: "de-DE" });
    expect(verdict(outcome)).toBe("exact pay");
    expect(outcome.status === "resolved" && outcome.match.evidence).toBe(7);
  });

  it("finds an unnamed icon button by its role and dialog, at exactly the minimum evidence", () => {
    // Role (4) and container (2) make 6, and it's the only button in the
    // dialog. With no name in the fingerprint there is no name to check.
    const close: Fingerprint = {
      signals: { role: "button", containerChain: [{ role: "dialog", name: "Invite members" }] },
    };
    const outcome = resolve(
      close,
      page(
        candidate("close", {
          role: "button",
          containerChain: [{ role: "dialog", name: "Invite members" }],
        }),
        candidate("help", {
          role: "link",
          accessibleName: "Help",
          containerChain: [{ role: "main" }],
        }),
      ),
    );
    expect(verdict(outcome)).toBe("exact close");
  });

  it("resolves a lead of exactly the margin", () => {
    // "Create new project" shares 2 words with "Create project" and has 1
    // more, which counts twice: 2 / (2 + 2). So it scores 0.5 on the name and
    // 0.75 in total: exactly 0.25 behind.
    const outcome = resolve(
      { signals: { role: "button", accessibleName: "Create project" } },
      page(
        candidate("new", { role: "button", accessibleName: "Create new project" }),
        candidate("create", { role: "button", accessibleName: "Create project" }),
      ),
    );
    expect(verdict(outcome)).toBe("exact create");
  });

  it("finds Export invoices next to Import invoices, on a page nobody changed", () => {
    // Without a stable id, the names are what tell the two apart, and they
    // differ by one word. By letters alone they are 0.86 alike, which would
    // put Import at 0.91, inside the margin. By words they are 0.2, and
    // Import scores 0.61.
    const outcome = resolve(exportInvoices, page(exportButton, importButton));
    expect(verdict(outcome)).toBe("exact export");
  });
});

describe("healed", () => {
  it("heals the checkout button whose label changed but whose test id didn't", () => {
    const outcome = resolve(
      payNow,
      page(
        backToCart,
        candidate("pay", {
          ...payNowOnPage,
          accessibleName: "Complete purchase",
          textNormalized: "complete purchase",
        }),
      ),
    );
    expect(verdict(outcome)).toBe("healed pay");
    expect(drifted(outcome)).toEqual(["accessibleName", "textNormalized"]);
  });

  it("heals the checkout button after a relabel and a restyle, reporting each in the breakdown", () => {
    const outcome = resolve(
      payNow,
      page(
        backToCart,
        candidate("pay", {
          ...payNowOnPage,
          accessibleName: "Complete purchase",
          textNormalized: "complete purchase",
          classTokens: ["button", "button--primary"],
        }),
      ),
    );
    expect(verdict(outcome)).toBe("healed pay");
    expect(drifted(outcome)).toEqual(["accessibleName", "textNormalized", "classTokens"]);
    // The breakdown says what carried the match and how far the rest moved.
    if (outcome.status !== "resolved") return;
    expect(outcome.match.breakdown.stableIds?.similarity).toBe(1);
    expect(outcome.match.breakdown.classTokens?.similarity).toBe(0);
  });

  it("heals the checkout button after a refactor dropped its test ids", () => {
    // Its name still matches, so nothing else needs to vouch for it.
    const withoutIds = { ...payNowOnPage, stableIds: undefined };
    const outcome = resolve(payNow, page(backToCart, candidate("pay", withoutIds)));
    expect(verdict(outcome)).toBe("healed pay");
    expect(drifted(outcome)).toEqual(["stableIds"]);
  });

  it("heals Create project renamed to Create new project, a name exactly half alike", () => {
    // By words, the two share 2 and one has 1 more, which counts twice: 2 / 4.
    const createProject: Fingerprint = {
      signals: {
        ...save.signals,
        accessibleName: "Create project",
        textNormalized: "create project",
      },
    };
    const outcome = resolve(
      createProject,
      page(
        candidate("create", {
          ...createProject.signals,
          accessibleName: "Create new project",
          textNormalized: "create new project",
        }),
      ),
    );
    expect(verdict(outcome)).toBe("healed create");
    expect(drifted(outcome)).toEqual(["accessibleName", "textNormalized"]);
  });

  it("heals Add member that became Add members, a word with a new ending", () => {
    // "members" is "member" with an ending, so the two labels share their
    // words, and the letters make them 0.95 alike.
    const addMember: Fingerprint = {
      signals: { ...save.signals, accessibleName: "Add member", textNormalized: "add member" },
    };
    const outcome = resolve(
      addMember,
      page(
        candidate("add", {
          ...addMember.signals,
          accessibleName: "Add members",
          textNormalized: "add members",
        }),
      ),
    );
    expect(verdict(outcome)).toBe("healed add");
  });

  it("heals a button whose aria-label was removed while its visible text stayed", () => {
    // The name fell back to the text, "Save", so the name scores 0.2 but the
    // text still matches exactly. The closer of the two is what counts.
    const labelled: Fingerprint = {
      ...save,
      signals: { ...save.signals, accessibleName: "Save billing details" },
    };
    const outcome = resolve(labelled, page(candidate("save", save.signals)));
    expect(verdict(outcome)).toBe("healed save");
    expect(drifted(outcome)).toEqual(["accessibleName"]);
  });
});

describe("no candidates", () => {
  it("abstains on an empty page", () => {
    const outcome = resolve(payNow, page());
    expect(outcome).toEqual({
      status: "abstained",
      tier: "abstain",
      reason: "no_candidates",
      closest: [],
    });
  });

  it("abstains when every candidate is on another route, such as an embedded help iframe", () => {
    const help = candidate("help", { ...payNowOnPage, routePattern: "/help/articles/payments" });
    expect(verdict(resolve(payNow, page(help)))).toBe("abstain no_candidates");
  });

  // The benchmark's project-new and next-app-new case pages: /projects/:slug
  // fits /projects/new too, where the app serves a New project form with a
  // Save of its own. The router says which template served each page, and
  // the form is served with /projects/new (ODUX-149).
  describe("on a page the app's router served with another template", () => {
    const projectSave: Fingerprint = {
      ...save,
      signals: {
        ...save.signals,
        routePattern: "/projects/:slug",
        routeTemplate: "/projects/[slug]",
        recordedSelectors: { css: "button.btn.btn-primary" },
      },
    };
    const saveOn = (route: string, template?: string) =>
      servedWith(candidate("save", { ...save.signals, routePattern: route }), template);

    it("shows nothing on the New project form, served with its own template", () => {
      const outcome = resolve(projectSave, page(saveOn("/projects/new", "/projects/new")));
      expect(verdict(outcome)).toBe("abstain no_candidates");
    });

    it("won't follow the recorded selector onto the form either", () => {
      const formSave = saveOn("/projects/new", "/projects/new");
      const outcome = resolve(
        projectSave,
        pageWithSelectors({ "button.btn.btn-primary": formSave }, formSave),
      );
      expect(verdict(outcome)).toBe("abstain no_candidates");
    });

    it("shows on another project's page, served with the step's template", () => {
      const outcome = resolve(
        projectSave,
        page(saveOn("/projects/globex-portal", "/projects/[slug]")),
      );
      expect(verdict(outcome)).toBe("exact save");
    });

    // A later release renames the folder, [slug] to [projectSlug], and the
    // URLs stay: the page is still served by the step's route.
    it("shows on a project's page whose route a later release renamed the parameter of", () => {
      const outcome = resolve(
        projectSave,
        page(saveOn("/projects/globex-portal", "/projects/[projectSlug]")),
      );
      expect(verdict(outcome)).toBe("exact save");
    });

    // A page whose template can't be read, such as one Next.js doesn't
    // serve, is looked on by its route, as before.
    it("looks by the route alone where the page's template can't be read", () => {
      expect(verdict(resolve(projectSave, page(saveOn("/projects/new"))))).toBe("exact save");
    });
  });

  // Vue Router: release one routes /projects/:id to a project's page, where
  // the step is captured. Release two makes the route /projects/:id(\d+),
  // to leave room for a team's page at /projects/:slug, whose Save looks
  // as a project's does. The router lists both, and the list says which is
  // the step's (ODUX-151's pattern-added case pages).
  describe("after a release says what the step's parameter may match", () => {
    const projectSave: Fingerprint = {
      ...save,
      signals: {
        ...save.signals,
        routePattern: "/projects/:id",
        routeTemplate: "/projects/:id",
        recordedSelectors: { css: "button.btn.btn-primary" },
      },
    };
    const releaseTwo = ["/projects/:id(\\d+)", "/projects/:slug"];
    const saveOn = (route: string, template: string, routes = releaseTwo) =>
      servedWith(candidate("save", { ...save.signals, routePattern: route }), template, routes);

    it("shows on a project's page, served with the route the release wrote", () => {
      const outcome = resolve(projectSave, page(saveOn("/projects/42", "/projects/:id(\\d+)")));
      expect(verdict(outcome)).toBe("exact save");
    });

    it("shows nothing on the team's page the release added, nor follows a selector there", () => {
      const teamSave = saveOn("/projects/acme", "/projects/:slug");
      expect(verdict(resolve(projectSave, page(teamSave)))).toBe("abstain no_candidates");
      const outcome = resolve(
        projectSave,
        pageWithSelectors({ "button.btn.btn-primary": teamSave }, teamSave),
      );
      expect(verdict(outcome)).toBe("abstain no_candidates");
    });

    // Renamed as well, /projects/:projectId(\d+), neither route is named
    // as the step's was. The template says nothing, and the route pattern
    // decides: the step shows on both, as every selector-based DAP does. A
    // known limit, as the release is rare (ODUX-159).
    it("looks by the route alone where a rename leaves nothing to tell the routes apart", () => {
      const renamed = ["/projects/:projectId(\\d+)", "/projects/:slug"];
      const own = saveOn("/projects/42", "/projects/:projectId(\\d+)", renamed);
      const team = saveOn("/projects/acme", "/projects/:slug", renamed);
      expect(verdict(resolve(projectSave, page(own)))).toBe("exact save");
      expect(verdict(resolve(projectSave, page(team)))).toBe("exact save");
    });
  });

  // The app's developer states each page's route in data-odux-route, and
  // the New project form states /projects/new, which the step's pattern
  // /projects/:slug matches (ODUX-149).
  describe("in a part of the page that states another route", () => {
    const projectSave: Fingerprint = {
      ...save,
      signals: {
        ...save.signals,
        routePattern: "/projects/:slug",
        statedRoute: "/projects/:slug",
        recordedSelectors: { css: "button.btn.btn-primary" },
      },
    };
    const saveUnder = (stated?: string) =>
      candidate("save", { ...save.signals, routePattern: "/projects/new", statedRoute: stated });

    it("shows nothing on the New project form, which states its own route", () => {
      const outcome = resolve(projectSave, page(saveUnder("/projects/new")));
      expect(verdict(outcome)).toBe("abstain no_candidates");
    });

    it("won't follow the recorded selector onto the form either", () => {
      const formSave = saveUnder("/projects/new");
      const outcome = resolve(
        projectSave,
        pageWithSelectors({ "button.btn.btn-primary": formSave }, formSave),
      );
      expect(verdict(outcome)).toBe("abstain no_candidates");
    });

    it("shows where the route is stated with its parameter renamed", () => {
      expect(verdict(resolve(projectSave, page(saveUnder("/projects/:projectSlug"))))).toBe(
        "exact save",
      );
    });

    // A layout's route that covers the step's says nothing against it.
    it("shows where the nearest stated route covers the step's", () => {
      expect(verdict(resolve(projectSave, page(saveUnder("/projects/*"))))).toBe("exact save");
    });

    it("looks by the route alone where nothing is stated around the element", () => {
      expect(verdict(resolve(projectSave, page(saveUnder())))).toBe("exact save");
    });
  });
});

describe("too weak", () => {
  it("abstains on the only button when the fingerprint holds just a role", () => {
    // The margin alone would resolve this: the button scores 1 and the link 0.
    // But "a button" isn't an identity. Once the real one is gone, any other
    // button that is alone on the page would match just as well. It leads, so
    // it is low rather than a plain abstain.
    const outcome = resolve(
      iconButton,
      page(candidate("button", { role: "button" }), candidate("link", { role: "link" })),
    );
    expect(verdict(outcome)).toBe("low too_weak");
    // The link is no rival, so only the button is reported, with the total
    // that the margin alone would have accepted.
    if (outcome.status !== "abstained") return;
    expect(outcome.closest.map((score) => [score.candidate.handle, score.total])).toEqual([
      ["button", 1],
    ]);
  });

  it("abstains on a button known only by its role and class names", () => {
    // Role (4) and classes (1) make 5. Class names style many elements, so the
    // one button with them today may not be the one the guide meant tomorrow.
    const outcome = resolve(
      { signals: { role: "button", classTokens: ["btn", "btn-icon"] } },
      page(candidate("icon", { role: "button", classTokens: ["btn", "btn-icon"] })),
    );
    expect(verdict(outcome)).toBe("low too_weak");
  });

  it("calls a thin match too weak, not ambiguous, when it also ties", () => {
    // A toolbar of icon buttons. Telling them apart wouldn't make a role
    // enough. No one button leads, so there is none to ask the author about.
    const toolbar = page(
      candidate("bold", { role: "button" }),
      candidate("italic", { role: "button" }),
      candidate("link", { role: "button" }),
    );
    expect(verdict(resolve(iconButton, toolbar))).toBe("abstain too_weak");
  });
});

describe("ambiguous", () => {
  it("abstains between a renamed Save changes and Save as draft", () => {
    // Without a stable id, text alone can't say which of the two is the old
    // Save button. Names are checked only once a candidate leads, so this
    // reads as lookalikes, not as a rename.
    const outcome = resolve(
      save,
      page(candidate("draft", saveAsDraft), saveLabelled("Save changes")),
    );
    expect(verdict(outcome)).toBe("abstain ambiguous");
  });

  it("abstains when the test id and the name point at different buttons", () => {
    // The test id moved to the coupon button in a refactor, while "Pay now"
    // kept its label but lost its ids.
    const outcome = resolve(
      payNow,
      page(
        candidate("coupon", {
          ...payNowOnPage,
          accessibleName: "Apply coupon",
          textNormalized: "apply coupon",
        }),
        candidate("pay", { ...payNowOnPage, stableIds: [{ attribute: "id", value: "pay" }] }),
      ),
    );
    expect(verdict(outcome)).toBe("abstain ambiguous");
  });

  it("abstains between two buttons in the same form on a translated page", () => {
    // With text skipped, Pay and Back differ only by one class name. Without
    // a stable id there is nothing else to tell them apart by.
    const outcome = resolve(
      payWithoutIds,
      page(
        candidate("back", {
          role: "button",
          accessibleName: "Zurück",
          containerChain: [{ role: "form", name: "Zahlungsdaten" }, { role: "main" }],
          classTokens: ["btn", "btn-secondary"],
        }),
        jetztBezahlen,
      ),
      { locale: "de-DE" },
    );
    expect(verdict(outcome)).toBe("abstain ambiguous");
  });

  it("abstains between identical rows, reporting the first three in the page's order", () => {
    // Every row scores the same, so none leads. Nothing orders rows that tie
    // but the page, so the report names the first three as they come.
    const outcome = resolve(moreActions, page(row(0), row(1), row(2), row(3)));
    expect(verdict(outcome)).toBe("abstain ambiguous");
    if (outcome.status !== "abstained") return;
    expect(outcome.closest.map((score) => score.candidate.handle)).toEqual([
      "row 0",
      "row 1",
      "row 2",
    ]);
  });
});

describe("name mismatch", () => {
  it("abstains on Delete when Save is removed and Delete is left alone in the form", () => {
    // Role (4), form (2) and half the classes (0.5) give Delete 6.5 evidence
    // and the lead over nothing. Only its name, which scores 0, says it isn't
    // Save. The author is shown Delete and asked, rather than the user.
    const outcome = resolve(
      save,
      page(
        candidate("delete", {
          role: "button",
          accessibleName: "Delete",
          containerChain: [{ role: "form", name: "Billing details" }, { role: "main" }],
          textNormalized: "delete",
          classTokens: ["btn", "btn-danger"],
        }),
      ),
    );
    expect(verdict(outcome)).toBe("low name_mismatch");
    if (outcome.status !== "abstained") return;
    expect(outcome.closest.map((score) => [score.candidate.handle, score.evidence])).toEqual([
      ["delete", 6.5],
    ]);
  });

  it("abstains on Apply coupon after the pay button moves into a payment provider's frame", () => {
    // The provider's cross-origin frame can't be read, so the real button is
    // no candidate. Apply coupon has a test id of its own, which doesn't vouch
    // for it: only a stable id the fingerprint holds does.
    const outcome = resolve(
      payNow,
      page(
        candidate("coupon", {
          stableIds: [{ attribute: "data-testid", value: "apply-coupon" }],
          role: "button",
          accessibleName: "Apply coupon",
          containerChain: payNow.signals.containerChain,
          textNormalized: "apply coupon",
          classTokens: ["btn", "btn-secondary"],
          routePattern: "/checkout/c_91",
        }),
        candidate("help", {
          role: "link",
          accessibleName: "Help",
          containerChain: [{ role: "navigation" }],
          routePattern: "/checkout/c_91",
        }),
      ),
    );
    expect(verdict(outcome)).toBe("low name_mismatch");
  });

  it("won't point at Export invoices once Archive invoices is removed", () => {
    // Nothing else on the toolbar comes close, so Export leads with plenty of
    // evidence. By letters alone the names are 0.55 alike, which would pass
    // the name check. They differ by a whole word, and by words they are 0.2.
    const archiveInvoices: Fingerprint = {
      signals: invoicesButton("archive", "Archive invoices").signals,
    };
    const heading = candidate("heading", {
      role: "heading",
      textNormalized: "invoices",
      ...invoicesToolbar,
    });
    const outcome = resolve(archiveInvoices, page(exportButton, heading));
    expect(verdict(outcome)).toBe("low name_mismatch");
    if (outcome.status !== "abstained") return;
    expect(outcome.closest.map((score) => score.candidate.handle)).toEqual(["export"]);
  });

  it("abstains on Save renamed to Save changes, with no stable id to vouch for it", () => {
    // The cost of the check: by words, "save changes" shares 1 word with
    // "save" and has 1 more, which counts twice: 1 / 3. The author confirms
    // the button once and the step shows again.
    expect(verdict(resolve(save, page(saveLabelled("Save changes"))))).toBe("low name_mismatch");
  });

  it("abstains on Save renamed to Save order, a word it didn't have", () => {
    // By letters alone the two are exactly 0.5 alike, enough to heal. The
    // added word makes them 0.33, as with Save changes.
    expect(verdict(resolve(save, page(saveLabelled("Save order"))))).toBe("low name_mismatch");
  });

  it("abstains on Delete invoice renamed to Remove invoice, a word swapped for a synonym", () => {
    // The cost of comparing words: a swapped word is a swapped word, whether
    // it means the same or not. This rename differs from Delete invoice the
    // way Archive invoices differs from Export invoices, so the step can't
    // heal onto one and refuse the other. The author confirms it once.
    const deleteInvoice: Fingerprint = {
      signals: invoicesButton("delete", "Delete invoice").signals,
    };
    const outcome = resolve(deleteInvoice, page(invoicesButton("delete", "Remove invoice")));
    expect(verdict(outcome)).toBe("low name_mismatch");
  });

  it("trusts a test id over a rewritten label", () => {
    // The same rewrite as Save changes, but the fingerprint's test id matched.
    const withId: Fingerprint = {
      ...save,
      signals: { ...save.signals, stableIds: [{ attribute: "data-testid", value: "save" }] },
    };
    const outcome = resolve(
      withId,
      page(
        candidate("save", {
          ...withId.signals,
          accessibleName: "Update",
          textNormalized: "update",
        }),
      ),
    );
    expect(verdict(outcome)).toBe("healed save");
  });
});

describe("remembered lookalikes", () => {
  // Capture stores the look of each element that resembled the step or sat
  // near it (lookalikes.ts). Each fingerprint below remembers what capture
  // would have seen on its page. Without `lookalikes`, a fingerprint
  // resolves as one captured before capture remembered them.

  /**
   * shadcn/ui's Tasks example: the Status filter above the table, and the
   * table's Status column header, which sorts it. They share role, name and
   * text, and Tailwind gives them most of the same classes, cut short here.
   */
  const shadcnButton = (name: string, classTokens: string[]): Signals => ({
    role: "button",
    accessibleName: name,
    textNormalized: name.toLowerCase(),
    classTokens,
    routePattern: "/tasks",
  });
  const statusFilterOnPage = shadcnButton("Status", [
    "inline-flex",
    "h-8",
    "border-dashed",
    "px-3",
  ]);
  const statusHeader = shadcnButton("Status", ["inline-flex", "h-8", "-ml-3"]);
  const viewButton = shadcnButton("View", ["inline-flex", "h-8", "ml-auto"]);
  const statusFilter: Fingerprint = {
    signals: statusFilterOnPage,
    lookalikes: [signature(statusHeader)],
  };

  it("won't take the Status column header for shadcn's deleted Status filter", () => {
    // Before capture remembered lookalikes, the header won by default and
    // the guide showed on it, silently. It still looks as it did at
    // capture, so it's the header. View, which capture didn't remember, is
    // judged next, and carries too little evidence.
    const deleted = page(candidate("header", statusHeader), candidate("view", viewButton));
    expect(verdict(resolve({ signals: statusFilter.signals }, deleted))).toBe("healed header");
    expect(verdict(resolve(statusFilter, deleted))).toBe("abstain too_weak");
  });

  /** Bootstrap's modal, with the × and the footer button both named Close. */
  const shareDialog = [{ role: "dialog", name: "Share this dashboard" }];
  const footerCloseOnPage: Signals = {
    role: "button",
    accessibleName: "Close",
    containerChain: shareDialog,
    textNormalized: "close",
    classTokens: ["btn", "btn-secondary"],
    routePattern: "/dashboard",
  };
  const closeX: Signals = {
    role: "button",
    accessibleName: "Close",
    containerChain: shareDialog,
    classTokens: ["btn-close"],
    routePattern: "/dashboard",
  };
  const share: Signals = {
    ...footerCloseOnPage,
    accessibleName: "Share",
    textNormalized: "share",
    classTokens: ["btn", "btn-primary"],
  };

  it("resolves Bootstrap's footer Close on an unchanged modal, though the × is also named Close", () => {
    // The footer button leads the × only by its text and classes, 3 of 13,
    // under the margin of 3.25. The × is remembered, and against an exact
    // match a remembered lookalike isn't a rival.
    const modal = page(
      candidate("x", closeX),
      candidate("close", footerCloseOnPage),
      candidate("share", share),
    );
    expect(verdict(resolve({ signals: footerCloseOnPage }, modal))).toBe("abstain ambiguous");
    const footerClose = { signals: footerCloseOnPage, lookalikes: [closeX, share].map(signature) };
    expect(verdict(resolve(footerClose, modal))).toBe("exact close");
  });

  /**
   * Flowbite's admin dashboard: the apps button carries the notification
   * bell's hidden text, View notifications, and their classes differ by one.
   */
  const flowbiteButton = (name: string, extra: string[] = []): Signals => ({
    role: "button",
    accessibleName: name,
    containerChain: [{ role: "navigation" }],
    textNormalized: name.toLowerCase(),
    classTokens: ["p-2", "text-gray-500", "rounded-lg", "hover:bg-gray-100", ...extra],
    routePattern: "/users",
  });
  const appsOnPage = flowbiteButton("View notifications", ["sm:flex"]);
  const bell = flowbiteButton("View notifications");

  it("counts Flowbite's bell as a rival again once it's renamed, since it no longer looks as it did", () => {
    // Renamed View all notifications, the bell is no longer provably the
    // bell, so it counts against the apps button as any candidate would,
    // and comes within the margin: 0.76 against 1.
    const apps: Fingerprint = { signals: appsOnPage, lookalikes: [signature(bell)] };
    const unchanged = page(candidate("bell", bell), candidate("apps", appsOnPage));
    expect(verdict(resolve(apps, unchanged))).toBe("exact apps");
    const renamed = page(
      candidate("bell", flowbiteButton("View all notifications")),
      candidate("apps", appsOnPage),
    );
    expect(verdict(resolve(apps, renamed))).toBe("abstain ambiguous");
  });

  /** Django admin's invoice list: a checkbox on every row, named after its invoice. */
  const rowCheckbox = (invoice: string): Signals => ({
    role: "checkbox",
    accessibleName: `Select this object for an action - ${invoice}`,
    containerChain: [{ role: "form" }, { role: "main" }],
    classTokens: ["action-select"],
    routePattern: "/admin/invoices",
  });
  const rowsOnPage = (...invoices: string[]) =>
    page(...invoices.map((invoice) => candidate(invoice, rowCheckbox(invoice))));
  const selectInv251: Fingerprint = {
    signals: rowCheckbox("INV-251"),
    lookalikes: ["INV-250", "INV-25", "INV-249"].map((invoice) => signature(rowCheckbox(invoice))),
  };

  it("resolves INV-251's checkbox next to INV-25's, whose name is a digit shorter", () => {
    // Text similarity forgives small edits, so the other rows' checkboxes
    // come within the margin of an exact match. They were all remembered.
    const unchanged = rowsOnPage("INV-251", "INV-250", "INV-25", "INV-249");
    expect(verdict(resolve({ signals: selectInv251.signals }, unchanged))).toBe(
      "abstain ambiguous",
    );
    expect(verdict(resolve(selectInv251, unchanged))).toBe("exact INV-251");
  });

  it("won't heal onto a row added after capture once the step's row is deleted", () => {
    // INV-251's row is deleted and INV-260's added. Nobody remembered
    // INV-260's checkbox, and its name is 0.95 alike. A healed winner must
    // still lead every rival, remembered or not, so it doesn't lead INV-250's.
    // If remembered rows didn't count against it, it would heal silently onto
    // the wrong row.
    const outcome = resolve(selectInv251, rowsOnPage("INV-260", "INV-250", "INV-25", "INV-249"));
    expect(verdict(outcome)).toBe("abstain ambiguous");
    if (outcome.status !== "abstained") return;
    expect(outcome.closest.map((score) => score.candidate.handle)).toEqual([
      "INV-260",
      "INV-25",
      "INV-250",
    ]);
  });

  it("leaves identical rows tied, never ruling out the step's own look", () => {
    // Each row's More actions button looks exactly as the step's does, so
    // capture never stores that look. A fingerprint that listed it anyway
    // can't rule out its own element: the rows still tie, in the page's
    // order.
    const listsOwnLook = { ...moreActions, lookalikes: [signature(moreActions.signals)] };
    const outcome = resolve(listsOwnLook, page(row(0), row(1), row(2), row(3)));
    expect(verdict(outcome)).toBe("abstain ambiguous");
    if (outcome.status !== "abstained") return;
    expect(outcome.closest.map((score) => score.candidate.handle)).toEqual([
      "row 0",
      "row 1",
      "row 2",
    ]);
  });

  it("says there are no candidates when everything left is a remembered lookalike", () => {
    // On a page this small, capture remembers every element around the step,
    // so once the filter is deleted nothing left could be it.
    expect(verdict(resolve(statusFilter, page(candidate("header", statusHeader))))).toBe(
      "abstain no_candidates",
    );
  });
});

describe("named by its text", () => {
  // A clickable <div>, or an <a> with no href, has no role and so no
  // accessible name. Its text stands in for one (scorer.ts), which lifts it
  // over the evidence floor on a page nobody changed.

  /** One of the three toolbar actions of the clickable-div case page, `<div class="tb-item">`. */
  const toolbarDiv = (handle: string, text: string) =>
    candidate(handle, {
      textNormalized: text.toLowerCase(),
      classTokens: ["tb-item"],
      containerChain: [{ role: "main" }],
      routePattern: "/clickable-div/",
    });
  const exportDiv = toolbarDiv("export", "Export");
  const importDiv = toolbarDiv("import", "Import");
  const archiveDiv = toolbarDiv("archive", "Archive");

  it("finds a toolbar's Export <div> beside Import and Archive, which share its class", () => {
    // 5 of the 6 points the floor asks for, before its text counted as its
    // name. A selector finds it, so showing nothing here broke parity, and
    // showing it flagged asked its author about a page nobody changed.
    const outcome = resolve({ signals: exportDiv.signals }, page(exportDiv, importDiv, archiveDiv));
    expect(verdict(outcome)).toBe("exact export");
    expect(outcome.status === "resolved" && outcome.match.evidence).toBe(9);
  });

  it("finds Semantic UI's Browse, an <a> with no href, on a page with no landmark", () => {
    const item = (handle: string, text: string) =>
      candidate(handle, { textNormalized: text, classTokens: ["item"] });
    const browse = item("browse", "browse");
    const outcome = resolve(
      { signals: browse.signals },
      page(browse, item("submit", "submit"), item("help", "help")),
    );
    expect(verdict(outcome)).toBe("exact browse");
    expect(outcome.status === "resolved" && outcome.match.evidence).toBe(7);
  });

  it("won't point at Export once the Archive <div> is removed", () => {
    // What is left shares Archive's class and landmark, 3 points, and no
    // word of its name.
    const outcome = resolve({ signals: archiveDiv.signals }, page(exportDiv, importDiv));
    expect(verdict(outcome)).toBe("abstain too_weak");
  });

  it("calls a <div> reworded with another word too weak, since its name and text go together", () => {
    // Archive becomes Remove. A real button keeps its role's 4 points and
    // fails the name check. The <div> has only its class and its landmark
    // left, 3 points, so it shows only where a recorded selector finds it,
    // flagged.
    const outcome = resolve({ signals: archiveDiv.signals }, page(toolbarDiv("archive", "Remove")));
    expect(verdict(outcome)).toBe("low too_weak");
  });

  it("heals a <div> rebuilt as a real button, whose content now names it", () => {
    const rebuilt = candidate("export", {
      ...exportDiv.signals,
      role: "button",
      accessibleName: "Export",
      classTokens: ["btn"],
    });
    const outcome = resolve({ signals: exportDiv.signals }, page(rebuilt, importDiv, archiveDiv));
    expect(verdict(outcome)).toBe("healed export");
    expect(drifted(outcome)).toEqual(["classTokens"]);
  });

  /**
   * `<td><div class="ui button"><span>Approve</span></div></td>`: the cell
   * around the button and the span inside it show the same text, so each is
   * named by it too, and scores 6 to the button's 7.
   */
  const button = candidate("button", { textNormalized: "approve", classTokens: ["ui", "button"] });
  const cell = candidate("cell", { textNormalized: "approve" });
  const span = candidate("span", { textNormalized: "approve" });

  it("finds a clickable <div> whose text sits in a <span>, inside a cell that shows nothing else", () => {
    // The cell and the span sat around the button at capture, so their look
    // is remembered: each is still the cell or the span, not the button,
    // and against an exact match neither is a rival.
    const approve: Fingerprint = {
      signals: button.signals,
      lookalikes: [signature(cell.signals)],
    };
    expect(verdict(resolve(approve, page(cell, button, span)))).toBe("exact button");
    const { lookalikes, ...forgetful } = approve;
    expect(lookalikes).toHaveLength(1);
    expect(verdict(resolve(forgetful, page(cell, button, span)))).toBe("abstain ambiguous");
  });

  it("doesn't pick between that <div> and its <span> once a restyle leaves them alike", () => {
    // With the button's classes gone, all three score 6 of 7. The cell and
    // the span are remembered, and a healed winner must lead them.
    const approve: Fingerprint = {
      signals: button.signals,
      lookalikes: [signature(cell.signals)],
    };
    const restyled = candidate("button", { textNormalized: "approve", classTokens: ["btn"] });
    expect(verdict(resolve(approve, page(cell, restyled, span)))).toBe("abstain ambiguous");
  });
});

describe("named by its icon", () => {
  // The benchmark's icon-buttons case page: a page header with a search, a
  // notifications and a settings button. Each is an icon with no label, and
  // the one class they share is emotion's hash, which capture drops. The
  // step is the bell. On its role and the header alone it scored 6, as the
  // other two did, and showed only where its selector found it, flagged.

  const iconButton = (handle: string, icon: string, name?: string) =>
    candidate(handle, {
      role: "button",
      ...(name === undefined ? {} : { accessibleName: name }),
      icon,
      containerChain: [{ role: "banner" }],
      routePattern: "/icon-buttons/",
    });
  const search = iconButton("search", "e898ed27");
  const bellButton = iconButton("bell", "0dde8956");
  const settings = iconButton("settings", "fd664370");
  const css = "button.css-1yxmbwk:nth-child(3)";
  const bell: Fingerprint = {
    signals: { ...bellButton.signals, recordedSelectors: { css } },
    lookalikes: [signature(search.signals), signature(settings.signals)],
  };
  /** A page on which the bell's recorded selector finds `at`, or nothing. */
  const found = (at: Candidate<string> | undefined, ...candidates: Candidate<string>[]) => ({
    candidates: () => candidates,
    follow: (name: string, selector: string) =>
      name === "css" && selector === css ? at : undefined,
  });
  const followed = (outcome: ResolveOutcome<string>) =>
    outcome.status === "resolved" ? outcome.followed : undefined;

  it("finds the bell between search and settings, which only their icons tell apart", () => {
    const outcome = resolve(bell, found(bellButton, search, bellButton, settings));
    expect(verdict(outcome)).toBe("exact bell");
    expect(followed(outcome)).toBeUndefined();
    expect(outcome.status === "resolved" && outcome.match.evidence).toBe(14);
  });

  it("leads them on its score, with no neighbour remembered", () => {
    // 14 of 14 against 6: the lead doesn't lean on what capture remembered.
    const forgetful: Fingerprint = { signals: bell.signals };
    expect(verdict(resolve(forgetful, page(search, bellButton, settings)))).toBe("exact bell");
  });

  it("still finds it after a rebuild rehashes the class its selector was recorded by", () => {
    // button.css-1yxmbwk finds nothing any more. A selector-based DAP's
    // positional paths still do, so this was a guide of theirs we missed.
    const outcome = resolve(bell, found(undefined, search, bellButton, settings));
    expect(verdict(outcome)).toBe("exact bell");
  });

  it("shows nothing once the bell is removed, though settings slid into its slot", () => {
    // The selector finds the settings button, third child now. Each
    // selector-based DAP shows the bell's guide on it. With its icon in its
    // look, it is still the settings button capture saw beside the bell.
    const outcome = resolve(bell, found(settings, search, settings));
    expect(outcome.status).toBe("abstained");
  });

  it("won't take a button that replaced the bell on its role and place alone", () => {
    // A release swaps the bell for a help button nobody remembered. It has
    // the role, the header, the 6 points the floor asks for and the lead.
    // Its icon is the name it fails by, as Delete fails for a removed Save.
    const help = iconButton("help", "5f1c2a90");
    expect(verdict(resolve(bell, page(help)))).toBe("low name_mismatch");
    // Where the selector finds it, it shows as it does in every other DAP,
    // but flagged for the author.
    const outcome = resolve(bell, found(help, help));
    expect(verdict(outcome)).toBe("healed help");
    expect(followed(outcome)).toEqual({ selector: "css", failed: "name_mismatch" });
  });

  it("still finds the bell exactly once every button is given an aria-label", () => {
    // The accessibility fix we ask for at pick time, made after capture.
    // The fingerprint never had a name to compare, and each icon is the
    // same. The buttons no longer look as they were remembered, and don't
    // need to: none comes within the margin.
    const labelled = [
      iconButton("search", "e898ed27", "Search"),
      iconButton("bell", "0dde8956", "Notifications"),
      iconButton("settings", "fd664370", "Settings"),
    ];
    expect(verdict(resolve(bell, found(undefined, ...labelled)))).toBe("exact bell");
  });

  /**
   * MUI's dashboard: the colour-mode toggle shows a sun in the light theme
   * and a moon in the dark one, and has no label. Beside it, Open
   * notifications, with the same classes.
   */
  const muiIconButton = (handle: string, signals: Signals) =>
    candidate(handle, {
      role: "button",
      containerChain: [{ role: "main" }],
      classTokens: ["MuiButtonBase-root", "MuiIconButton-root", "MuiIconButton-sizeSmall"],
      routePattern: "/mui-dashboard/",
      ...signals,
    });
  const notifications = muiIconButton("notifications", { accessibleName: "Open notifications" });
  const sun = muiIconButton("colour mode", { icon: "28305298" });
  const moon = muiIconButton("colour mode", { icon: "9a31c1d2" });
  const toggleCss = "button.MuiIconButton-root.css-jn7811";
  const togglePath =
    "body > div:nth-child(1) > main:nth-child(3) > div:nth-child(2) > button:nth-child(4)";
  const colourMode: Fingerprint = {
    signals: {
      ...sun.signals,
      recordedSelectors: { css: toggleCss, positionalPath: togglePath },
    },
    lookalikes: [signature(notifications.signals)],
  };
  /** A page on which the toggle's CSS selector finds `at`, and its positional path `byPath`. */
  const themed = (
    at: Candidate<string> | undefined,
    byPath: Candidate<string> | undefined,
    ...candidates: Candidate<string>[]
  ) => ({
    candidates: () => candidates,
    follow: (name: string, selector: string) =>
      name === "css" && selector === toggleCss
        ? at
        : name === "positionalPath" && selector === togglePath
          ? byPath
          : undefined,
  });

  it("finds the colour-mode toggle in the theme it was captured in, whatever its neighbour reads", () => {
    // Reworded, Open notifications no longer looks as it was remembered.
    // Before icons were read it then tied with the toggle, on 7 of 7 each.
    const reworded = muiIconButton("notifications", { accessibleName: "Show notifications" });
    expect(verdict(resolve(colourMode, themed(sun, sun, reworded, sun)))).toBe("exact colour mode");
  });

  it("shows it only where its selector finds it, flagged, in the other theme", () => {
    // The cost of naming a control by its icon: one that shows its state
    // changes its name with it. With the moon up, the toggle has only what
    // Open notifications has, 7 of 15, and an icon that isn't the one
    // captured. The author is asked, as for a renamed button.
    const outcome = resolve(colourMode, themed(moon, moon, notifications, moon));
    expect(verdict(outcome)).toBe("healed colour mode");
    expect(followed(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
    expect(drifted(outcome)).toEqual(["accessibleName", "icon"]);
  });

  it("still shows it in the other theme after a rebuild rehashes its class, by its place", () => {
    // css-jn7811 is emotion's hash, and the next build writes another, so
    // the CSS selector finds nothing. With the moon up the score can't
    // settle it either, and until the paths were followed it showed
    // nothing, where a DAP that records the element's place showed its
    // guide. The toggle is still the fourth child of the same toolbar.
    const outcome = resolve(colourMode, themed(undefined, moon, notifications, moon));
    expect(verdict(outcome)).toBe("healed colour mode");
    expect(followed(outcome)).toEqual({ selector: "positionalPath", failed: "ambiguous" });
    // With no path that finds it either, there is nothing to follow.
    expect(verdict(resolve(colourMode, themed(undefined, undefined, notifications, moon)))).toBe(
      "abstain ambiguous",
    );
  });
});

describe("twins", () => {
  // Capture counts the elements that look exactly like the step and score
  // within the margin of it (`twins`). No look can be remembered for them,
  // and the score that couldn't tell them from the step at capture can't
  // later say which of them is left. Where each sits can: the step's own
  // record first, then the place the recorded selector finds. Twins nothing
  // tells apart are left to the selector, as in a selector-based DAP
  // (ODUX-158).

  /** Semantic UI's cards: Elliot's and Jenny's each have this Approve, a <div>. */
  const approveSignals: Signals = {
    textNormalized: "approve",
    classTokens: ["ui", "basic", "green", "button"],
    routePattern: "/semantic-ui-inbox/",
  };
  const css =
    "div.card:nth-child(2) > div.extra.content > div.ui.two.buttons > div.ui.basic.green.button";
  const elliots = candidate("elliot's approve", approveSignals);
  const jennys = candidate("jenny's approve", approveSignals);
  const matts = candidate("matt's approve", approveSignals);
  const decline = candidate("decline", {
    textNormalized: "decline",
    classTokens: ["ui", "basic", "red", "button"],
    routePattern: "/semantic-ui-inbox/",
  });
  /** What each card shows, hashed, as capture and the provider read it. */
  const shows = {
    elliot: fnv1a("elliot fu new member elliot requested permission to view your contact details"),
    jenny: fnv1a("jenny hess new member jenny wants to add you to the group best friends"),
    matt: fnv1a("matt giampietro new member matt wants to add you to the group musicians"),
  };
  /** A card, three levels above its Approve, at a place among the cards. */
  const card = (content: string, place: number): Row => ({ depth: 3, place, content });
  /** The step is Jenny's Approve, on the second card. Elliot's card was beside it. */
  const approve: Fingerprint = {
    signals: {
      ...approveSignals,
      row: card(shows.jenny, 1),
      recordedSelectors: { css },
    },
    lookalikes: [signature(decline.signals)],
    twins: 1,
    twinRows: [shows.elliot],
  };
  /** The same step captured before rows were recorded for twins: only the selector says. */
  const approveByPlace: Fingerprint = {
    signals: { ...approveSignals, recordedSelectors: { css } },
    lookalikes: [signature(decline.signals)],
    twins: 1,
  };

  /**
   * A page of cards: the candidates in the page's order, the one the
   * recorded selector finds, and the card each Approve sits in.
   */
  const cards = (
    at: Candidate<string> | undefined,
    rows: ReadonlyMap<Candidate<string>, Row>,
    ...candidates: Candidate<string>[]
  ): CandidateProvider<string> & { asked: number } => {
    const provider = {
      asked: 0,
      candidates: () => candidates,
      follow: (name: string, selector: string) => {
        provider.asked++;
        return name === "css" && selector === css ? at : undefined;
      },
      row: (of: Candidate<string>, depth: number) => {
        const row = rows.get(of);
        return row?.depth === depth ? row : undefined;
      },
    };
    return provider;
  };
  const unchanged = new Map([
    [elliots, card(shows.elliot, 0)],
    [jennys, card(shows.jenny, 1)],
  ]);

  /** What told the step from its twins, or undefined when it wasn't resolved among them. */
  const chosenBy = (outcome: ResolveOutcome<string>) =>
    outcome.tier === "exact" ? outcome.chosenBy : undefined;
  const flagged = (outcome: ResolveOutcome<string>) =>
    outcome.status === "resolved" ? outcome.followed : undefined;

  describe("by the step's record", () => {
    it("takes Jenny's Approve on the unchanged page, with no flag and no selector asked", () => {
      // The two tie as they did at capture. Her card still reads as it did,
      // so nothing is put to the author about a page nobody changed.
      const page = cards(jennys, unchanged, elliots, jennys, decline);
      const outcome = resolve(approve, page);
      expect(verdict(outcome)).toBe("exact jenny's approve");
      expect(chosenBy(outcome)).toBe("record");
      expect(flagged(outcome)).toBeUndefined();
      expect(page.asked).toBe(0);
    });

    it("finds Jenny's Approve in the first card once Elliot's card is removed", () => {
      // Her card moved into the first slot. The selector looks for a second
      // card that isn't there, and so does every selector-based DAP. This
      // showed nothing: a miss, with her button on the page.
      const rows = new Map([[jennys, card(shows.jenny, 0)]]);
      const outcome = resolve(approve, cards(undefined, rows, jennys, decline));
      expect(verdict(outcome)).toBe("exact jenny's approve");
      expect(chosenBy(outcome)).toBe("record");
    });

    it("stays on Jenny's card once the cards are swapped, where the selector finds Elliot's", () => {
      // A selector-based DAP moves the guide to Elliot's request, silently.
      const rows = new Map([
        [jennys, card(shows.jenny, 0)],
        [elliots, card(shows.elliot, 1)],
      ]);
      const outcome = resolve(approve, cards(elliots, rows, jennys, elliots, decline));
      expect(verdict(outcome)).toBe("exact jenny's approve");
      expect(chosenBy(outcome)).toBe("record");
    });

    it("finds record 3's checkbox two rows down, by its key, after two rows are added above MUI's grid", () => {
      // The selector's slot holds record 1, so nothing was followed, and
      // nothing told the grid's identical checkboxes apart.
      const selectRow: Signals = {
        role: "checkbox",
        accessibleName: "Select row",
        containerChain: [{ role: "main" }],
        classTokens: ["PrivateSwitchBase-input"],
      };
      const gridRow = (id: string, place: number): Row => ({
        depth: 3,
        place,
        index: { kind: "aria_rowindex", value: place + 2 },
        key: { attribute: "data-id", value: id },
      });
      const ids = ["22", "21", "1", "2", "3", "4"];
      const boxes = ids.map((id) => candidate(`record ${id}`, selectRow));
      const rows = new Map(boxes.map((box, place) => [box, gridRow(ids[place] ?? "", place)]));
      const step: Fingerprint = {
        signals: { ...selectRow, row: gridRow("3", 2), recordedSelectors: { css } },
        twins: 3,
        twinRows: ["1", "2", "4"].map(fnv1a),
      };
      const outcome = resolve(step, cards(boxes[2], rows, ...boxes));
      expect(verdict(outcome)).toBe("exact record 3");
      expect(chosenBy(outcome)).toBe("record");
    });
  });

  describe("by most of the step's own parts, once its record is edited", () => {
    // What each element on a card shows itself, hashed. Elliot's card reads
    // New Member too, and both have Approve and Decline, so capture kept
    // only Jenny's name, her request and its group as her own.
    const part = (...texts: string[]) => texts.map(fnv1a);
    const [jennyHess, newMember, wants, bestFriends, buttons] = [
      "jennyhess",
      "newmember",
      "jennywantstoaddyoutothegroup",
      "bestfriends",
      "approvedecline",
    ];
    const elliotParts = part("elliotfu", newMember, "elliotrequested", buttons);
    const withParts: Fingerprint = {
      ...approve,
      signals: {
        ...approve.signals,
        row: { ...card(shows.jenny, 1), parts: part(jennyHess, wants, bestFriends) },
      },
    };
    const cardShowing = (place: number, parts: string[]): Row => ({
      depth: 3,
      place,
      content: fnv1a(parts.join("")),
      parts,
    });

    it("finds Jenny's Approve once her card gains a line and moves above Elliot's, where the selector finds his", () => {
      // Her card reads New Member · 2 mutual friends, so it no longer shows
      // what it did, and the second slot holds Elliot's card, a twin's. It
      // showed nothing, though her button was on the page.
      const rows = new Map([
        [
          jennys,
          cardShowing(0, part(jennyHess, "newmember·2mutualfriends", wants, bestFriends, buttons)),
        ],
        [elliots, { ...card(shows.elliot, 1), parts: elliotParts }],
      ]);
      const outcome = resolve(withParts, cards(elliots, rows, jennys, elliots, decline));
      expect(verdict(outcome)).toBe("exact jenny's approve");
      expect(chosenBy(outcome)).toBe("record");
      expect(flagged(outcome)).toBeUndefined();
    });

    it("takes her card by its place once two of her three are reworded", () => {
      // One of three is less than half: her card is taken by its place, as
      // before, where the selector still finds it.
      const rows = new Map([
        [elliots, { ...card(shows.elliot, 0), parts: elliotParts }],
        [jennys, cardShowing(1, part(jennyHess, newMember, "jennyinvitesyou", "closefriends"))],
      ]);
      const outcome = resolve(withParts, cards(jennys, rows, elliots, jennys, decline));
      expect(verdict(outcome)).toBe("exact jenny's approve");
      expect(chosenBy(outcome)).toBe("position");
    });

    it("never takes Elliot's edited card, which shares New Member, Approve and Decline with hers", () => {
      // Jenny's card is removed and Elliot's edited, so his no longer reads
      // as a twin's did. Three of his four parts are on Jenny's card too,
      // and none of her own is on his.
      const rows = new Map([
        [elliots, cardShowing(0, part("elliotfu", newMember, "elliotrequestedaccess", buttons))],
      ]);
      const outcome = resolve(withParts, cards(undefined, rows, elliots, decline));
      expect(outcome.status).toBe("abstained");
    });

    it("takes neither of two cards that keep as many of hers", () => {
      const rows = new Map([
        [elliots, cardShowing(0, part(jennyHess, "x"))],
        [jennys, cardShowing(1, part(wants, bestFriends, "y"))],
        [matts, cardShowing(2, part(jennyHess, wants))],
      ]);
      const outcome = resolve(
        { ...withParts, twins: 2 },
        cards(undefined, rows, elliots, jennys, matts),
      );
      expect(outcome.status).toBe("abstained");
    });

    it("reads no card's parts on the unchanged page", () => {
      const read: Row[] = [];
      const counting = (row: Row): Row => ({
        ...row,
        get parts() {
          read.push(row);
          return row.parts;
        },
      });
      const rows = new Map([
        [elliots, counting({ ...card(shows.elliot, 0), parts: elliotParts })],
        [
          jennys,
          counting({
            ...card(shows.jenny, 1),
            parts: part(jennyHess, newMember, wants, bestFriends, buttons),
          }),
        ],
      ]);
      expect(chosenBy(resolve(withParts, cards(jennys, rows, elliots, jennys, decline)))).toBe(
        "record",
      );
      expect(read).toHaveLength(0);
    });
  });

  describe("by the place the recorded selector finds", () => {
    it("takes Jenny's Approve where the selector finds it, with no flag, for a step that recorded no row", () => {
      // A flow captured before rows were read for twins, or a platform that
      // reads none. The selector still finds the second card's button, as
      // it does for every selector-based DAP. It was shown flagged, which
      // asked the author about a page nobody changed.
      const outcome = resolve(approveByPlace, cards(jennys, new Map(), elliots, jennys, decline));
      expect(verdict(outcome)).toBe("exact jenny's approve");
      expect(chosenBy(outcome)).toBe("position");
      expect(flagged(outcome)).toBeUndefined();
    });

    it("takes the Approve in the step's place on another user's page, whose cards nobody saw", () => {
      // Another user's requests: no card is Jenny's, and none is Elliot's.
      // The second card is all there is to go by, as it is for a selector.
      // Refusing it would hide the guide from everyone but its author.
      const [first, second] = [candidate("a", approveSignals), candidate("b", approveSignals)];
      const rows = new Map([
        [first, card(fnv1a("stevie feliciano"), 0)],
        [second, card(fnv1a("veronika ossi"), 1)],
      ]);
      const outcome = resolve(approve, cards(second, rows, first, second, decline));
      expect(verdict(outcome)).toBe("exact b");
      expect(chosenBy(outcome)).toBe("position");
    });

    it("takes Jenny's Approve in its place once her card reads differently", () => {
      // Her request gains a line. The card is no longer known by what it
      // shows, and it isn't Elliot's either.
      const rows = new Map([
        [elliots, card(shows.elliot, 0)],
        [jennys, card(fnv1a("jenny hess new member 2 mutual friends"), 1)],
      ]);
      const outcome = resolve(approve, cards(jennys, rows, elliots, jennys, decline));
      expect(verdict(outcome)).toBe("exact jenny's approve");
      expect(chosenBy(outcome)).toBe("position");
    });

    it("takes the place only while every twin is there, where nothing was remembered of their rows", () => {
      // Three requests at capture, by a platform that reads no rows: the
      // step's two twins are counted, and nothing else is known of them.
      // With all three on the page, the second is the step's, as it is for
      // a selector. Remove Jenny's card and Matt's is second, one of two
      // left. Nothing says which went, so the place alone no longer
      // decides: the selector is followed, flagged, as before twins were
      // told apart, where taking the place would show Matt's with no flag.
      const three: Fingerprint = { ...approveByPlace, twins: 2 };
      const all = resolve(three, cards(jennys, new Map(), elliots, jennys, matts, decline));
      expect(verdict(all)).toBe("exact jenny's approve");
      expect(chosenBy(all)).toBe("position");
      expect(flagged(all)).toBeUndefined();
      const without = resolve(three, cards(matts, new Map(), elliots, matts, decline));
      expect(verdict(without)).toBe("exact matt's approve");
      expect(chosenBy(without)).toBeUndefined();
      expect(flagged(without)).toEqual({ selector: "css", failed: "ambiguous" });
    });

    it("takes Django admin's Add link beside Customers, past the one beside Invoices that comes first", () => {
      // Django's sidebar has an Add link beside every model, alike in every
      // signal the score counts, so the page's order puts another model's
      // first. The recorded selector names the Customers row.
      const addLink = (model: string) =>
        candidate(`add ${model}`, {
          role: "link",
          accessibleName: "Add",
          containerChain: [{ role: "navigation", name: "Sidebar" }],
          textNormalized: "add",
          classTokens: ["addlink"],
          routePattern: "/admin/billing/invoice/",
        });
      const [invoices, customers] = [addLink("invoices"), addLink("customers")];
      const selector = "tr.model-customer > td > a.addlink";
      const addCustomer: Fingerprint = {
        signals: { ...customers.signals, recordedSelectors: { css: selector } },
        twins: 1,
      };
      const plain = resolve(addCustomer, page(invoices, customers));
      expect(verdict(plain)).toBe("abstain ambiguous");
      expect(plain.status === "abstained" && plain.closest[0]?.candidate.handle).toBe(
        "add invoices",
      );
      const outcome = resolve(addCustomer, {
        candidates: () => [invoices, customers],
        follow: (name, found) => (name === "css" && found === selector ? customers : undefined),
      });
      expect(verdict(outcome)).toBe("exact add customers");
      expect(chosenBy(outcome)).toBe("position");
      expect(flagged(outcome)).toBeUndefined();
    });
  });

  describe("by where its own link goes", () => {
    // Django's admin sidebar: a row for each model, each with an Add link.
    // The step is Add on the Customers row, which shows one thing no other
    // row does, the word Customers. Only its Add goes to
    // /admin/billing/customer/add/ (`signals.row.target`), and an edit to
    // the row's label doesn't change that (ODUX-153).
    const addLink: Signals = { role: "link", accessibleName: "Add", classTokens: ["addlink"] };
    const [addCustomer, addInvoice, addPayment, addVendor] = [
      "add customer",
      "add invoice",
      "add payment",
      "add vendor",
    ].map((handle) => candidate(handle, addLink));
    if (!addCustomer || !addInvoice || !addPayment || !addVendor) throw new Error("No links");
    const shows = (label: string) => fnv1a(`${label} add`);
    const goes = (model: string) => fnv1a(`/admin/billing/${model}/add/`);
    const sidebarRow = (content: string, place: number): Row => ({ depth: 2, place, content });
    const css = "tr:nth-child(1) > td > a.addlink";
    const theAdd: Fingerprint = {
      signals: {
        ...addLink,
        row: { depth: 2, place: 0, content: shows("customers"), target: goes("customer") },
        recordedSelectors: { css },
      },
      twins: 2,
      twinRows: [shows("invoices"), shows("payments")],
    };
    const sidebar = (
      found: Candidate<string> | undefined,
      rows: ReadonlyMap<Candidate<string>, Row>,
      targets: ReadonlyMap<Candidate<string>, string> | undefined,
      ...candidates: Candidate<string>[]
    ): CandidateProvider<string> => ({
      candidates: () => candidates,
      follow: (name, selector) => (name === "css" && selector === css ? found : undefined),
      row: (of, depth) => {
        const row = rows.get(of);
        return row?.depth === depth ? row : undefined;
      },
      ...(targets && { target: (of: Candidate<string>) => targets.get(of) }),
    });
    const linksOf = (...pairs: [Candidate<string>, string][]) => new Map(pairs);

    it("takes Add customer by where it goes once Customers is relabelled Clients, with no flag", () => {
      // No row shows Customers, Add, and Invoices and Payments still read
      // as capture remembered them: taken by its place, it was flagged as a
      // record that replaced the step's.
      const rows = new Map([
        [addCustomer, sidebarRow(shows("clients"), 0)],
        [addInvoice, sidebarRow(shows("invoices"), 1)],
        [addPayment, sidebarRow(shows("payments"), 2)],
      ]);
      const targets = linksOf(
        [addCustomer, goes("customer")],
        [addInvoice, goes("invoice")],
        [addPayment, goes("payment")],
      );
      const page = sidebar(addCustomer, rows, targets, addCustomer, addInvoice, addPayment);
      const outcome = resolve(theAdd, page);
      expect(verdict(outcome)).toBe("exact add customer");
      expect(outcome.tier === "exact" && outcome.chosenBy).toBe("record");
      expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
    });

    it("takes Add customer by where it goes once its row is edited and moved to the end", () => {
      // The selector finds Add invoice in the first row now.
      const rows = new Map([
        [addInvoice, sidebarRow(shows("invoices"), 0)],
        [addPayment, sidebarRow(shows("payments"), 1)],
        [addCustomer, sidebarRow(shows("customers (edited)"), 2)],
      ]);
      const targets = linksOf(
        [addInvoice, goes("invoice")],
        [addPayment, goes("payment")],
        [addCustomer, goes("customer")],
      );
      const page = sidebar(addInvoice, rows, targets, addInvoice, addPayment, addCustomer);
      expect(verdict(resolve(theAdd, page))).toBe("exact add customer");
    });

    it("shows a new model's Add in its place by its place, flagged, since it links elsewhere", () => {
      const rows = new Map([
        [addVendor, sidebarRow(shows("vendors"), 0)],
        [addInvoice, sidebarRow(shows("invoices"), 1)],
        [addPayment, sidebarRow(shows("payments"), 2)],
      ]);
      const targets = linksOf(
        [addVendor, goes("vendor")],
        [addInvoice, goes("invoice")],
        [addPayment, goes("payment")],
      );
      const outcome = resolve(
        theAdd,
        sidebar(addVendor, rows, targets, addVendor, addInvoice, addPayment),
      );
      expect(verdict(outcome)).toBe("exact add vendor");
      expect(outcome.tier === "exact" && outcome.chosenBy).toBe("position");
      expect(outcome).toMatchObject({ followed: { failed: "ambiguous" } });
    });

    it("won't take a link by where it goes where two twins go there", () => {
      const rows = new Map([
        [addCustomer, sidebarRow(shows("clients"), 0)],
        [addInvoice, sidebarRow(shows("invoices"), 1)],
      ]);
      const targets = linksOf([addCustomer, goes("customer")], [addInvoice, goes("customer")]);
      const outcome = resolve(theAdd, sidebar(addCustomer, rows, targets, addCustomer, addInvoice));
      expect(outcome.tier === "exact" && outcome.chosenBy).not.toBe("record");
    });

    it("goes by its place as before on a platform that reads no links", () => {
      const rows = new Map([
        [addCustomer, sidebarRow(shows("clients"), 0)],
        [addInvoice, sidebarRow(shows("invoices"), 1)],
        [addPayment, sidebarRow(shows("payments"), 2)],
      ]);
      const page = sidebar(addCustomer, rows, undefined, addCustomer, addInvoice, addPayment);
      const outcome = resolve(theAdd, page);
      expect(verdict(outcome)).toBe("exact add customer");
      expect(outcome.tier === "exact" && outcome.chosenBy).toBe("position");
      expect(outcome).toMatchObject({ followed: { failed: "ambiguous" } });
    });
  });

  describe("never a twin's", () => {
    it("won't take Elliot's Approve once Jenny's is removed, though it matches exactly and leads", () => {
      // Elliot's is alone on the page, 7 of 7. Before twins were counted the
      // guide moved to his card, silently: another record's button. The
      // selector, recorded on the second card, finds nothing there.
      const rows = new Map([[elliots, card(shows.elliot, 0)]]);
      const outcome = resolve(approve, cards(undefined, rows, elliots, decline));
      expect(verdict(outcome)).toBe("low ambiguous");
      expect(
        outcome.status === "abstained" && outcome.closest.map((c) => c.candidate.handle),
      ).toEqual(["elliot's approve"]);
      const { twins, ...uncounted } = approve;
      expect(twins).toBe(1);
      expect(verdict(resolve(uncounted, cards(undefined, rows, elliots, decline)))).toBe(
        "exact elliot's approve",
      );
    });

    it("shows nothing once Jenny's card is removed and Matt's, which was below it, slides into its slot", () => {
      // Three cards at capture, the step on the second. The selector finds
      // the second card's Approve, which is Matt's now, and a selector-based
      // DAP shows the guide there, silently. Matt's card still reads as it
      // did below Jenny's, so it is Matt's.
      const three: Fingerprint = { ...approve, twins: 2, twinRows: [shows.matt, shows.elliot] };
      const rows = new Map([
        [elliots, card(shows.elliot, 0)],
        [matts, card(shows.matt, 1)],
      ]);
      const outcome = resolve(three, cards(matts, rows, elliots, matts, decline));
      expect(verdict(outcome)).toBe("abstain ambiguous");
    });

    it("shows nothing where record 1's checkbox sits in record 3's slot and record 3 is off the page", () => {
      const selectRow: Signals = { role: "checkbox", accessibleName: "Select row" };
      const gridRow = (id: string): Row => ({ depth: 3, key: { attribute: "data-id", value: id } });
      const [one, two] = [candidate("record 1", selectRow), candidate("record 2", selectRow)];
      const step: Fingerprint = {
        signals: { ...selectRow, row: gridRow("3"), recordedSelectors: { css } },
        twins: 2,
        twinRows: ["1", "2"].map(fnv1a),
      };
      const rows = new Map([
        [one, gridRow("1")],
        [two, gridRow("2")],
      ]);
      expect(verdict(resolve(step, cards(one, rows, one, two)))).toBe("abstain ambiguous");
    });
  });

  describe("past a button with the step's look in other containers", () => {
    // An invoices page: a "More actions" button in the page's header, and
    // the same one on each invoice row of a named region, one component of
    // the app's design system with one name and one class. The header's
    // sits outside the region, so it scores within the margin of the step
    // without matching it. It holds the step back as any such rival does,
    // so the record doesn't decide and the selector is followed, flagged. A
    // known limit: no fixture shows the case, so no rule tells the header's
    // apart (ODUX-159).
    const moreActions: Signals = {
      role: "button",
      accessibleName: "More actions",
      containerChain: [{ role: "region", name: "Invoices" }, { role: "main" }],
      classTokens: ["icon-btn"],
      routePattern: "/invoices",
    };
    const inHeader = candidate("header's more actions", {
      ...moreActions,
      containerChain: [{ role: "main" }],
    });
    const [first, second] = [candidate("INV-1", moreActions), candidate("INV-2", moreActions)];
    const invoice = {
      first: fnv1a("inv-1 acme ltd 1,200.00"),
      second: fnv1a("inv-2 globex 640.00"),
    };
    const secondInvoice: Fingerprint = {
      signals: { ...moreActions, row: card(invoice.second, 1), recordedSelectors: { css } },
      twins: 2,
      twinRows: [invoice.first],
    };
    const rows = new Map([
      [first, card(invoice.first, 0)],
      [second, card(invoice.second, 1)],
    ]);

    it("shows the second invoice's button flagged, by its selector, on the unchanged page", () => {
      const outcome = resolve(secondInvoice, cards(second, rows, inHeader, first, second));
      expect(verdict(outcome)).toBe("exact INV-2");
      expect(chosenBy(outcome)).toBeUndefined();
      expect(flagged(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
    });
  });

  describe("among rows that show exactly the same thing", () => {
    // A documents list with two rows that read "Untitled document", each
    // with the same Share button, below the Budget 2027 row. What the
    // step's row showed holds for both, so capture remembers it among the
    // twins' rows too, and no row is taken for the step's record by it
    // alone. The recorded selector picks between them, as in a
    // selector-based DAP (ODUX-158).
    const shareSignals: Signals = {
      role: "button",
      accessibleName: "Share",
      classTokens: ["icon-btn"],
      routePattern: "/documents",
    };
    const shows = {
      budget: fnv1a("budget2027me18nov"),
      untitled: fnv1a("untitleddocumentme19nov"),
      renamed: fnv1a("q3planme19nov"),
    };
    const [budget, first, second] = [
      candidate("budget's share", shareSignals),
      candidate("first untitled's share", shareSignals),
      candidate("second untitled's share", shareSignals),
    ];
    /** The step is the second untitled document's Share, on the third row. */
    const secondUntitled: Fingerprint = {
      signals: { ...shareSignals, row: card(shows.untitled, 2), recordedSelectors: { css } },
      twins: 2,
      twinRows: [shows.untitled, shows.budget],
    };
    const list = (firstShows: string, secondShows: string) =>
      new Map([
        [budget, card(shows.budget, 0)],
        [first, card(firstShows, 1)],
        [second, card(secondShows, 2)],
      ]);

    it("takes the one the selector finds, with no flag, on the unchanged list", () => {
      const rows = list(shows.untitled, shows.untitled);
      const outcome = resolve(secondUntitled, cards(second, rows, budget, first, second));
      expect(verdict(outcome)).toBe("exact second untitled's share");
      expect(chosenBy(outcome)).toBe("position");
      expect(flagged(outcome)).toBeUndefined();
    });

    it("stays on the step's row once it is renamed, flagged, never on the one left untitled", () => {
      // The first untitled row is now the only one that shows what the
      // step's did. Taking it for the record showed the wrong document's
      // Share with no flag, where the selector still finds the step's.
      const rows = list(shows.untitled, shows.renamed);
      const outcome = resolve(secondUntitled, cards(second, rows, budget, first, second));
      expect(verdict(outcome)).toBe("exact second untitled's share");
      expect(chosenBy(outcome)).toBe("position");
      expect(flagged(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
    });

    it("takes the step's, with no flag, once the other untitled document is renamed", () => {
      const rows = list(shows.renamed, shows.untitled);
      const outcome = resolve(secondUntitled, cards(second, rows, budget, first, second));
      expect(verdict(outcome)).toBe("exact second untitled's share");
      expect(chosenBy(outcome)).toBe("position");
      expect(flagged(outcome)).toBeUndefined();
    });
  });

  describe("where neither says", () => {
    it("stays ambiguous where the platform reads no rows and records no selectors", () => {
      const outcome = resolve(approve, page(elliots, jennys, decline));
      expect(verdict(outcome)).toBe("abstain ambiguous");
    });

    it("takes the row the selector finds between two rows that read exactly alike", () => {
      // Flowbite's users table lists Michael Gough twice. Capture records
      // what a row shows only where no twin's row shows the same. A step
      // captured before version 11 has no number among such rows either,
      // so here they are told by their place alone.
      const editUser: Signals = { role: "button", accessibleName: "Edit user" };
      const [first, second, other] = ["first", "second", "other"].map((handle) =>
        candidate(handle, editUser),
      );
      if (!first || !second || !other) throw new Error("No rows");
      const [michael, neil] = [fnv1a("michael gough"), fnv1a("neil sims")];
      const row = (content: string, place: number): Row => ({ depth: 2, place, content });
      const step: Fingerprint = {
        signals: { ...editUser, row: { depth: 2, place: 0 }, recordedSelectors: { css } },
        twins: 2,
        twinRows: [neil],
      };
      const rows = new Map([
        [first, row(michael, 0)],
        [other, row(neil, 1)],
        [second, row(michael, 2)],
      ]);
      const outcome = resolve(step, cards(first, rows, first, other, second));
      expect(verdict(outcome)).toBe("exact first");
      expect(chosenBy(outcome)).toBe("position");
      // A new row at the top moves Neil's into the step's place.
      const moved = new Map([
        [other, row(neil, 0)],
        [first, row(michael, 1)],
        [second, row(michael, 3)],
      ]);
      expect(verdict(resolve(step, cards(other, moved, other, first, second)))).toBe(
        "abstain ambiguous",
      );
    });

    it("follows the selector, flagged, where a lookalike that isn't a twin comes within the margin too", () => {
      // A smaller Approve arrives in a new toolbar after capture, alike in
      // everything but one class: 6.8 of 7. Twins are no longer all that
      // holds the step back, so they aren't decided between, and the author
      // is asked, as for any step the score can't settle.
      const toolbarApprove = candidate("toolbar approve", {
        ...approveSignals,
        classTokens: ["ui", "basic", "green", "button", "mini"],
      });
      const outcome = resolve(approve, cards(jennys, unchanged, toolbarApprove, elliots, jennys));
      expect(verdict(outcome)).toBe("exact jenny's approve");
      expect(chosenBy(outcome)).toBeUndefined();
      expect(flagged(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
    });

    it("follows the step's positional path, flagged, where a rebuild broke the selector its place was told by", () => {
      // The step recorded no row, so among its twins only the place its CSS
      // selector finds says which it is. A redesign renames the cards'
      // wrapper, and that selector finds nothing. Jenny's Approve is still
      // where it was, and its path finds it, but a path counts every
      // sibling, so one card more or fewer above moves it. The place is
      // taken with no flag only on the CSS selector's word. Here the
      // author is asked.
      const positionalPath =
        "body > div:nth-child(2) > div:nth-child(2) > div:nth-child(3) > div:nth-child(1) > div:nth-child(1)";
      const step: Fingerprint = {
        ...approveByPlace,
        signals: { ...approveByPlace.signals, recordedSelectors: { css, positionalPath } },
      };
      const outcome = resolve(step, {
        candidates: () => [elliots, jennys, decline],
        follow: (name, selector) =>
          name === "positionalPath" && selector === positionalPath ? jennys : undefined,
      });
      expect(verdict(outcome)).toBe("exact jenny's approve");
      expect(chosenBy(outcome)).toBeUndefined();
      expect(flagged(outcome)).toEqual({ selector: "positionalPath", failed: "ambiguous" });
    });

    it("follows the selector, flagged, once every Approve is reworded Accept", () => {
      // The twins changed alike, so none matches exactly. A release changed
      // the step, which is what the flag is for.
      const accept = (handle: string) =>
        candidate(handle, { ...approveSignals, textNormalized: "accept" });
      const [his, hers] = [accept("elliot's accept"), accept("jenny's accept")];
      const rows = new Map([
        [his, card(fnv1a("elliot fu accept"), 0)],
        [hers, card(fnv1a("jenny hess accept"), 1)],
      ]);
      const outcome = resolve(approve, cards(hers, rows, his, hers, decline));
      expect(verdict(outcome)).toBe("healed jenny's accept");
      expect(chosenBy(outcome)).toBeUndefined();
      expect(flagged(outcome)).toEqual({ selector: "css", failed: "too_weak" });
    });

    it("still says too weak first, when what is left carries too little evidence", () => {
      // Both Approves are gone. Decline matches three classes of four.
      const uncluttered: Fingerprint = { signals: approve.signals, twins: 1 };
      expect(verdict(resolve(uncluttered, cards(undefined, new Map(), decline)))).toBe(
        "abstain too_weak",
      );
    });
  });
});

describe("follow and flag", () => {
  // Wherever the best candidate fails a check, the engine follows the CSS
  // selector recorded at capture, as a selector-based DAP would, and flags
  // the step for its author. Each page below is one of the
  // benchmark's fixtures, cut down to the candidates that decide it, with
  // the selector its capture recorded.

  /** What a resolved outcome says it followed, or undefined when it resolved on its score. */
  const followed = (outcome: ResolveOutcome<string>) =>
    outcome.status === "resolved" ? outcome.followed : undefined;

  /** The relabel case page: Cancel and Save in the Profile form, with no stable ids. */
  const profileButton = (handle: string, name: string, classTokens: string[]) =>
    candidate(handle, {
      role: "button",
      accessibleName: name,
      containerChain: [{ role: "form", name: "Profile" }, { role: "main" }],
      textNormalized: name.toLowerCase(),
      classTokens,
      routePattern: "/settings/profile",
    });
  const cancel = profileButton("cancel", "Cancel", ["btn", "btn-secondary"]);
  const profileSave: Fingerprint = {
    signals: {
      ...profileButton("save", "Save", ["btn", "btn-primary"]).signals,
      recordedSelectors: { css: "button.btn.btn-primary" },
    },
    lookalikes: [signature(cancel.signals)],
  };

  it("shows Save renamed Save changes, flagged, where Cancel keeps it from leading", () => {
    // Without its old name, Save changes no longer leads Cancel by the
    // margin. Cancel was remembered, but a healed winner must still lead it.
    // Competitors' selectors find the button, so ours follows the CSS
    // selector to it. Its name changed, so it's healed as well as flagged.
    const renamed = profileButton("save", "Save changes", ["btn", "btn-primary"]);
    expect(verdict(resolve(profileSave, page(cancel, renamed)))).toBe("abstain ambiguous");
    const outcome = resolve(
      profileSave,
      pageWithSelectors({ "button.btn.btn-primary": renamed }, cancel, renamed),
    );
    expect(verdict(outcome)).toBe("healed save");
    expect(followed(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
    expect(drifted(outcome)).toEqual(["accessibleName", "textNormalized"]);
  });

  it("shows Django admin's History renamed View history, flagged, when the name check fails", () => {
    // The link leads the change form's Save button by far, but its name is
    // a third alike, under the 0.5 the name check asks without a stable id.
    const djangoLink = (name: string, classTokens: string[]): Signals => ({
      role: "link",
      accessibleName: name,
      containerChain: [{ role: "main" }],
      textNormalized: name.toLowerCase(),
      classTokens,
      routePattern: "/admin/billing/invoice/251/change/",
    });
    const history: Fingerprint = {
      signals: {
        ...djangoLink("History", ["historylink"]),
        routePattern: "/admin/billing/invoice/:id/change/",
        recordedSelectors: { css: "a.historylink" },
      },
    };
    const viewHistory = candidate("history", djangoLink("View history", ["historylink"]));
    const saveButton = candidate("save", {
      role: "button",
      accessibleName: "Save",
      containerChain: [{ role: "form" }, { role: "main" }],
      textNormalized: "save",
      classTokens: ["default"],
      routePattern: "/admin/billing/invoice/251/change/",
    });
    expect(verdict(resolve(history, page(viewHistory, saveButton)))).toBe("low name_mismatch");
    const outcome = resolve(
      history,
      pageWithSelectors({ "a.historylink": viewHistory }, viewHistory, saveButton),
    );
    expect(verdict(outcome)).toBe("healed history");
    expect(followed(outcome)).toEqual({ selector: "css", failed: "name_mismatch" });
  });

  it("shows shadcn's View renamed Columns, flagged, though it's under the evidence floor", () => {
    // With no landmark around it, the button's name and text were most of
    // what it had. Renamed, its role and classes make 5 of the 6 needed. The
    // recorder saved Radix's generated id, which the score never counts but
    // which still finds the button on this build.
    const shadcnButton = (handle: string, name: string, classTokens: string[]) =>
      candidate(handle, {
        role: "button",
        accessibleName: name,
        textNormalized: name.toLowerCase(),
        classTokens,
        routePattern: "/tasks",
      });
    const view: Fingerprint = {
      signals: {
        ...shadcnButton("view", "View", ["inline-flex", "h-8", "ml-auto"]).signals,
        recordedSelectors: { css: "#radix-_r_4_" },
      },
    };
    const columns = shadcnButton("view", "Columns", ["inline-flex", "h-8", "ml-auto"]);
    const statusFilter = shadcnButton("status", "Status", ["inline-flex", "h-8", "border-dashed"]);
    expect(verdict(resolve(view, page(statusFilter, columns)))).toBe("abstain too_weak");
    const outcome = resolve(
      view,
      pageWithSelectors({ "#radix-_r_4_": columns }, statusFilter, columns),
    );
    expect(verdict(outcome)).toBe("healed view");
    expect(followed(outcome)).toEqual({ selector: "css", failed: "too_weak" });
  });

  it("won't follow the selector onto Import invoices, remembered as removed Export's neighbour", () => {
    // Export is deleted, and Import slides into its slot, where the recorded
    // selector finds it. Every competitor's selector points at Import. It
    // looks exactly as it did beside Export at capture, so it isn't Export,
    // and the step shows nothing, which is right.
    const dashboard = candidate("dashboard", {
      role: "link",
      accessibleName: "Dashboard",
      containerChain: [{ role: "navigation" }],
      textNormalized: "dashboard",
      routePattern: "/invoices",
    });
    const exportWithNeighbours: Fingerprint = {
      signals: { ...exportButton.signals, recordedSelectors: { css: "button.btn:nth-child(1)" } },
      lookalikes: [signature(importButton.signals)],
    };
    const outcome = resolve(
      exportWithNeighbours,
      pageWithSelectors({ "button.btn:nth-child(1)": importButton }, importButton, dashboard),
    );
    expect(verdict(outcome)).toBe("abstain too_weak");
    expect(outcome.status === "abstained" && outcome.closest[0]?.candidate.handle).toBe(
      "dashboard",
    );
  });

  it("abstains when a redesign's classes broke the only selector the step has", () => {
    // Save renamed Save changes and restyled: the CSS selector, recorded by
    // class, finds nothing. This step has no path that still finds the
    // button (by position, below), so nothing says which element it is.
    const restyled = profileButton("save", "Save changes", ["button", "button--primary"]);
    const outcome = resolve(profileSave, pageWithSelectors({}, cancel, restyled));
    expect(verdict(outcome)).toBe("abstain ambiguous");
  });

  it("won't follow the selector off the step's route, onto another project's settings", () => {
    // The step was captured on one project's settings, and its route pattern
    // kept the slug. On another project's page, the selector finds that
    // page's Save, but nothing on it is on the step's route.
    const settingsSave = (route: string) =>
      candidate("save", { ...save.signals, routePattern: route });
    const acmeSave: Fingerprint = {
      ...save,
      signals: {
        ...save.signals,
        routePattern: "/projects/acme-website/settings",
        recordedSelectors: { css: "button.btn.btn-primary" },
      },
    };
    const betaSave = settingsSave("/projects/beta-app/settings");
    const outcome = resolve(
      acmeSave,
      pageWithSelectors({ "button.btn.btn-primary": betaSave }, betaSave),
    );
    expect(verdict(outcome)).toBe("abstain no_candidates");
  });

  it("won't follow a selector that finds an element on another route, such as an embedded help page", () => {
    // The step's own page has no clear winner, and the selector finds a
    // button inside an iframe of another route. Followed, the step would
    // point into a page it was never captured on.
    const helpSave = candidate("help", { ...save.signals, routePattern: "/help/billing" });
    const onPage = saveLabelled("Save changes");
    const billingSave: Fingerprint = {
      ...save,
      signals: {
        ...save.signals,
        routePattern: "/billing",
        recordedSelectors: { css: "button.btn.btn-primary" },
      },
    };
    const outcome = resolve(
      billingSave,
      pageWithSelectors(
        { "button.btn.btn-primary": helpSave },
        { ...onPage, signals: { ...onPage.signals, routePattern: "/billing" } },
        helpSave,
      ),
    );
    expect(verdict(outcome)).toBe("low name_mismatch");
  });

  it("asks for no selector when the engine resolves on its score", () => {
    // Follow is the fallback, never a second opinion: a selector that finds
    // another element can't unseat a winner the checks trust.
    let asked = 0;
    const provider: CandidateProvider<string> = {
      candidates: () => [candidate("draft", saveAsDraft), candidate("save", save.signals)],
      follow: () => {
        asked++;
        return candidate("draft", saveAsDraft);
      },
    };
    const withSelector = { ...save, signals: { ...save.signals, recordedSelectors: { css: "b" } } };
    expect(verdict(resolve(withSelector, provider))).toBe("exact save");
    expect(asked).toBe(0);
  });
});

describe("follow and flag, by position", () => {
  // Recorders differ in what they save. Beside the CSS selector, capture
  // records the two that go by position: a path that counts every child at
  // each level, and an XPath that counts the children with the same tag.
  // Neither reads a class, so both outlive a redesign, and a DAP that
  // records one still shows its guide where the CSS selector finds nothing.
  // Each page below is one of the benchmark's fixtures, cut down to the
  // candidates that decide it.

  /**
   * A page on which each of the step's recorded selectors finds the
   * candidate given for it, or nothing, the CSS selector read through a
   * wrapper finds the one given as `cssThroughWrapper`, and read from the
   * row with the step's key, the one given as `cssInKeyedRow`. `asked` lists
   * the lookups the engine made, in order.
   */
  const pageFinding = (
    step: Fingerprint,
    found: Partial<
      Record<
        RecordedSelectorName | "cssThroughWrapper" | "cssInKeyedRow",
        Candidate<string> | undefined
      >
    >,
    ...candidates: Candidate<string>[]
  ): CandidateProvider<string> & { readonly asked: string[] } => {
    const asked: string[] = [];
    return {
      asked,
      candidates: () => candidates,
      follow: (name, selector, _frames, throughWrapper, inRow) => {
        asked.push(
          inRow
            ? `${name} from the row keyed ${inRow.key.value}, ${String(inRow.depth)} up`
            : throughWrapper
              ? `${name} through a wrapper`
              : name,
        );
        if (selector !== step.signals.recordedSelectors?.[name]) return undefined;
        if (inRow) return name === "css" ? found.cssInKeyedRow : undefined;
        if (!throughWrapper) return found[name];
        return name === "css" ? found.cssThroughWrapper : undefined;
      },
    };
  };

  /** What a resolved outcome says it followed, or undefined when it resolved on its score. */
  const followed = (outcome: ResolveOutcome<string>) =>
    outcome.status === "resolved" ? outcome.followed : undefined;

  /** Bootstrap's dashboard: the Share dialog's ×, and Close and Send message in its footer. */
  const dialogButton = (handle: string, name: string, classTokens: string[]) =>
    candidate(handle, {
      role: "button",
      accessibleName: name,
      containerChain: [{ role: "dialog", name: "Share this dashboard" }],
      textNormalized: name.toLowerCase(),
      classTokens,
      routePattern: "/bootstrap-dashboard/",
    });
  const closeX = candidate("x", {
    role: "button",
    accessibleName: "Close",
    containerChain: [{ role: "dialog", name: "Share this dashboard" }],
    classTokens: ["btn-close"],
    routePattern: "/bootstrap-dashboard/",
  });
  const close = dialogButton("close", "Close", ["btn", "btn-secondary"]);
  const sendMessage = dialogButton("send", "Send message", ["btn", "btn-primary"]);
  const footer = "div:nth-child(6) > div:nth-child(1) > div:nth-child(1) > div:nth-child(3)";
  const send: Fingerprint = {
    signals: {
      ...sendMessage.signals,
      recordedSelectors: {
        css: "button.btn.btn-primary",
        positionalPath: `body > ${footer} > button:nth-child(2)`,
        xpath: "/html/body/div[3]/div/div/div[3]/button[2]",
      },
    },
    lookalikes: [signature(closeX.signals), signature(close.signals)],
  };

  it("shows Bootstrap's Send message reworded Send email and restyled, flagged, by its place", () => {
    // A redesign rewords the button and swaps btn-primary for btn-success.
    // Renamed, it no longer leads Close by the margin, and the selector
    // recorded by its classes finds nothing. It is still the second button
    // of the dialog's footer, where both paths find it.
    const sendEmail = dialogButton("send", "Send email", ["btn", "btn-success"]);
    const dialog = [closeX, close, sendEmail];
    expect(verdict(resolve(send, pageFinding(send, {}, ...dialog)))).toBe("abstain ambiguous");
    const page = pageFinding(send, { positionalPath: sendEmail, xpath: sendEmail }, ...dialog);
    const outcome = resolve(send, page);
    expect(verdict(outcome)).toBe("healed send");
    // The first of the selectors that finds it is the one named.
    expect(followed(outcome)).toEqual({ selector: "positionalPath", failed: "ambiguous" });
    expect(drifted(outcome)).toEqual(["accessibleName", "textNormalized", "classTokens"]);
    // The CSS selector finds nothing, so it is read through a wrapper too
    // (ODUX-165), which finds nothing either.
    expect(page.asked).toEqual(["css", "css through a wrapper", "positionalPath", "xpath"]);
  });

  /**
   * shadcn/ui's Tasks toolbar: the Filter tasks input, then the Status and
   * Priority filters and View, all buttons. Each filter shares its name
   * with the column header that sorts the table. Classes are cut short.
   */
  const shadcnButton = (handle: string, name: string, classTokens: string[]) =>
    candidate(handle, {
      role: "button",
      accessibleName: name,
      textNormalized: name.toLowerCase(),
      classTokens,
      routePattern: "/shadcn-tasks/",
    });
  const filterClasses = ["inline-flex", "h-8", "border-dashed", "px-3"];
  const headerClasses = ["inline-flex", "h-8", "-ml-3"];
  const statusHeader = shadcnButton("status header", "Status", headerClasses);
  const priorityHeader = shadcnButton("priority header", "Priority", headerClasses);
  const view = shadcnButton("view", "View", ["inline-flex", "h-8", "ml-auto"]);
  const toolbar = "body > div:nth-child(1) > div:nth-child(2) > div:nth-child(1)";
  /** A filter's step, captured as the toolbar's child `nth` and its button `button`. */
  const filterStep = (name: string, nth: number, button: number): Fingerprint => ({
    signals: {
      ...shadcnButton(name, name, filterClasses).signals,
      recordedSelectors: {
        css: `button.inline-flex.h-8.border-dashed.px-3:nth-child(${nth})`,
        positionalPath: `${toolbar} > button:nth-child(${nth})`,
        xpath: `/html/body/div/div[2]/div[1]/button[${button}]`,
      },
    },
    lookalikes: [
      shadcnButton("status", "Status", filterClasses),
      shadcnButton("priority", "Priority", filterClasses),
      statusHeader,
      priorityHeader,
      view,
    ].map(({ signals }) => signature(signals)),
  });

  it("finds shadcn's Status and Priority filters by their XPaths once the Filter tasks input is removed", () => {
    // The release that drops the input also makes the filters a size
    // taller, h-9 for h-8. Each filter is healed, so it must lead the
    // column header of its name, and doesn't. Its CSS selector, recorded by
    // class, finds nothing. Its positional path counted the input, so it
    // now finds the button after it: Priority for Status, View for
    // Priority. Its XPath counted only the buttons, and still finds it.
    // (With the input removed and nothing restyled, each resolves on its
    // score, since an exact match has no remembered rival.)
    const taller = ["inline-flex", "h-9", "border-dashed", "px-3"];
    const status = shadcnButton("status", "Status", taller);
    const priority = shadcnButton("priority", "Priority", taller);
    const tasks = [status, priority, view, statusHeader, priorityHeader];

    const statusStep = filterStep("Status", 2, 1);
    expect(verdict(resolve(statusStep, pageFinding(statusStep, {}, ...tasks)))).toBe(
      "abstain ambiguous",
    );
    // The restyled Priority is no longer the lookalike capture remembered,
    // so it could be followed. Status scores higher against Status.
    const forStatus = resolve(
      statusStep,
      pageFinding(statusStep, { positionalPath: priority, xpath: status }, ...tasks),
    );
    expect(verdict(forStatus)).toBe("healed status");
    expect(followed(forStatus)).toEqual({ selector: "xpath", failed: "ambiguous" });

    // View still looks as it did beside Priority, so it is never followed.
    const priorityStep = filterStep("Priority", 3, 2);
    const forPriority = resolve(
      priorityStep,
      pageFinding(priorityStep, { positionalPath: view, xpath: priority }, ...tasks),
    );
    expect(verdict(forPriority)).toBe("healed priority");
    expect(followed(forPriority)).toEqual({ selector: "xpath", failed: "ambiguous" });
  });

  /** The dashboard's Export, in the page's own toolbar, outside the dialog. */
  const toolbarButton = (name: string, classTokens: string[]) =>
    candidate("export", {
      role: "button",
      accessibleName: name,
      containerChain: [{ role: "main" }],
      textNormalized: name.toLowerCase(),
      classTokens,
      routePattern: "/bootstrap-dashboard/",
    });
  const exportCsv = toolbarButton("Export CSV", ["btn", "btn-sm", "btn-secondary"]);
  const closeSelectors = {
    css: "button.btn.btn-secondary",
    positionalPath: `body > ${footer} > button:nth-child(1)`,
    xpath: "/html/body/div[3]/div/div/div[3]/button[1]",
  };

  it("takes Bootstrap's Close, which its paths find, over Export, which its CSS selector now finds", () => {
    // Export is reworded Export CSV and restyled from btn-outline-secondary
    // to btn-secondary. It comes before the dialog, so Close's recorded
    // selector, button.btn.btn-secondary, now finds it first. The step was
    // captured before lookalikes were remembered, so Close still ties with
    // the ×, and a selector is followed. Following the CSS selector alone
    // showed Close's step on Export CSV, flagged. Close's place hasn't
    // changed, and Close matches Close's fingerprint exactly.
    const closeStep: Fingerprint = {
      signals: { ...close.signals, recordedSelectors: closeSelectors },
    };
    const page = [exportCsv, closeX, close, sendMessage];
    const byCssAlone = resolve(closeStep, pageFinding(closeStep, { css: exportCsv }, ...page));
    expect(verdict(byCssAlone)).toBe("healed export");
    const outcome = resolve(
      closeStep,
      pageFinding(closeStep, { css: exportCsv, positionalPath: close, xpath: close }, ...page),
    );
    expect(verdict(outcome)).toBe("exact close");
    expect(followed(outcome)).toEqual({ selector: "positionalPath", failed: "ambiguous" });
  });

  it("takes the higher-scored of the two when Close is reworded Dismiss in the same release", () => {
    // Nothing matches exactly now. Dismiss keeps Close's dialog and its
    // classes, 0.54 of the score, where Export CSV has its role and one
    // class of two, 0.37.
    const closeStep: Fingerprint = {
      signals: { ...close.signals, recordedSelectors: closeSelectors },
      lookalikes: [signature(closeX.signals), signature(sendMessage.signals)],
    };
    const dismiss = dialogButton("close", "Dismiss", ["btn", "btn-secondary"]);
    const outcome = resolve(
      closeStep,
      pageFinding(
        closeStep,
        { css: exportCsv, positionalPath: dismiss, xpath: dismiss },
        ...[exportCsv, closeX, dismiss, sendMessage],
      ),
    );
    expect(verdict(outcome)).toBe("healed close");
    expect(followed(outcome)).toEqual({ selector: "positionalPath", failed: "ambiguous" });
  });

  it("keeps to the CSS selector's element where a path finds another that scores the same", () => {
    // Two buttons a release left with nothing to tell them apart, neither
    // of them the step's as it was. The CSS selector's is what the engine
    // followed before it read the paths, so a tie changes nothing.
    const one = dialogButton("one", "Continue", ["btn", "btn-success"]);
    const other = dialogButton("other", "Continue", ["btn", "btn-success"]);
    const outcome = resolve(
      send,
      pageFinding(
        send,
        { css: one, positionalPath: other, xpath: other },
        closeX,
        close,
        one,
        other,
      ),
    );
    expect(verdict(outcome)).toBe("healed one");
    expect(followed(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
  });

  it("won't follow a path onto Import invoices, remembered as removed Export's neighbour", () => {
    // Export is deleted and Import slides into its slot, where all three
    // selectors find it, and where every selector-based DAP shows Export's
    // guide. It still looks as it did beside Export, so it isn't Export.
    const dashboard = candidate("dashboard", {
      role: "link",
      accessibleName: "Dashboard",
      containerChain: [{ role: "navigation" }],
      textNormalized: "dashboard",
      routePattern: "/invoices",
    });
    const exportStep: Fingerprint = {
      signals: {
        ...exportButton.signals,
        recordedSelectors: {
          css: "button.btn:nth-child(1)",
          positionalPath: "body > main:nth-child(2) > div:nth-child(1) > button:nth-child(1)",
          xpath: "/html/body/main/div/button[1]",
        },
      },
      lookalikes: [signature(importButton.signals)],
    };
    const page = pageFinding(
      exportStep,
      { css: importButton, positionalPath: importButton, xpath: importButton },
      importButton,
      dashboard,
    );
    expect(verdict(resolve(exportStep, page))).toBe("abstain too_weak");
    expect(page.asked).toEqual(["css", "css through a wrapper", "positionalPath", "xpath"]);
  });

  it("won't follow a path into a slot that holds another email, on a virtualized inbox", () => {
    // Email 3's link was the third row, which the list numbers 2. Scrolled
    // down to email 60, the third slot holds email 54, numbered 53, and a
    // rebuild has rehashed the classes, so only the paths find anything.
    // They find the slot, not the email (row.ts).
    const email = (n: number) =>
      candidate(`email ${n}`, {
        role: "link",
        accessibleName: `Invoice ${n} is ready`,
        textNormalized: `invoice ${n} is ready`,
        classTokens: ["flex", "flex-col", "rounded-lg"],
        routePattern: "/shadcn-inbox/",
      });
    const third: Fingerprint = {
      signals: {
        ...email(3).signals,
        row: { depth: 0, place: 2, index: { kind: "list_index", value: 2 } },
        recordedSelectors: {
          css: "a.flex.flex-col.rounded-lg.css-9x1k2:nth-child(3)",
          positionalPath: "body > div:nth-child(1) > div:nth-child(2) > a:nth-child(3)",
          xpath: "/html/body/div/div[2]/a[3]",
        },
      },
    };
    const scrolled = [52, 53, 54, 55].map(email);
    const inSlot = scrolled[2];
    const page: CandidateProvider<string> = {
      ...pageFinding(third, { positionalPath: inSlot, xpath: inSlot }, ...scrolled),
      row: (of) =>
        of === inSlot
          ? { depth: 0, place: 2, index: { kind: "list_index", value: 53 } }
          : undefined,
    };
    expect(resolve(third, page).status).toBe("abstained");
    // A list that says nothing of its rows leaves it to the selector.
    const silent = pageFinding(third, { positionalPath: inSlot, xpath: inSlot }, ...scrolled);
    expect(followed(resolve(third, silent))?.selector).toBe("positionalPath");
  });

  describe("into a keyed row nobody saw, for a step with no twins", () => {
    // A grid of invoices keys each row with its record's id and names each
    // row's menu after its invoice, so INV-252's menu, on the third row, has
    // no twin. Capture remembers the keys of the grid's other rows. Wherever
    // no menu has the step's name, the score can't settle it, and the CSS
    // selector finds the menu on the third row (ODUX-132).
    const menu = (n: number) =>
      candidate(`INV-${String(n)}`, {
        role: "button",
        accessibleName: `More actions for INV-${String(n)}`,
        containerChain: [{ role: "grid" }],
        classTokens: ["menu"],
      });
    const rowOf = (n: number): Row => ({
      depth: 2,
      place: 3,
      index: { kind: "aria_rowindex", value: 4 },
      key: { attribute: "data-id", value: String(n) },
    });
    const step: Fingerprint = {
      signals: {
        ...menu(252).signals,
        row: rowOf(252),
        recordedSelectors: { css: "div.row:nth-child(4) > span:nth-child(2) > button.menu" },
      },
      lookalikes: [250, 251, 253].map((n) => signature(menu(n).signals)),
      listRows: ["253", "251", "250"].map(fnv1a),
    };
    /** The grid with these invoices, INV-`third`'s row third, and a provider that reads each list's keys or not. */
    const grid = (
      ids: readonly number[],
      third: number,
      keys = true,
    ): CandidateProvider<string> => {
      const menus = ids.map(menu);
      return {
        ...pageFinding(step, { css: menus[ids.indexOf(third)] }, ...menus),
        row: (of) => (of.handle === `INV-${String(third)}` ? rowOf(third) : undefined),
        ...(keys && { rowKeys: () => ids.map(String) }),
      };
    };

    it("follows it on another customer's invoices, where no row has a key capture saw, flagged", () => {
      const outcome = resolve(step, grid([900, 901, 902, 903], 902));
      expect(outcome.status === "resolved" && outcome.match.candidate.handle).toBe("INV-902");
      expect(followed(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
    });

    it("never follows it into a row whose key capture saw", () => {
      // INV-252 deleted, and INV-253 in its row.
      expect(resolve(step, grid([250, 251, 253], 253)).status).toBe("abstained");
    });

    it("never takes a new invoice in the step's row while the grid still holds rows capture saw", () => {
      // INV-252 deleted, and the new INV-260 in its row: the grid is the
      // author's own, where every selector shows the guide on INV-260's menu
      // with no flag (decided 23 Nov 2026).
      expect(resolve(step, grid([250, 251, 260, 253], 260)).status).toBe("abstained");
      // A platform that reads no list's keys can't tell the author's grid
      // from another customer's, and takes the row for one nobody saw.
      const blind = resolve(step, grid([250, 251, 260, 253], 260, false));
      expect(followed(blind)).toEqual({ selector: "css", failed: "ambiguous" });
    });

    it("takes any other key for another record's in a step that remembered no rows", () => {
      const { listRows, ...older } = step;
      expect(listRows).toBeDefined();
      expect(resolve(older, grid([900, 901, 902, 903], 902)).status).toBe("abstained");
    });
  });

  it("asks no path once the CSS selector finds an element that matches exactly", () => {
    // On a page nobody changed, a step the score can't settle is followed
    // to the element its CSS selector finds, which nothing can outscore.
    // So following costs one lookup there, as it did before the paths.
    const untold: Fingerprint = { signals: send.signals };
    const twin = dialogButton("another send", "Send message", ["btn", "btn-primary"]);
    const page = pageFinding(
      untold,
      { css: sendMessage, positionalPath: sendMessage, xpath: sendMessage },
      sendMessage,
      twin,
    );
    const outcome = resolve(untold, page);
    expect(verdict(outcome)).toBe("exact send");
    expect(followed(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
    expect(page.asked).toEqual(["css"]);
  });

  describe("the CSS selector, read through a wrapper", () => {
    // A redesign that rewords a step's label and wraps it in a new element,
    // a tooltip trigger, leaves the engine only the recorded selectors, and
    // the wrapper breaks all three as recorded. The CSS selector is then
    // read through it (ODUX-165): Selenium IDE's locator skips levels, and
    // Playwright's reads none, so neither breaks.

    /** Bootstrap's dashboard sidebar: the main links, then the saved reports. */
    const sidebarLink = (handle: string, name: string) =>
      candidate(handle, {
        role: "link",
        accessibleName: name,
        containerChain: [{ role: "navigation" }],
        textNormalized: name.toLowerCase(),
        classTokens: ["nav-link", "d-flex", "align-items-center", "gap-2"],
        routePattern: "/bootstrap-dashboard/",
      });
    const dashboard = sidebarLink("dashboard", "Dashboard");
    const products = sidebarLink("products", "Products");
    const customers = sidebarLink("customers", "Customers");
    const lastQuarter = sidebarLink("last quarter", "Last quarter");
    const orders: Fingerprint = {
      signals: {
        ...sidebarLink("orders", "Orders").signals,
        recordedSelectors: {
          css: "li.nav-item:nth-child(2) > a.nav-link.d-flex.align-items-center.gap-2",
          positionalPath:
            "body > nav:nth-child(1) > ul:nth-child(1) > li:nth-child(2) > a:nth-child(1)",
          xpath: "/html/body/nav/ul[1]/li[2]/a",
        },
      },
      lookalikes: [dashboard, products, customers, lastQuarter].map((c) => signature(c.signals)),
    };

    it("shows Bootstrap's Orders, reworded Order history and wrapped, by its CSS selector read through the wrapper, flagged", () => {
      // As recorded, the CSS selector now finds Last quarter, the second
      // item of the saved reports, which capture remembered. Both paths
      // count the levels the wrapper added, and find nothing. Read with each
      // `>` as any number of levels, the selector finds the renamed link.
      const orderHistory = sidebarLink("orders", "Order history");
      const sidebar = [dashboard, orderHistory, products, customers, lastQuarter];
      const wrapped = pageFinding(orders, { css: lastQuarter }, ...sidebar);
      expect(verdict(resolve(orders, wrapped))).toBe("abstain ambiguous");
      const page = pageFinding(
        orders,
        { css: lastQuarter, cssThroughWrapper: orderHistory },
        ...sidebar,
      );
      const outcome = resolve(orders, page);
      expect(verdict(outcome)).toBe("healed orders");
      // Named `css`, the selector it was read from.
      expect(followed(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
      expect(page.asked).toEqual(["css", "css through a wrapper", "positionalPath", "xpath"]);
    });

    /**
     * Django's changelist: Add invoice, the search box, named Search by the
     * image in its label, its Search button, and a filter form below whose
     * fields each sit in a div of their own, the third a Paid only checkbox.
     */
    const djangoControl = (handle: string, role: string, name: string) =>
      candidate(handle, {
        role,
        accessibleName: name,
        containerChain: [{ role: "main" }],
        routePattern: "/admin/billing/invoice/",
      });
    const addInvoice = djangoControl("add", "link", "Add invoice");
    const searchBox = djangoControl("search box", "textbox", "Search");
    const applyFilters = djangoControl("apply", "button", "Apply filters");
    const paidOnly = djangoControl("paid only", "checkbox", "Paid only");
    const searchButton = djangoControl("search", "button", "Search");
    const search: Fingerprint = {
      signals: {
        ...searchButton.signals,
        textNormalized: "search",
        recordedSelectors: {
          css: "input:nth-child(3)",
          positionalPath: "body > main:nth-child(1) > form:nth-child(1) > input:nth-child(3)",
          xpath: "/html/body/main/form[1]/input[2]",
        },
      },
      // Capture remembers what the selector read through a wrapper finds
      // once the step is gone: `:nth-child(3) > input:only-child` matches
      // the checkbox, alone in the third field's div.
      lookalikes: [searchBox, applyFilters, paidOnly].map((c) => signature(c.signals)),
    };

    it("won't follow it onto what capture saw it would find once the step is gone", () => {
      // The Search button is removed. Read through a wrapper, its selector
      // finds Paid only, which capture remembered, so nothing is shown.
      const changelist = [addInvoice, searchBox, applyFilters, paidOnly];
      const page = pageFinding(search, { cssThroughWrapper: paidOnly }, ...changelist);
      expect(verdict(resolve(search, page))).toBe("abstain too_weak");
      expect(page.asked).toEqual(["css", "css through a wrapper", "positionalPath", "xpath"]);
      // Captured before capture remembered it, the step would show there,
      // flagged: the cost the remembering designs out.
      const older = { ...search, lookalikes: [signature(searchBox.signals)] };
      const outcome = resolve(
        older,
        pageFinding(older, { cssThroughWrapper: paidOnly }, ...changelist),
      );
      expect(verdict(outcome)).toBe("healed paid only");
      expect(followed(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
    });
  });

  describe("the CSS selector, read from the row with the step's key", () => {
    // Ant Design's member list keys each row with its member's id,
    // data-row-key. A member's name is a link with no href, so it has no
    // role and no name, and is told by its text alone. Edit Priya Natarajan,
    // and her link and the cell around it read Priya Natarajan (edited),
    // too far from the captured name to settle it. The list then sorts her
    // row to the end, and each selector, recorded on the third row, finds
    // Hannah Price's name there, in a row whose key capture saw. Cypress's
    // selector starts from her row's key and still finds her link, which
    // the engine missed on a fixture it had never been tuned on (ODUX-173).
    const name = (handle: string, text: string) =>
      candidate(handle, { textNormalized: text.toLowerCase(), containerChain: [{ role: "main" }] });
    const keyed = (id: string): Row => ({
      depth: 2,
      place: 2,
      key: { attribute: "data-row-key", value: id },
    });
    const recordedSelectors = {
      css: "tr.ant-table-row:nth-child(3) > td.ant-table-cell:nth-child(2) > a",
      positionalPath:
        "body > div:nth-child(1) > table:nth-child(1) > tbody:nth-child(2) > tr:nth-child(3) > td:nth-child(2) > a:nth-child(1)",
      xpath: "/html/body/div/table/tbody/tr[3]/td[2]/a",
    };
    const step: Fingerprint = {
      signals: {
        ...name("priya", "Priya Natarajan").signals,
        row: keyed("1179"),
        recordedSelectors,
      },
      listRows: ["1187", "1183", "1175"].map(fnv1a),
    };
    const edited = name("priya", "Priya Natarajan (edited)");
    const editedCell = name("priya's cell", "Priya Natarajan (edited)");
    const hannah = name("hannah", "Hannah Price");
    /**
     * The list with Priya edited, and the row each selector finds: hers
     * where she stayed third, Hannah's where she was sorted to the end. Her
     * link is found from her key where `fromKey` says so.
     */
    const list = (
      fingerprint: Fingerprint,
      sortedToEnd: boolean,
      fromKey: boolean,
    ): CandidateProvider<string> & { readonly asked: string[] } => {
      const third = sortedToEnd ? hannah : edited;
      return {
        ...pageFinding(
          fingerprint,
          {
            css: third,
            positionalPath: third,
            xpath: third,
            ...(fromKey && { cssInKeyedRow: edited }),
          },
          hannah,
          edited,
          editedCell,
        ),
        row: (of) => keyed(of.handle === "hannah" ? "1183" : "1179"),
      };
    };

    it("shows her link from the row with her key, flagged, where every selector finds another member's", () => {
      const page = list(step, true, true);
      const outcome = resolve(step, page);
      expect(verdict(outcome)).toBe("healed priya");
      expect(followed(outcome)).toEqual({ selector: "css", failed: "too_weak" });
      expect(page.asked).toEqual([
        "css",
        "css through a wrapper",
        "positionalPath",
        "xpath",
        "css from the row keyed 1179, 2 up",
      ]);
      // Where the row with her key holds nothing the selector names, as
      // before this was read, nothing shows.
      expect(verdict(resolve(step, list(step, true, false)))).toBe("abstain too_weak");
    });

    it("is never asked where a selector finds her link as recorded", () => {
      // Edited, and still third.
      const page = list(step, false, true);
      expect(followed(resolve(step, page))).toEqual({ selector: "css", failed: "too_weak" });
      expect(page.asked).toEqual(["css", "positionalPath", "xpath"]);
    });

    it("is never asked for a step whose row had no key", () => {
      const unkeyed: Fingerprint = {
        ...step,
        signals: { ...step.signals, row: { depth: 2, place: 2 } },
      };
      // No selector finds anything, so the key is all that could be asked.
      const page = pageFinding(unkeyed, {}, hannah, edited, editedCell);
      expect(verdict(resolve(unkeyed, page))).toBe("abstain too_weak");
      expect(page.asked).toEqual(["css", "css through a wrapper", "positionalPath", "xpath"]);
    });
  });

  it("follows no path on a platform that looks none up", () => {
    const sendEmail = dialogButton("send", "Send email", ["btn", "btn-success"]);
    expect(verdict(resolve(send, page(closeX, close, sendEmail)))).toBe("abstain ambiguous");
  });
});

describe("follow and flag, inside a frame", () => {
  // A help desk shows a support widget in an iframe. The widget's Send and
  // the page's Save are both Bootstrap's primary button, so the selector a
  // recorder saves for either is button.btn.btn-primary. Capture records how
  // to find the widget's frame beside Send's selectors (`frames`), and the
  // platform looks each selector up inside it. Looked up in the page, as it
  // was until ODUX-110, Send's selector found Save.
  const button = (handle: string, name: string, form: string) =>
    candidate(handle, {
      role: "button",
      accessibleName: name,
      containerChain: [{ role: "form", name: form }, { role: "main" }],
      textNormalized: name.toLowerCase(),
      classTokens: ["btn", "btn-primary"],
      routePattern: "/tickets/:id",
    });
  const submit = button("send", "Submit", "Message support");
  const send: Fingerprint = {
    signals: {
      ...button("send", "Send", "Message support").signals,
      recordedSelectors: {
        css: "button.btn.btn-primary",
        positionalPath: "body > form:nth-child(1) > button:nth-child(2)",
        frames: ["iframe.support-widget"],
      },
    },
  };

  /** A page whose platform finds Send's selectors in the widget's frame, and Save in the page. */
  const helpDesk = (
    save = button("save", "Save", "Ticket"),
  ): CandidateProvider<string> & { readonly asked: string[] } => {
    const asked: string[] = [];
    return {
      asked,
      candidates: () => [save, submit],
      follow: (name, _selector, frames) => {
        asked.push(`${name} in ${frames?.join(" > ") ?? "the page"}`);
        return frames?.join() === "iframe.support-widget" ? submit : save;
      },
    };
  };

  it("hands the platform the frames recorded beside a selector, so Send reworded Submit shows on the widget's button", () => {
    const page = helpDesk();
    const outcome = resolve(send, page);
    expect(verdict(outcome)).toBe("healed send");
    // The page's Save sits in the form named Ticket, none of Send's named
    // sections, so it isn't the runner-up (section.ts), and Submit is
    // stopped by its name.
    expect(outcome.status === "resolved" && outcome.followed).toEqual({
      selector: "css",
      failed: "name_mismatch",
    });
    // Each selector it asks goes with the frames, never `frames` as a selector.
    expect(page.asked).toEqual([
      "css in iframe.support-widget",
      "positionalPath in iframe.support-widget",
    ]);
  });

  it("hands over no frames for a step captured in the page's own document", () => {
    // Save, captured in the page and reworded Update: its selector is
    // looked up where it was recorded, in the page.
    const recordedSelectors = {
      css: "button.btn.btn-primary",
      positionalPath: "body > main:nth-child(1) > form:nth-child(1) > button:nth-child(2)",
    };
    const step: Fingerprint = {
      signals: { ...button("save", "Save", "Ticket").signals, recordedSelectors },
    };
    const page = helpDesk(button("save", "Update", "Ticket"));
    expect(verdict(resolve(step, page))).toBe("healed save");
    expect(page.asked).toEqual(["css in the page", "positionalPath in the page"]);
  });
});

describe("follow and flag, to the best candidate a selector read through a wrapper matches", () => {
  // Shoelace's article editor (the benchmark's shoelace-articles), cut down
  // to the form's two buttons and the toolbar's Redo. A web component's own
  // element has no class, so Save's CSS selector is its tag and its place.
  // One release rewords it Save article and wraps it: it ties with Discard
  // changes, which capture remembered, and its selector, as recorded and
  // read through the wrapper, finds remembered lookalikes first (ODUX-228).
  const shoelaceButton = (handle: string, name: string) =>
    candidate(handle, {
      role: "button",
      accessibleName: name,
      containerChain: [{ role: "main" }],
      textNormalized: name.toLowerCase(),
      routePattern: "/articles/42",
    });
  const discard = shoelaceButton("discard", "Discard changes");
  const redo = shoelaceButton("redo", "Redo");
  const saveArticle = shoelaceButton("save", "Save article");
  const css = "sl-button:nth-child(2)";
  const save: Fingerprint = {
    signals: {
      ...shoelaceButton("save", "Save changes").signals,
      recordedSelectors: { css },
    },
    lookalikes: [signature(discard.signals), signature(redo.signals)],
  };
  /** The page after the release: each reading finds Redo first, and matches Save too. */
  const afterRelease = (
    matched: readonly string[] = ["redo", "save"],
    ...more: Candidate<string>[]
  ): CandidateProvider<string> => ({
    candidates: () => [discard, saveArticle, redo, ...more],
    follow: (name) => (name === "css" ? redo : undefined),
    matchesThroughWrapper: (selector, _frames, { handle }) =>
      selector === css && matched.includes(handle),
  });
  const followed = (outcome: ResolveOutcome<string>) =>
    outcome.status === "resolved" ? outcome.followed : undefined;

  it("shows Save, reworded and wrapped, flagged, where it is the best candidate the reading matches", () => {
    const outcome = resolve(save, afterRelease());
    expect(verdict(outcome)).toBe("healed save");
    expect(followed(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
  });

  it("shows nothing where the reading doesn't match the best candidate", () => {
    // The selector confirms the score's pick or nothing: it never picks an
    // element of its own past the remembered ones.
    expect(verdict(resolve(save, afterRelease(["redo"])))).toBe("abstain ambiguous");
  });

  it("shows nothing where another candidate the engine may take scores as high", () => {
    // A second Save article nobody saw at capture: the score has picked
    // neither, so there is no pick to confirm.
    const another = shoelaceButton("save-2", "Save article");
    expect(verdict(resolve(save, afterRelease(["redo", "save", "save-2"], another)))).toBe(
      "abstain ambiguous",
    );
  });

  it("shows nothing where the best candidate falls short of the evidence floor", () => {
    const outcome = resolve(save, afterRelease(), { thresholds: { minimumEvidence: 8 } });
    expect(outcome.status).toBe("abstained");
  });

  it("shows nothing for a step that had twins, which the score never tells apart", () => {
    expect(verdict(resolve({ ...save, twins: 1 }, afterRelease()))).toBe("abstain ambiguous");
  });

  it("shows nothing where the platform can't read a selector through a wrapper", () => {
    const provider: CandidateProvider<string> = {
      candidates: () => [discard, saveArticle, redo],
      follow: (name) => (name === "css" ? redo : undefined),
    };
    expect(verdict(resolve(save, provider))).toBe("abstain ambiguous");
  });
});

describe("thresholds", () => {
  it("lets a deployment require a wider margin", () => {
    // Save leads Save as draft by about 0.41.
    const outcome = resolve(
      save,
      page(candidate("draft", saveAsDraft), candidate("save", save.signals)),
      {
        thresholds: { margin: 0.5 },
      },
    );
    expect(verdict(outcome)).toBe("abstain ambiguous");
  });

  it("lets a deployment require more evidence, keeping the default margin", () => {
    // The translated button's 7 no longer clears it. It still leads the
    // widget, so it is low.
    const outcome = resolve(payWithoutIds, halfTranslatedCheckout, {
      locale: "de-DE",
      thresholds: { minimumEvidence: 8 },
    });
    expect(verdict(outcome)).toBe("low too_weak");
  });

  it("lets a deployment require a closer name", () => {
    // Save order's 0.5 no longer clears it.
    const outcome = resolve(save, page(saveLabelled("Save order")), {
      thresholds: { minimumNameSimilarity: 0.6 },
    });
    expect(verdict(outcome)).toBe("low name_mismatch");
  });

  it("scores with the deployment's weights", () => {
    // Weighing stable ids higher lets the test id settle the conflict above.
    const outcome = resolve(
      payNow,
      page(
        candidate("coupon", {
          ...payNowOnPage,
          accessibleName: "Apply coupon",
          textNormalized: "apply coupon",
        }),
        candidate("pay", { ...payNowOnPage, stableIds: [{ attribute: "id", value: "pay" }] }),
      ),
      { weights: { highest: 40 } },
    );
    expect(verdict(outcome)).toBe("healed coupon");
  });

  it("doesn't report drift in a signal the deployment weighs at nothing", () => {
    // A deployment whose class names churn with every release turns them off.
    const restyled = { ...payNowOnPage, classTokens: ["button", "button--primary"] };
    const outcome = resolve(payNow, page(candidate("pay", restyled)), { weights: { low: 0 } });
    expect(verdict(outcome)).toBe("exact pay");
  });
});

it("reads the page once, so every candidate describes the same moment", () => {
  let reads = 0;
  const provider: CandidateProvider<string> = {
    candidates: () => {
      reads++;
      return [candidate("pay", payNowOnPage)];
    },
  };
  resolve(payNow, provider);
  expect(reads).toBe(1);
});

describe("a labelled step's icon", () => {
  // Flowbite's header: the bell and the apps button each hold an SVG beside
  // a label only a screen reader gets, View notifications and View apps.
  // The bell is reworded View all notifications. It scores 0.82 against its
  // own fingerprint, and the apps button 0.71, within the margin of it.
  const header = {
    containerChain: [{ role: "banner" as const }],
    classTokens: ["p-2", "rounded-lg"],
  };
  const bell: Fingerprint = {
    signals: { role: "button", accessibleName: "View notifications", ...header },
    labelledIcon: "bell",
  };
  const bellButton = candidate("bell", {
    role: "button",
    accessibleName: "View all notifications",
    ...header,
  });
  const appsButton = candidate("apps", { role: "button", accessibleName: "View apps", ...header });
  const withIcons = (icons: Record<string, string | undefined>, asked: string[] = []) => ({
    ...page(bellButton, appsButton),
    icon: ({ handle }: Candidate<string>) => {
      asked.push(handle);
      return icons[handle];
    },
  });

  it("can't tell the reworded bell from the apps button by their names alone", () => {
    expect(verdict(resolve(bell, page(bellButton, appsButton)))).toBe("abstain ambiguous");
  });

  it("leaves the apps button out of the margin, since it holds another icon", () => {
    const outcome = resolve(bell, withIcons({ bell: "bell", apps: "apps-grid" }));
    expect(verdict(outcome)).toBe("healed bell");
    expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
  });

  it("takes nothing away once the step's icon changed, as a toggle's does with its state", () => {
    // The icon is never scored, so the step is where it was without one.
    const outcome = resolve(bell, withIcons({ bell: "bell-ringing", apps: "apps-grid" }));
    expect(verdict(outcome)).toBe("abstain ambiguous");
  });

  it("still counts a rival that holds no icon, or the same one", () => {
    expect(verdict(resolve(bell, withIcons({ bell: "bell" })))).toBe("abstain ambiguous");
    const same = withIcons({ bell: "bell", apps: "bell" });
    expect(verdict(resolve(bell, same))).toBe("abstain ambiguous");
  });

  it("asks only the best candidate and the rivals within the margin for their icons", () => {
    const asked: string[] = [];
    const farOff = candidate("save", { role: "button", accessibleName: "Save changes" });
    const provider = withIcons({ bell: "bell", apps: "apps-grid" }, asked);
    resolve(bell, { ...provider, candidates: () => [bellButton, appsButton, farOff] });
    expect(asked).toEqual(["bell", "apps"]);
  });

  it("reads no icon for a step captured without one", () => {
    const asked: string[] = [];
    const without: Fingerprint = { signals: bell.signals };
    resolve(without, withIcons({ bell: "bell", apps: "apps-grid" }, asked));
    expect(asked).toEqual([]);
  });
});

describe("a step's named sections", () => {
  const followed = (outcome: ResolveOutcome<string>) =>
    outcome.status === "resolved" ? outcome.followed : undefined;
  // An antd settings page shows each group of settings in a <section> named
  // by its heading, a region landmark, and each group's tabs with antd's
  // Tabs. The step is the Billing tab in the section named Account. antd
  // numbers each tab list in page order, so the id a recorder saves for it,
  // #rc-tabs-0-tab-billing, finds Workspace's Billing tab once a section
  // named Workspace is added above.
  const tab = (handle: string, name: string, section: string): Candidate<string> =>
    candidate(handle, {
      role: "tab",
      accessibleName: name,
      containerChain: [{ role: "region", name: section }, { role: "main" }],
      textNormalized: name.toLowerCase(),
      classTokens: ["ant-tabs-tab-btn"],
      routePattern: "/settings",
    });
  const accountBilling = tab("billing", "Billing", "Account");
  const accountTabs = [tab("profile", "Profile", "Account"), accountBilling];
  const workspaceBilling = tab("workspace-billing", "Billing", "Workspace");
  const workspaceTabs = [tab("general", "General", "Workspace"), workspaceBilling];
  const billing: Fingerprint = {
    signals: {
      ...accountBilling.signals,
      recordedSelectors: { css: "#rc-tabs-0-tab-billing" },
    },
    locale: "en",
  };
  /** The page, whose recorded selector finds the first tab list's Billing tab. */
  const settings = (...candidates: Candidate<string>[]): CandidateProvider<string> => ({
    candidates: () => candidates,
    follow: (name, selector) =>
      name === "css" && selector === "#rc-tabs-0-tab-billing"
        ? candidates.find(({ handle }) => handle.endsWith("billing"))
        : undefined,
  });

  it("takes Account's Billing tab with no flag once a Workspace section with its own is added above", () => {
    // The two tabs score 1.00 and 0.92, within the margin. Workspace's sits
    // in none of the step's named sections, while Account's still sits in
    // them, so it isn't the runner-up.
    const outcome = resolve(billing, settings(...workspaceTabs, ...accountTabs));
    expect(verdict(outcome)).toBe("exact billing");
    expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
  });

  it("tells them apart only by the section's name, so unnamed sections still tie", () => {
    // Without the names, the margin can't settle it, and the id finds
    // Workspace's tab, flagged, as before this rule.
    const unnamed = (found: Candidate<string>) =>
      candidate(found.handle, { ...found.signals, containerChain: [{ role: "main" }] });
    const step: Fingerprint = {
      ...billing,
      signals: { ...billing.signals, containerChain: [{ role: "main" }] },
    };
    const outcome = resolve(step, settings(...[...workspaceTabs, ...accountTabs].map(unnamed)));
    expect(verdict(outcome)).toBe("exact workspace-billing");
    expect(followed(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
  });

  it("still counts a rival in the step's own section", () => {
    // A second Billing tab in the Account section: the section says nothing
    // about which is the step's.
    const twin = tab("billing-again", "Billing", "Account");
    expect(verdict(resolve(billing, page(...accountTabs, twin)))).toBe("abstain ambiguous");
  });

  it("compares no section names on a page in another language", () => {
    // A section's name is text, so on a German page Konto and Arbeitsbereich
    // say nothing, and the two tabs tie again.
    const german = (found: Candidate<string>, section: string) =>
      candidate(found.handle, {
        ...found.signals,
        containerChain: [{ role: "region", name: section }, { role: "main" }],
      });
    const outcome = resolve(
      billing,
      page(german(workspaceBilling, "Arbeitsbereich"), german(accountBilling, "Konto")),
      { locale: "de" },
    );
    expect(verdict(outcome)).toBe("abstain ambiguous");
  });

  it("can't tell the step's tab from Workspace's once Account is renamed too, a known limit", () => {
    // Account renamed Your account, and Workspace added above it: neither
    // tab sits in the step's section, so both count, and they tie. The id
    // finds Workspace's tab, shown flagged, where every selector shows it
    // silently. A known limit, which no fixture shows.
    const renamed = tab("billing", "Billing", "Your account");
    const outcome = resolve(billing, settings(...workspaceTabs, renamed));
    expect(verdict(outcome)).toBe("healed workspace-billing");
    expect(followed(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
  });

  it("takes Flowbite's sidebar Users link with no flag once a breadcrumb that links Users is added", () => {
    // Captured before the page had a breadcrumb, so the breadcrumb's link
    // isn't a remembered lookalike. It shares role, name and text, and
    // scores 0.77 to the sidebar link's 1, within the margin.
    const link = (handle: string, containerChain: Signals["containerChain"], classes: string[]) =>
      candidate(handle, {
        role: "link",
        accessibleName: "Users",
        containerChain,
        textNormalized: "users",
        classTokens: classes,
        routePattern: "/users",
      });
    const sidebarLink = link("sidebar", [{ role: "complementary", name: "Sidebar" }], ["pl-11"]);
    const breadcrumbLink = link(
      "breadcrumb",
      [{ role: "navigation", name: "Breadcrumb" }, { role: "main" }],
      ["ml-1"],
    );
    const users: Fingerprint = { signals: sidebarLink.signals };
    expect(verdict(resolve(users, page(sidebarLink, breadcrumbLink)))).toBe("exact sidebar");
  });

  // Settings tabs that change nothing in the URL: General and Billing each
  // hold a form named after the tab, with a Save changes button styled
  // alike. The step is General's. With the Billing tab open, General's form
  // isn't on the page, and the route can't say it is another page.
  const save = (handle: string, form: string) =>
    candidate(handle, {
      role: "button",
      accessibleName: "Save changes",
      containerChain: [{ role: "form", name: form }, { role: "main" }],
      textNormalized: "save changes",
      classTokens: ["btn", "btn-primary"],
      routePattern: "/settings",
    });
  const generalSave: Fingerprint = {
    signals: {
      ...save("general", "General settings").signals,
      recordedSelectors: { css: "button.btn.btn-primary" },
    },
  };

  it("flags General's Save changes shown on Billing's, in settings tabs that share one URL", () => {
    // Billing's Save leads, with nothing near it, and is named as the step
    // was. Every selector finds it, so it shows there, flagged, where it
    // showed with no flag.
    const billingSave = save("billing", "Billing settings");
    const outcome = resolve(
      generalSave,
      pageWithSelectors({ "button.btn.btn-primary": billingSave }, billingSave),
    );
    expect(verdict(outcome)).toBe("healed billing");
    expect(followed(outcome)).toEqual({ selector: "css", failed: "section_mismatch" });
  });

  it("shows nothing there where no recorded selector finds it", () => {
    const billingSave = save("billing", "Billing settings");
    expect(verdict(resolve(generalSave, page(billingSave)))).toBe("low section_mismatch");
  });

  it("flags a step whose section was renamed, the rule's cost", () => {
    // Account renamed Your account: the step's own tab, which nothing on
    // the page tells from another section's tab of the same name.
    const renamed = tab("billing", "Billing", "Your account");
    const outcome = resolve(billing, settings(tab("profile", "Profile", "Your account"), renamed));
    expect(verdict(outcome)).toBe("healed billing");
    expect(followed(outcome)).toEqual({ selector: "css", failed: "section_mismatch" });
  });

  it("flags nothing while the step still sits in one of its named sections", () => {
    // A form named Profile inside the region named Personal details. The
    // form is renamed Your profile, and the region still holds the step.
    const field = (handle: string, form: string) =>
      candidate(handle, {
        role: "textbox",
        accessibleName: "Full name",
        containerChain: [
          { role: "form", name: form },
          { role: "region", name: "Personal details" },
        ],
        routePattern: "/account",
      });
    const fullName: Fingerprint = { signals: field("name", "Profile").signals };
    const outcome = resolve(fullName, page(field("name", "Your profile")));
    expect(verdict(outcome)).toBe("healed name");
    expect(followed(outcome)).toBeUndefined();
  });
});

describe("an id capture would leave out today", () => {
  const followed = (outcome: ResolveOutcome<string>) =>
    outcome.status === "resolved" ? outcome.followed : undefined;
  // An item page in Larkspur's launchpad (ODUX-143): Save item and Remove
  // item in the page's footer. The framework gives each the counter id of
  // the buttons created so far, `__button0` and `__button1`. Capture
  // version 24 stored those, and capture now leaves them out of the stable
  // ids, so no candidate is read with them. Classes renamed.
  const button = (handle: string, name: string, classTokens: string[]): Candidate<string> =>
    candidate(handle, {
      role: "button",
      accessibleName: name,
      containerChain: [{ role: "main", name: "Content" }],
      textNormalized: name.toLowerCase(),
      classTokens,
    });
  const saveItem = button("save", "Save item", ["btn", "btn-emphasized", "bar-child"]);
  const removeItem = button("remove", "Remove item", ["btn", "bar-child"]);
  const capturedBefore: Fingerprint = {
    signals: { ...saveItem.signals, stableIds: [{ attribute: "id", value: "__button0" }] },
    lookalikes: [signature(removeItem.signals)],
  };

  it("shows Save item with no flag on its unchanged page, as a step captured today", () => {
    // Counted, the id matched nothing, so Save item was no exact match, and
    // Remove item, remembered at capture, was a rival again: the item page
    // in the launchpad showed the step only flagged, on 8 of its 44 looks,
    // until it was captured again.
    const outcome = resolve(capturedBefore, page(saveItem, removeItem));
    expect(verdict(outcome)).toBe("exact save");
    expect(followed(outcome)).toBeUndefined();
    const today = resolve(
      { ...capturedBefore, signals: saveItem.signals },
      page(saveItem, removeItem),
    );
    expect(outcome).toEqual(today);
  });

  it("still counts a developer's id stored beside it", () => {
    // A view's control carries the view's counter before the id its
    // developer wrote: `__xmlview1--saveItem`. A test id beside it is the
    // developer's own, and still matches.
    const withTestId: Fingerprint = {
      signals: {
        ...saveItem.signals,
        stableIds: [
          { attribute: "data-testid", value: "save-item" },
          { attribute: "id", value: "__xmlview1--saveItem" },
        ],
      },
    };
    const onPage = candidate("save", {
      ...saveItem.signals,
      stableIds: [{ attribute: "data-testid", value: "save-item" }],
    });
    const outcome = resolve(withTestId, page(onPage, removeItem));
    expect(verdict(outcome)).toBe("exact save");
    expect(outcome.status === "resolved" && outcome.match.breakdown.stableIds?.similarity).toBe(1);
  });
});
