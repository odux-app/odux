import { signedIn } from "../fixtures.ts";
import type { PageMutation } from "../harness/harness.ts";

/**
 * Shows the page as another user sees it: what the page shows of the
 * signed-in user, such as a profile menu labelled with their name, is
 * replaced by another user's, and the engine is given that user's
 * attributes, as the snippet would be. Both as the page's page.ts
 * declares. Not applicable to a page that declares none.
 *
 * The author captures every step signed in as themselves, so a label made
 * of their own data matches only for them, while a selector finds it for
 * everyone, unless the engine compares the viewer's data in its place.
 */
export const anotherViewer: PageMutation = {
  name: "another-viewer",
  apply: async ({ page, fixture }) => {
    const { viewer } = fixture.declares;
    if (!viewer) return "not_applicable";
    await page.evaluate(
      ({ shown, other }) => {
        window.dapBench.replaceText(shown);
        window.dapBench.signIn(other);
      },
      { shown: viewer.shown, other: signedIn(viewer, "other") },
    );
    return "applied";
  },
};
