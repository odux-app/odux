import { pageUrl } from "../fixtures.ts";
import { load, type StepMutation } from "../harness/harness.ts";
import type { OtherPage } from "../results.ts";

/**
 * Opens the app at each of the other URLs its page.ts declares, in turn, as
 * a user who clicks through from General settings to Billing sees it. Not
 * applicable to a page that declares none.
 *
 * On another page of the app none of the steps' elements is there, so the
 * right answer for every step is nothing: Billing's own Save changes isn't
 * the one the author picked on General. Where the URL is the same page in
 * another state, such as a gallery with a photo open at `#/photo/3`, the
 * steps' elements are still there and are the right answer. The markers
 * say which, as on any page.
 *
 * A selector alone doesn't know which page it is on, so each baseline
 * points at whatever its selector finds. A selector-based DAP keeps a guide
 * to its page by a URL rule its author writes, which the baselines don't
 * have. So their wrong elements on another page say what a guide with no
 * such rule does, not what every competitor's does.
 */
export const anotherPage: StepMutation = {
  name: "another-page",
  opensAnotherUrl: true,
  changes: (fixture) =>
    (fixture.declares.pages?.others ?? []).map((other) => ({
      step: null,
      apply: async ({ page }): Promise<OtherPage> => {
        await load(page, pageUrl(fixture, other));
        return { type: "page", step: null, page: other };
      },
    })),
};
