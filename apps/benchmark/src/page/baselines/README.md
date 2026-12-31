# The baselines

What the engine is measured against: the ways other tools find a step's element. Each records a locator when the author picks the element, on the unchanged page, and looks it up again on the changed page with nobody to repair it, as a guide does. Every table `pnpm bench` prints has a column for each, and the parity check and the miss check in `src/tables/known-breaks.ts` count each: a step any of them finds on the right element and the engine doesn't is a parity break.

Two kinds:

- **The selectors a simple recorder saves**: `css-selector`, `absolute-xpath` and `nth-child-path`. They are the selectors engine-web's capture records in each fingerprint (`recorded.ts`), so the baselines and what the engine follows can't drift apart. Each always finds the element on the page it was recorded on, and capture throws if one doesn't.
- **The locators test automation's tools record**: `playwright`, `selenium-ide` and `cypress` (ODUX-163, asked for by the owner on 21 Nov 2026). They are the best locator technology anyone may run freely: all three are open source, so no terms stand in the way, and readers of a public benchmark know them. They are run here the way a guide uses a locator. A test's author repairs a broken locator by hand, and a guide's author isn't told.

## How each test tool is run

As its user runs it: with its own code, unmodified, at its default options, the rule that `products/README.md` sets for real products.

| Tool                                                                             | Records                                                                                                                                                                                                 | Looks up                                                           | Several matches                                                                 |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Playwright 1.64.1, the repo's own (`src/harness/playwright.ts`)                          | `locator.normalize()`, the public method whose documentation says it gives the locator "the same way codegen does": `internal:role=button[name="Export invoices"i]`                                     | `page.locator(selector)`, from Node                                | Nothing: an action stops with a strict mode violation and never takes the first |
| Selenium IDE 4.1.0-beta.3 (`selenium-ide.ts`, its code in `vendor/selenium-ide`) | Its `LocatorBuilders` in their default order. It records each locator that finds the element: `id=status`, `linkText=Customers`, `css=.icon-button`                                                     | The first recorded locator only, through its own `find-element.js` | The first match                                                                 |
| Cypress, through `@cypress/unique-selector` 2.2.0 (`cypress.ts`)                 | `selectorTypes` set to Cypress's own default list, `DEFAULT_SELECTOR_PRIORITIES` in its `packages/driver/src/cypress/element_selector.ts`: `[data-testid="invoice-search"]`, `.toolbar > :nth-child(2)` | `querySelectorAll`                                                 | Nothing: a click on several fails the test                                      |

What was read for each, on 21 Nov 2026:

- **Playwright**: `normalize()`'s documentation. Its selector is read from the locator's private `_selector` field, because the public API gives only the locator's code, and a test in `src/harness/test-tools.test.ts` fails if an upgrade removes the field.
- **Selenium IDE**: `locator-builders.ts` in its PlaybackWindow preload, which is its recorder, and `elementIsLocated` in `@seleniumhq/side-runtime`'s `webdriver.js`, which is its playback. Version 4.1 records the other locators as fallbacks and doesn't try them: the loop that did is commented out there. With its fallbacks tried, as version 3 did, the fixtures gave 5,705 right and 301 wrong elements, and nothing the three tools don't show between them, so it isn't run.
- **Cypress**: `element_selector.ts` in its driver, which passes its default list to `@cypress/unique-selector`, and the library's `lib/index.js`, which gives `*` where it makes no selector.

For all three:

- **A tool records a step when the harness captures it, on the same page.** On a fixture virtualized as it loads, that is after the scroll to the step's row.
- **Every `data-bench-step` marker is off the page while a tool records** (`../markers.ts`), and put back after. Selenium IDE and Cypress use any data attribute they find: with the markers on, Selenium IDE records Export as `css=[data-bench-step="export"]`. A recorded locator that names the marker fails the run. Playwright is pointed at the element by its recorded CSS selector, whose first match is the element, before the markers come off.
- **A locator that doesn't find its element on the page it was recorded on counts as none**, and the step finds nothing on every look, as for the tool's user, whose test fails there and then. On the fixtures there is none.
- **A step inside an iframe** is recorded and looked up by the copy of the tool in that iframe (`own-copy.ts`), as the harness's script is injected into every document. Playwright writes a frame locator for it: `iframe[title="Support"] >> internal:control=enter-frame >> internal:role=button[name="Send"i]`.

## The one deviation

Selenium IDE's `buildAll` first climbs to the nearest ancestor its recorder counts as visible (`isVisible` in its `utils.ts`), because it records what the author clicks. On the pages as the harness loaded them on 21 Nov 2026, before the two fixtures the engine was never tuned on (ODUX-117), 22 of the 132 steps failed that check:

- 12 are below the fold. The author would scroll to them before clicking, and Selenium IDE would then record the element itself.
- 8 sit behind Bootstrap's open dialog on `bootstrap-dashboard`, where nobody can click them as the page stands.
- 2 are MUI's checkboxes on `mui-dashboard`, a transparent input over a styled box. Selenium IDE would record the box, which isn't the step's element, so it would be wrong on the unchanged page.

So the harness runs the builder loop on the step's element itself, for every step, and each tool is held to the same element.

## Not run

Each was looked at on 21 Nov 2026, and ODUX-111's comment lists the rest:

- `@medv/finder` alone, which Selenium IDE's CSS builder calls: 5,630 right and 313 wrong elements on the fixtures.
- `css-selector-generator` 3.9.5: at its default options it hangs or crashes the tab on six of the twelve fixtures.
- Chrome DevTools Recorder with Puppeteer Replay: it needs its selector code out of DevTools' frontend, and a second driver.
- Healenium: Java services in Docker, so on request, as Usertour is.

## Licences

Read on 21 Nov 2026 in each package's own files. Playwright: Apache 2.0. `selenium-ide` and `@seleniumhq/side-runtime`: Apache 2.0, with Selenium IDE's licence beside its code in `vendor/selenium-ide`. `@medv/finder`: MIT. `@cypress/unique-selector`: MIT in its `package.json`, and the package ships no licence file.
