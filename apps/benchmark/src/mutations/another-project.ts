import { urlAt } from "../fixtures.ts";
import { load, type PageMutation } from "../harness/harness.ts";

/**
 * Loads the same page fresh under another project's slug, as a user on
 * another project sees it: `/projects/globex-portal/settings` for a step
 * captured on `/projects/acme-website/settings`. Only the URL changes. Not
 * applicable to a page that declares no route in its page.ts.
 *
 * A selector-based DAP targets the page by a URL rule its author writes,
 * with a wildcard in the slug's place, so its guide shows on every project.
 * The baselines stand in for that by ignoring the URL.
 */
export const anotherProject: PageMutation = {
  name: "another-project",
  opensAnotherUrl: true,
  apply: async ({ page, fixture }) => {
    const { route } = fixture.declares;
    if (!route) return "not_applicable";
    await load(page, urlAt(fixture, route.slugs[1]));
    return "applied";
  },
};
