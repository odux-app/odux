import { describe, expect, it } from "vitest";
import { render } from "../../test/render.ts";
import { readText, shownText } from "./text.ts";

// The text an element shows, as a flow reads it of its user: in the case it
// is written in. The text signal is the same reading, folded.

interface Fixture {
  /** The real-world situation it covers. */
  case: string;
  html: string;
  shown: string | undefined;
}

const fixtures: Fixture[] = [
  {
    case: "a sidebar's plan label, as the app writes it",
    html: `<aside><p>Whitfield Studio</p><p data-target>Studio plan</p></aside>`,
    shown: "Studio plan",
  },
  {
    case: "a plan badge the stylesheet shows in capitals: the words as the app wrote them, since that is what its author picks from",
    html: `<span data-target style="text-transform: uppercase">Pro</span>`,
    shown: "Pro",
  },
  {
    case: "a label a template wrote across lines, with its indentation",
    html: `<p data-target>\n      Team\n      plan\n    </p>`,
    shown: "Team plan",
  },
  {
    case: "a header's workspace switcher, made of a name and a role in elements of their own",
    html: `<button data-target><span>Fernhill</span><span> · </span><span>Admin</span></button>`,
    shown: "Fernhill · Admin",
  },
  {
    case: "a label and the line under it, each a block: they don't run together",
    html: `<div data-target><div>Kofi Mensah</div><div>Enterprise</div></div>`,
    shown: "Kofi Mensah Enterprise",
  },
  {
    case: "a badge with words only a screen reader gets, hidden from the page",
    html: `<span data-target><span style="display: none">Current plan: </span>Scale</span>`,
    shown: "Scale",
  },
  {
    case: "a web component's badge, whose text is in its shadow root",
    html: `<plan-badge data-target><template shadowrootmode="open"><span>Business</span></template></plan-badge>`,
    shown: "Business",
  },
  {
    case: "a plan slot the app hasn't filled yet",
    html: `<span data-target>   </span>`,
    shown: undefined,
  },
  {
    case: "an avatar that is a picture, with no text at all",
    html: `<span data-target><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></span>`,
    shown: undefined,
  },
  {
    case: "a field the user types into: its value is theirs to change, and no label",
    html: `<textarea data-target>Studio plan</textarea>`,
    shown: undefined,
  },
];

describe("the text an element shows", () => {
  it.for(fixtures)("$case", async ({ html, shown }) => {
    const element = await render(html);

    expect(shownText(element)).toBe(shown);
    // The text signal is the same words, folded: capture and resolution read
    // an element exactly as they did.
    expect(readText(element)).toBe(shown?.toLowerCase());
  });

  it("is its first 200 characters, for a card whose text runs on", async () => {
    const words = Array.from({ length: 80 }, (_, index) => `Row${String(index)}`).join(" ");
    const element = await render(`<p data-target>${words}</p>`);

    const shown = shownText(element);
    expect(shown).toBe(words.slice(0, 200).trimEnd());
    expect(shown?.length).toBeLessThanOrEqual(200);
    expect(readText(element)).toBe(shown?.toLowerCase());
  });

  it("is read again as it is now, once the app has written another", async () => {
    const element = await render(`<p data-target>Studio plan</p>`);
    expect(shownText(element)).toBe("Studio plan");

    element.textContent = "Team plan";

    expect(shownText(element)).toBe("Team plan");
  });
});
