import type { Guides, RealProduct } from "./product.ts";

// A product made up for the tests, so they need none running. It works as
// a selector-based product does: a guide is a CSS selector, its script
// draws a tooltip under the first element the selector finds, and where it
// finds none it draws nothing and records that for its author.
//
// A guide's id is its selector. A guide with a URL rule has the fragment it
// is kept to in front, after a bar: `#/settings/general|.btn-primary`. The
// script starts that one by itself, on a page at that fragment.

/** The script, installed before </body> as a real product's snippet is. */
const script = (user: string, only: string | undefined) => `<script>
  window.madeUp = {
    user: ${JSON.stringify(user)},
    start(selector) {
      const target = document.querySelector(selector);
      if (!target) return false;
      const box = target.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const part = (name, left, top, width, height) => {
        const element = document.createElement("div");
        element.className = name;
        element.style.cssText = "position:fixed;background:#333;left:" + left + "px;top:" + top +
          "px;width:" + width + "px;height:" + height + "px";
        return element;
      };
      const root = document.createElement("div");
      root.id = "made-up";
      root.append(part("arrow", x - 10, box.bottom, 20, 10), part("bubble", x - 100, box.bottom + 10, 200, 60));
      document.body.append(root);
      return true;
    },
  };
  addEventListener("load", () => {
    const [fragment, selector] = ${JSON.stringify(only ?? "")}.split("|");
    if (selector && location.hash === fragment) window.madeUp.start(selector);
  });
</script>`;

interface MadeUp {
  readonly user: string;
  start(selector: string): boolean;
}

/** The product with the given guides. It reports the users it could show nothing to. */
export function madeUp(guides: Guides): RealProduct {
  const reported = new Set<string>();
  return {
    name: "usertour",
    origins: [],
    guides,
    install: (html, user, only) => html.replace("</body>", `${script(user, only)}</body>`),
    start: async (page, guide) => {
      const user = await page.evaluate((selector) => {
        const product = (window as unknown as { madeUp: MadeUp }).madeUp;
        return product.start(selector) ? null : product.user;
      }, guide);
      if (user !== null) reported.add(user);
    },
    reported: () => Promise.resolve(reported),
    drawn: { root: "#made-up", bubble: "#made-up .bubble", arrow: "#made-up .arrow" },
  };
}
