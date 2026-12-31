import { describe, expect, it } from "vitest";
import { render } from "../../test/render.ts";
import { readClassTokens } from "./classes.ts";

// Class names as real libraries write them, on the element marked
// data-target. Each fixture lists the tokens the scorer should compare.

interface Fixture {
  /** The real-world situation it covers. */
  case: string;
  html: string;
  tokens: string[] | undefined;
}

function check(fixtures: Fixture[]) {
  for (const fixture of fixtures) {
    it(fixture.case, async () => {
      expect(readClassTokens(await render(fixture.html))).toEqual(fixture.tokens);
    });
  }
}

describe("generated classes", () => {
  check([
    {
      case: "drops Emotion's style hash from an MUI button, keeping MUI's own classes",
      html: `<button class="MuiButtonBase-root MuiButton-root MuiButton-contained css-1hw9j7s" data-target>Save</button>`,
      tokens: ["MuiButtonBase-root", "MuiButton-root", "MuiButton-contained"],
    },
    {
      case: "drops both of styled-components' classes",
      html: `<button class="sc-bdfBwQ hEMGUr" data-target>Save</button>`,
      tokens: undefined,
    },
    {
      case: "keeps the stylesheet's class name from a CSS Modules class",
      html: `<button class="Button_primary__VIPCG" data-target>Save</button>`,
      tokens: ["primary"],
    },
    {
      case: "keeps one copy when two CSS Modules files name a class the same",
      html: `<button class="Button_primary__VIPCG Toolbar_primary__x3Jk9" data-target>Save</button>`,
      tokens: ["primary"],
    },
    {
      case: "keeps Tailwind utilities, state variants included",
      html: `<button class="px-4 py-2 hover:bg-blue-600 aria-selected:font-bold data-[state=open]:bg-accent disabled:opacity-50" data-target>Save</button>`,
      tokens: [
        "px-4",
        "py-2",
        "hover:bg-blue-600",
        "aria-selected:font-bold",
        "data-[state=open]:bg-accent",
        "disabled:opacity-50",
      ],
    },
  ]);
});

describe("classes that say what state the element is in", () => {
  check([
    {
      case: "Bootstrap's active nav link",
      html: `<a href="/billing" class="nav-link active" data-target>Billing</a>`,
      tokens: ["nav-link"],
    },
    {
      case: "a BEM modifier on the selected tab",
      html: `<button class="tab tab--active" data-target>Members</button>`,
      tokens: ["tab"],
    },
    {
      case: "MUI's state classes, including focusVisible after a keyboard focus",
      html: `<button class="MuiTab-root Mui-selected Mui-focusVisible" data-target>Members</button>`,
      tokens: ["MuiTab-root"],
    },
    {
      case: "SMACSS state classes on a dropdown, keeping Bulma's is-primary modifier",
      html: `<div class="dropdown is-open is-primary" data-target>Menu</div>`,
      tokens: ["dropdown", "is-primary"],
    },
    {
      case: "Angular's form states, which change as the user types",
      html: `<input class="form-control ng-untouched ng-pristine ng-valid" data-target>`,
      tokens: ["form-control"],
    },
    {
      case: "Angular's form states after the user typed something invalid",
      html: `<input class="form-control ng-touched ng-dirty ng-invalid" data-target>`,
      tokens: ["form-control"],
    },
    {
      case: "Bootstrap's collapse toggler and open collapse",
      html: `<button class="navbar-toggler collapsed" data-target>Menu</button>`,
      tokens: ["navbar-toggler"],
    },
    {
      case: "react-transition-group's classes while a panel fades in",
      html: `<div class="panel fade-enter fade-enter-active" data-target>Filters</div>`,
      tokens: ["panel"],
    },
    {
      case: "Vue Router's classes on the link to the current page",
      html: `<a href="/" class="nav-item router-link-active router-link-exact-active" data-target>Home</a>`,
      tokens: ["nav-item"],
    },
    {
      case: "a camelCase state class from a CSS-in-JS theme",
      html: `<li class="menuItem menuItemSelected" data-target>Inbox</li>`,
      tokens: ["menuItem"],
    },
  ]);
});
