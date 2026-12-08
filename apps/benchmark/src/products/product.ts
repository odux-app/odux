import type { Page } from "playwright";
import type { DrawnTooltip, Product } from "../results.ts";

// A real product run beside the engine and the baselines. The baselines are
// the selectors a simple recorder saves and the locators test automation's
// tools record (src/page/baselines/README.md), so parity against them is a
// claim about stand-ins. A real product may save more or less, wait for an
// element, or give up, and only running it says which.
//
// Only a product whose terms allow it is run. products/README.md has the
// rule and what was read for each one. Each product is run as its customer
// runs it: its own picker saves what it saves for each step, its builder
// makes the guide, and its own script, installed on the page as its guide
// says, plays it. The harness reads the result off the page (page/tooltip.ts).

/** The guides a product holds for one step, made on the unchanged page. */
export interface Guide {
  /** What its picker saved for the step's element, at its default rules. */
  readonly selector: string;
  /**
   * The guide with nothing configured but the pick, by the id the product
   * gave it. It has no rule for when it shows, so the harness starts it
   * through the product's JavaScript API once the page has changed.
   */
  readonly started: string;
  /**
   * The same guide with the URL rule an author writes to keep it to the
   * step's page, where the fixture is an app of several URLs. The product
   * starts it by that rule, so the harness doesn't.
   */
  readonly onItsPage?: string;
}

/**
 * Every guide, by fixture and step. Null for a step the product's picker
 * can't pick, such as Usertour's inside an iframe: it has no guide, so the
 * product shows nothing for it.
 */
export type Guides = Readonly<Record<string, Readonly<Record<string, Guide | null>>>>;

/** How a guide comes to show: started by the harness, or by its own URL rule. */
export type ShownBy = "started" | "url_rule";

export interface RealProduct {
  readonly name: Product;
  /** Where its script loads from and what it talks to, which the fixture pages are let reach. */
  readonly origins: readonly string[];
  /**
   * The fixture's HTML with the product's script installed as its
   * installation guide says, identifying the given end user.
   *
   * `only` names the one guide with a URL rule that may start for this
   * user. The product holds every step's guide at once and shows one at a
   * time, so of two steps on one page only one's guide would start. Each
   * such guide is therefore also kept to the users who carry its id, and a
   * look for a step identifies its user with that step's guide. The URL
   * rule alone still decides on which pages it shows.
   */
  install(html: string, user: string, only?: string): string;
  /**
   * Starts the guide through the product's documented JavaScript API, as
   * for a user who arrives after a deploy. Resolves once the product says
   * it started, and throws where it doesn't, so a product that isn't
   * running is never read as one that shows nothing.
   */
  start(page: Page, guide: string): Promise<void>;
  /**
   * The end users, of those identified since the given time, for whom the
   * product recorded that it couldn't show a guide's step, where its author
   * can see it. Each look has a user of its own, so this says which looks
   * the product reported.
   */
  reported(since: Date): Promise<ReadonlySet<string>>;
  /** Where its tooltip is in what it draws. */
  readonly drawn: DrawnTooltip;
  readonly guides: Guides;
}
