import type { Fingerprint, Signals } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import type { Candidate, CandidateProvider } from "./candidate.ts";
import type { ResolveOutcome } from "../resolve/outcome.ts";
import { resolve } from "../resolve/resolve.ts";
import { rememberedLookalikes, signature } from "../resolve/lookalikes.ts";
import { authorsName, userDataOf, viewersSignals, type UserAttributes } from "./user.ts";

// A label made of the signed-in user's own data: an account menu named
// after whoever is signed in. The author captures it as themselves, and
// every other user sees their own name there.

const dana = { name: "Dana Kim", email: "dana@fernhill.io" };
const kofi = { name: "Kofi Mensah", email: "kofi@fernhill.io" };

/** The top bar's account navigation, as the user-label case page has it. */
const accountNav = [{ role: "navigation", name: "Account" }, { role: "banner" }];

/** The account menu, a button that reads its user's name. */
const menuOf = (name: string): Signals => ({
  role: "button",
  accessibleName: name,
  containerChain: accountNav,
  textNormalized: name.toLowerCase(),
  classTokens: ["avatar-menu"],
  routePattern: "/home",
});

/** The menu as Dana captured it: her name, and where it sits in the name and text. */
const accountMenu: Fingerprint = {
  signals: { ...menuOf("Dana Kim"), routePattern: "/home" },
  userData: {
    accessibleName: [{ attribute: "name", start: 0, end: 8 }],
    textNormalized: [{ attribute: "name", start: 0, end: 8 }],
  },
};

/** The bell beside it, the menu's nearest rival. */
const bell = (): Candidate<string> => ({
  handle: "notifications",
  signals: {
    role: "button",
    accessibleName: "Notifications",
    containerChain: accountNav,
    classTokens: ["icon-button"],
    routePattern: "/home",
  },
});

/** The top bar as a user sees it, with their own name on the menu. */
const topBarOf = (name: string): CandidateProvider<string> => ({
  candidates: () => [bell(), { handle: `menu of ${name}`, signals: menuOf(name) }],
});

function verdict(outcome: ResolveOutcome<string>): string {
  const what = outcome.status === "resolved" ? outcome.match.candidate.handle : outcome.reason;
  const flagged = outcome.status === "resolved" && outcome.followed ? ", flagged" : "";
  return `${outcome.tier} ${what}${flagged}`;
}

describe("an account menu named after the signed-in user", () => {
  it("is found for another user, with their own name in the author's place", () => {
    expect(verdict(resolve(accountMenu, topBarOf("Kofi Mensah"), { user: kofi }))).toBe(
      "exact menu of Kofi Mensah",
    );
  });

  it("is still found for its author", () => {
    expect(verdict(resolve(accountMenu, topBarOf("Dana Kim"), { user: dana }))).toBe(
      "exact menu of Dana Kim",
    );
  });

  it("isn't picked on its score for another user when the snippet passes no attributes, as before", () => {
    // Kofi's name scores 0 against Dana's, so his menu leads the bell by 1
    // point where the margin needs 3.25. The step then shows only where a
    // recorded selector finds the menu, flagged for the author, as it did
    // before capture recorded where her name sat.
    expect(verdict(resolve(accountMenu, topBarOf("Kofi Mensah")))).toBe("abstain ambiguous");
  });

  it("keeps the author's value where the viewer has none for its attribute", () => {
    expect(viewersSignals(accountMenu, { email: kofi.email })).toBeUndefined();
  });

  it("is never taken for the author's menu or the viewer's alone where both are on the page", () => {
    // Only a page that also shows the author's label, as captured, has
    // both: the score can't say which is the step, so it says so.
    const both: CandidateProvider<string> = {
      candidates: () => [
        { handle: "menu of Dana Kim", signals: menuOf("Dana Kim") },
        { handle: "menu of Kofi Mensah", signals: menuOf("Kofi Mensah") },
      ],
    };
    expect(verdict(resolve(accountMenu, both, { user: kofi }))).toBe("abstain ambiguous");
  });
});

describe("a label that holds the author's data as a word of the app's own copy", () => {
  // Mark Lee, whose first name the app passes, puts a step on Mark all as
  // read. Capture records Mark there, though the label reads the same for
  // everyone.
  const markAll: Signals = {
    role: "button",
    accessibleName: "Mark all as read",
    textNormalized: "mark all as read",
    containerChain: [{ role: "banner" }],
  };
  const captured: Fingerprint = {
    signals: markAll,
    userData: {
      accessibleName: [{ attribute: "firstName", start: 0, end: 4 }],
      textNormalized: [{ attribute: "firstName", start: 0, end: 4 }],
    },
  };
  const header: CandidateProvider<string> = {
    candidates: () => [
      { handle: "mark all as read", signals: markAll },
      {
        handle: "settings",
        signals: {
          role: "button",
          accessibleName: "Settings",
          containerChain: [{ role: "banner" }],
        },
      },
    ],
  };

  it("is found as captured for another user, with no flag", () => {
    expect(verdict(resolve(captured, header, { user: { firstName: "Kofi" } }))).toBe(
      "exact mark all as read",
    );
  });

  it("never takes the bell for it, with the menu gone", () => {
    const bellOnly: CandidateProvider<string> = { candidates: () => [bell()] };
    expect(verdict(resolve(accountMenu, bellOnly, { user: kofi }))).toBe("low name_mismatch");
  });
});

describe("viewersSignals", () => {
  it("writes the viewer's value as each signal is written: collapsed in the name, folded in the text", () => {
    const seen = viewersSignals(accountMenu, { name: "  Kofi   Mensah " });
    expect(seen?.accessibleName).toBe("Kofi Mensah");
    expect(seen?.textNormalized).toBe("kofi mensah");
  });

  it("puts each value in its own span, around the words that aren't the user's", () => {
    // shadcn's sidebar menu: the avatar's fallback, the name, then the email.
    const sidebarMenu: Fingerprint = {
      signals: { role: "button", accessibleName: "CN Dana Kim dana@fernhill.io" },
      userData: {
        accessibleName: [
          { attribute: "name", start: 3, end: 11 },
          { attribute: "email", start: 12, end: 28 },
        ],
      },
    };
    expect(viewersSignals(sidebarMenu, kofi)?.accessibleName).toBe(
      "CN Kofi Mensah kofi@fernhill.io",
    );
  });

  it("has nothing for a fingerprint with no user data, or for the author", () => {
    const save: Fingerprint = { signals: { role: "button", accessibleName: "Save" } };
    expect(viewersSignals(save, kofi)).toBeUndefined();
    expect(viewersSignals(accountMenu, dana)).toBeUndefined();
  });

  it("leaves a text as written where a span doesn't fit it", () => {
    const broken: Fingerprint = {
      signals: { accessibleName: "Dana Kim" },
      userData: { accessibleName: [{ attribute: "name", start: 4, end: 20 }] },
    };
    expect(viewersSignals(broken, kofi)).toBeUndefined();
  });
});

describe("the step's remembered lookalikes, for another user", () => {
  // Dana captures the account menu on the users page, where her own row's
  // link reads her name too. Capture remembers that row's look, with her
  // name. On Kofi's page his row's link reads his name, as the menu does in
  // his version (capture.test.ts has the pages where the score can't tell
  // them apart).
  const rowOf = (name: string): Signals => ({
    role: "link",
    accessibleName: name,
    textNormalized: name.toLowerCase(),
  });
  const captured: Fingerprint = { ...accountMenu, lookalikes: [signature(rowOf("Dana Kim"))] };

  it("knows the viewer's own row as the row the author saw", () => {
    expect(rememberedLookalikes(captured, kofi)?.(rowOf("Kofi Mensah"))).toBe(true);
    expect(rememberedLookalikes(captured)?.(rowOf("Kofi Mensah"))).toBe(false);
  });

  it("still knows the author's row, and never the menu, in either version", () => {
    const remembered = rememberedLookalikes(captured, kofi);
    expect(remembered?.(rowOf("Dana Kim"))).toBe(true);
    expect(remembered?.(menuOf("Kofi Mensah"))).toBe(false);
    expect(remembered?.(menuOf("Dana Kim"))).toBe(false);
  });

  it("knows no other member's row", () => {
    expect(rememberedLookalikes(captured, kofi)?.(rowOf("Ana Brown"))).toBe(false);
  });
});

describe("authorsName", () => {
  const asDana = (user: UserAttributes, fingerprint: Fingerprint = accountMenu) =>
    authorsName(fingerprint, user);

  it("puts the viewer's value back as the author's, in any case and spacing, folded as a look reads it", () => {
    expect(asDana(kofi)?.("KOFI  Mensah commented")).toBe("dana kim commented");
  });

  it("puts a full name back whole, where a first name sits inside it", () => {
    const greeted: Fingerprint = {
      signals: { accessibleName: "Dana Kim, Dana's workspace" },
      userData: {
        accessibleName: [
          { attribute: "name", start: 0, end: 8 },
          { attribute: "firstName", start: 10, end: 14 },
        ],
      },
    };
    const back = asDana({ name: "Kofi Mensah", firstName: "Kofi" }, greeted);
    expect(back?.("Kofi Mensah")).toBe("dana kim");
    expect(back?.("Kofi's tasks")).toBe("dana's tasks");
  });

  it("never puts a value back inside a word", () => {
    const back = asDana(
      { name: "Al Kim" },
      {
        signals: { accessibleName: "Dana Kim" },
        userData: { accessibleName: [{ attribute: "name", start: 0, end: 8 }] },
      },
    );
    expect(back?.("Al Kimball's alerts")).toBeUndefined();
  });

  it("puts initials back only where they are the whole name", () => {
    const avatar: Fingerprint = {
      signals: { role: "button", accessibleName: "DK" },
      userData: { accessibleName: [{ attribute: "name", start: 0, end: 2, initials: true }] },
    };
    const back = asDana(kofi, avatar);
    expect(back?.(" KM ")).toBe("dk");
    expect(back?.("KM Logistics")).toBeUndefined();
  });

  it("has nothing for a name with none of the viewer's data", () => {
    expect(asDana(kofi)?.("Notifications")).toBeUndefined();
  });

  it("has nothing for a fingerprint with no user data, no user, or the author", () => {
    const save: Fingerprint = { signals: { role: "button", accessibleName: "Save" } };
    expect(authorsName(save, kofi)).toBeUndefined();
    expect(authorsName(accountMenu, undefined)).toBeUndefined();
    expect(authorsName(accountMenu, dana)).toBeUndefined();
  });
});

describe("userDataOf", () => {
  it("finds the user's name in the name and the folded text", () => {
    expect(userDataOf(menuOf("Dana Kim"), dana)).toEqual(accountMenu.userData);
  });

  it("finds a first name in a longer label, before a possessive", () => {
    // Notion-style workspace switcher, where the app passes the first name.
    expect(userDataOf({ accessibleName: "Dana's workspace" }, { firstName: "Dana" })).toEqual({
      accessibleName: [{ attribute: "firstName", start: 0, end: 4 }],
    });
  });

  it("finds an email inside a longer label, and the name before it", () => {
    expect(userDataOf({ accessibleName: "CN Dana Kim dana@fernhill.io" }, dana)).toEqual({
      accessibleName: [
        { attribute: "name", start: 3, end: 11 },
        { attribute: "email", start: 12, end: 28 },
      ],
    });
  });

  it("keeps the full name where a first name sits inside it", () => {
    expect(
      userDataOf({ accessibleName: "Dana Kim" }, { firstName: "Dana", name: "Dana Kim" }),
    ).toEqual({ accessibleName: [{ attribute: "name", start: 0, end: 8 }] });
  });

  it("finds a value across a line break the page put between its words", () => {
    expect(userDataOf({ accessibleName: "Dana\nKim" }, dana)).toEqual({
      accessibleName: [{ attribute: "name", start: 0, end: 8 }],
    });
  });

  it("never finds a value inside a word", () => {
    // A first name Al, and the Alerts button.
    expect(userDataOf({ accessibleName: "Alerts" }, { firstName: "Al" })).toBeUndefined();
  });

  it("reads a value's dots and brackets as text", () => {
    expect(
      userDataOf({ accessibleName: "Acme (EU) Ltd. settings" }, { company: "Acme (EU) Ltd." }),
    ).toEqual({ accessibleName: [{ attribute: "company", start: 0, end: 14 }] });
  });

  it("never looks for a value of one letter", () => {
    expect(userDataOf({ accessibleName: "Plan A" }, { initial: "A" })).toBeUndefined();
  });

  it("finds nothing in a label the user's data isn't in", () => {
    expect(userDataOf({ role: "button", accessibleName: "Save changes" }, dana)).toBeUndefined();
  });
});

describe("initials", () => {
  // shadcn's dashboard: the account button shows only the user's initials.
  const avatar: Signals = { role: "button", accessibleName: "DW", textNormalized: "dw" };
  const whitfield = { name: "Dana Whitfield", email: "dana@fernhill.io" };

  it("records a name that is nothing but the initials of the user's name", () => {
    expect(userDataOf(avatar, whitfield)).toEqual({
      accessibleName: [{ attribute: "name", start: 0, end: 2, initials: true }],
      textNormalized: [{ attribute: "name", start: 0, end: 2, initials: true }],
    });
  });

  it("looks for the viewer's initials there, from the first and last words of their name", () => {
    const captured: Fingerprint = {
      signals: avatar,
      userData: {
        accessibleName: [{ attribute: "name", start: 0, end: 2, initials: true }],
        textNormalized: [{ attribute: "name", start: 0, end: 2, initials: true }],
      },
    };
    const seen = viewersSignals(captured, { name: "Kofi Ama Mensah" });
    expect(seen?.accessibleName).toBe("KM");
    expect(seen?.textNormalized).toBe("km");
  });

  it("never records initials inside a longer label", () => {
    // Olivia King's initials spell OK, which a dialog's button says too.
    expect(userDataOf({ accessibleName: "OK, got it" }, { name: "Olivia King" })).toBeUndefined();
  });

  it("records a whole label that spells the author's initials", () => {
    // Capture asks only of a control the app shows the user on, such as an
    // OK in the page's header (capture.ts). Every other user's page still
    // says OK there, which matches as captured.
    expect(userDataOf({ accessibleName: "OK" }, { name: "Olivia King" })).toEqual({
      accessibleName: [{ attribute: "name", start: 0, end: 2, initials: true }],
    });
  });

  it("makes no initials of a value of one word", () => {
    expect(userDataOf({ accessibleName: "D" }, { firstName: "Dana" })).toBeUndefined();
  });
});
