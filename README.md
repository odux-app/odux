# odux

An element-finding engine for product tours, and a benchmark that measures it against the selectors other tools record.

A product tour points at elements in someone else's app. When that app ships a release, a tour that finds its element by a recorded CSS selector stops showing, or shows on the wrong button, and nobody is told. This engine records more about each element, finds it again by weighing all of it, and when it can't be sure, it says so instead of guessing.

It isn't finished. The engine and the benchmark are built. The tour player, the authoring extension and the health view that alerts an author when a step breaks are not.

[odux][site] is the product tour tool this engine is built for.

## What the benchmark shows

`apps/benchmark` takes 16 apps built from UI libraries' own demos and records every step of a tour on each, with our engine and with six baselines. Then it changes each page the way releases and data change real apps, and looks for every step again. The baselines are the CSS selector, absolute XPath and nth-child path that a simple recorder saves, and the locators that Playwright's code generator, Selenium IDE's recorder and Cypress's selector library record.

Every count is of looks: one step looked for on one page after one change. No rate is averaged across kinds of change, since how many looks each kind makes is ours to choose. The figures below are seed 1 on the 14 apps the engine was tuned on. Seed 2 gives our engine the same counts, and moves the baselines' by up to 65 looks: under the wrapper changes, since the seed picks how deep a wrapper goes and where a moved element lands, and by up to 4 looks where generated ids are renumbered, since it picks how far they move.

**The unchanged page, and the changes every end user sees** ([table][everyone]): a reworded label, a removed control, rebuilt class names, a wrapper or a moved element, part of the page moved into a shadow root, the page translated, another user signed in.

| | Right | Wrong element | Nothing | Wrong element where the step's is gone |
| --- | ---: | ---: | ---: | ---: |
| Our engine | 15,483, 413 of them flagged | 0 | 1 | 0 |
| CSS selector | 14,475 | 120 | 889 | 50 |
| Absolute XPath | 13,535 | 283 | 1,666 | 50 |
| nth-child path | 13,587 | 159 | 1,738 | 47 |
| Playwright | 14,994 | 45 | 445 | 9 |
| Selenium IDE | 14,493 | 124 | 867 | 27 |
| Cypress | 14,355 | 170 | 959 | 23 |

Of 15,484 looks with the step's element on the page, and 172 where it is gone:

- **Whatever a baseline finds, ours finds.** On every look each of the six is right on, ours is right too.
- **Where a baseline fails on an element still on the page, ours finds it, but for one look that no baseline finds either.** 489 of Playwright's 490 misses, and all but that one of each other baseline's, up to 1,948 of the XPath's 1,949. The one is a Save button reworded and wrapped in one release, on a page of web components (ODUX-228).
- **Ours points at the wrong element on none of these looks.** Each baseline does on 54 to 333 of them, and nothing in a selector knows it did.

A flagged step still shows, and asks its author to confirm the element: our engine didn't find it on its own evidence and followed a selector it recorded, as a selector-based tool would. The 413 are a label reworded (105), reworded and wrapped in one release (69), the page translated (218), and a named section renamed (17), plus 4 more steps on pages where a control was removed.

**Another customer's rows** ([table][another_customer]). The step was recorded on the author's list, and an end user's list holds their own records instead. Of 485 looks, ours shows all, 24 of them flagged. So do the three recorder selectors. Playwright shows 437, Selenium IDE 470 and Cypress 455. None shows a wrong element.

**The author's own records changed** ([table][own_records]): moved, edited, removed or added after the step was recorded, a page only the author's account has. Of 2,837 looks with the step's element on the page, ours shows all, 6 of them flagged, where each baseline shows a wrong element on 103 to 268. Of 77 looks where the step's record is gone, ours shows another element on 32, each flagged, and each baseline on 29 to 70, silently.

**Apps the engine was never tuned on** ([section][untuned]). Four apps were built after every rule had been measured, with their steps picked before any run, and their first numbers recorded as they came out. Two are still untuned, and in none of the figures above:

- **Angular Material's user admin.** Ours shows all 1,283 looks with the element on the page, 38 of them flagged, and another element on 2 of the 15 where it is gone, both flagged.
- **Element Plus's delivery desk, a Vue app.** Ours shows all 1,926 looks with the element on the page, 43 of them flagged, and another element on 10 of the 34 where it is gone, each flagged.

The other two count as tuned, and are in the figures above:

- **Ant Design's member list** showed nothing on 2 looks that Cypress found at its first run, and a wrong element with no flag on 2 that Playwright got right. Two rules changed because of it: the engine reads the recorded CSS selector from the row with the step's record key, and never counts a remembered lookalike among a step's twins.
- **Shoelace's article editor, a page of web components,** broke at its first run. Of 1,611 looks with the element on the page ours showed 1,587, 149 of them flagged. It missed 16 that Playwright found and 8 that no baseline found, and on 6 looks it showed a wrong element with no flag. A web component draws its real button inside its shadow root, so its own element has no role, and an icon button's name and icon are in there too, so ours couldn't tell one card's button from the next. It now reads such a component as the button it draws, where the component marks that button as a part, as Shoelace's do (ODUX-229). It shows 1,668 of the page's 1,669 looks with the element on the page, 41 of them flagged, and another element, flagged, on 4 of the 21 where it is gone. The one it misses is the Save button above.

Every look our engine gets wrong is listed on [the results page][lists], with every table and how to reproduce it. CI fails a commit on any look that isn't on those lists.

### What it costs, and where it doesn't win

- **A reworded label against a removed control** ([table][paired]). A selector can't tell a renamed Save from another button that took Save's slot, and neither can our engine, unless it remembered that button at capture. On 153 reworded labels, ours shows all 153, 104 of them flagged. The XPath and the nth-child path show all 153 too, without asking anyone. But on 156 removed controls they show another element on 42 and 39, where ours shows nothing on every one. Where a removed step's slot is taken by an element ours didn't remember, such as an icon button with an identical twin, or one whose icon it can't read, ours follows the selector there, flagged. No removal in the benchmark comes to that.
- **Flags where a selector asks nothing** ([table][finds]). Ours is right wherever a baseline is, but on some of those looks only flagged: 102 of the 14,994 Playwright is right on in the first group, and 366 of the CSS selector's 14,475.
- **A language switch is a tie with a selector, not a win** ([kind by kind][everyone]). With the page translated into German, its `lang` attribute updated or left as it was, ours shows all 312 looks, 218 of them flagged. Playwright's locator, which reads the label, finds nothing on 252 of them, Selenium IDE's on 42 and Cypress's on 4. A CSS selector doesn't read labels, so the three recorder selectors find all 312, as ours does.
- **Shadow DOM** ([table][class-shadow-dom]). With part of the page moved into an open shadow root, as a team does that makes it a web component, ours shows all 3,493 looks, none flagged. The selectors that stop at a shadow root fail on 631 to 695 of them. Playwright's locator reads into open shadow roots as ours does, and still fails on 48, 30 of them on a wrong element: its `nth=` locators count in another order once part of the page is in a shadow root.
- **A record replaced by a new one in its place** ([table][records]). Where a step sits on one of many identical rows, such as Approve on every card, ours tells its row by the record. Once that record is replaced by a new one in the same place, ours shows the step on the new record, flagged, on all 18 such looks, where each baseline shows it there silently on 11 to 18. So a guide meant for any row is flagged each time its record leaves the list.
- **Twins nothing tells apart.** Rows that show exactly the same thing, and identical icon buttons drawn with PNG, GIF or WebP images, which ours doesn't read since such an image is as often a photo, are left to the recorded selector, as in every selector-based tool. While all of them are on the page, the place the selector finds decides, with no flag. So where two such twins swap places, ours shows the wrong one with no flag, as every selector does, and where one is added before the step's row, it shows nothing. No app in the benchmark has such twins.
- **Twins in other containers.** A card's three icon buttons, with the same three in the toolbar above it, show flagged, by their selector, on a page nobody changed. No app in the benchmark has them.
- **A row known by its parts.** Ours finds a step's record once it is edited and moved by what the row still shows. A row nobody saw at capture that still shows half of what only the step's row showed is taken for it with no flag, such as the same title on another customer's board. No look in the benchmark comes to that.
- **A list that keys its rows.** On another customer's grid every key is new, so ours follows the recorded selector, flagged, into the row in the step's place, where every selector shows the guide with no flag. On the author's own list with none of the rows capture saw on the page, such as twenty new records above the step on a grid that shows one screenful, the list reads the same, and the step shows flagged on the new record in its place until the author scrolls to their own. No app in the benchmark shows that page.
- **Routes.** An app on Angular or SvelteKit leaves no route template to read, so a page added there after capture is still looked on, until its developer states the route (below). And in an app on Vue Router or React Router 5, a release that renames a step's route parameter, beside a new route of the same shape, shows the step on both routes, as a selector does.

## Run it

You need Node 24 and pnpm. From a fresh clone:

```
pnpm install
pnpm bench
```

The first run downloads Chromium for Playwright. A run takes a few minutes and prints every table. It writes the results and their report to `apps/benchmark/results`, and `pnpm --filter @odux/benchmark site` renders the report as [the results page][page], in `apps/benchmark/dist/site`. The seed picks how deep each wrapper goes and where a moved element lands, the class names a rebuild writes, and how far generated ids move: `pnpm --filter @odux/benchmark bench --seed 2`.

To see why the engine showed a step, showed it flagged or showed nothing, `pnpm bench:explain <fixture> [step]` prints the points each signal gave the closest candidates, and how far the best one was from the evidence floor and the margin. `--mutation "remove (export)"` explains it after a change, named as `pnpm bench` names it.

CI runs every change on every page for each commit that can change a result, and after each merge, and fails on any look our engine gets wrong that `apps/benchmark/src/known-breaks.ts` doesn't list. Those lists only shrink.

The code, those lists and the results page name tickets, such as ODUX-174. They are ids in our own tracker, which isn't public.

## How the engine finds an element

When the author picks a step's element, capture records a fingerprint of it. Each signal counts for a number of points:

| Signal | Points |
| --- | --- |
| An id the app's developer set (`data-odux-id`, `data-testid`, `id`, `name`), with generated ones left out | 8 |
| Its role, its accessible name, and the icon of a control with no name | 4 each |
| The named sections it sits in, and its text | 2 each |
| Its class names, with generated ones left out | 1 |

Capture also records the page's route, the row the element sits in where every row has the same control, the elements on the page that look like it, and the three selectors a recorder saves.

On the end user's page, the engine scores every element on the step's route. It shows the step on the best one only where that one carries at least 6 points of evidence, leads the runner-up by a quarter of the points the fingerprint can score, and has a name close enough to the recorded one. Where it fails a check, the engine follows the recorded selectors, as a selector-based tool would, and flags the step for its author to confirm. It never follows one onto an element it remembered at capture as a lookalike. Where nothing is left to follow, it shows nothing and says why.

So every outcome says what it is: `exact`, `healed` with the signals that drifted, flagged (`followed`) with the check that failed, or abstained with its reason. It never returns `null` and never throws.

## The packages

| Package | What it holds |
| --- | --- |
| `@odux/flow-schema` | The types of a flow, a step and a fingerprint, as Zod schemas and a JSON Schema |
| `@odux/engine-core` | The scoring, the checks and the outcomes. It reads no DOM, so a mobile SDK can give it candidates of its own |
| `@odux/engine-web` | The DOM side: capture, the candidates on a page, and `anchor`, which keeps a step on its element as the page changes |

They are on npm, and each has a page of its own there. `@odux/engine-web` brings the other two:

```
npm install @odux/engine-web
```

```ts
import { anchor, captureFingerprint, type Anchoring } from "@odux/engine-web";

// In the authoring tool, on the element the author picked:
const fingerprint = captureFingerprint(element);

// On the end user's page, while the step is showing:
const render = (outcome: Anchoring["outcome"]) => {
  if (outcome.status === "resolved") {
    // outcome.followed is set where the author should confirm the element.
    showTooltip(outcome.match.candidate.handle);
  } else {
    // outcome.reason says why: too_weak, ambiguous, name_mismatch, ...
    hideTooltip();
  }
};
// anchor returns the first outcome, and calls render with each one after it.
const anchoring = anchor(fingerprint, document, render);
render(anchoring.outcome);

// When the step ends:
anchoring.stop();
```

`anchor` returns the first outcome and keeps it current as the page re-renders, calling back with each new one. A step whose element isn't there after 10 seconds reports `timed_out`, and is still found if its element comes. What a page loads for this, `anchor` with `engine-core`, is held under 26 kB minified and gzipped by CI, and `pnpm size` prints it. Capture runs only where the author picks elements, so a page never loads it.

## What an app's developer can add

Nothing is needed. Where an app's developer wants to help, two attributes do:

- `data-odux-id` names an element, and counts for more than anything else the engine reads: `<button data-odux-id="save-invoice">`.
- `data-odux-route` states a page's route where the app's router leaves nothing to read, as Angular's and SvelteKit's do, and a server-rendered page. Put it on the element that holds the page, in the route's own syntax, where `:name` is one segment:
  - `<main data-odux-route="/projects/:slug/settings">`, so a step recorded on one project's settings shows on every project's.
  - A route in the hash with no slash: `data-odux-route="/#settings/general"`. A stated path also tells the engine that a hash that opens an overlay names no page.
  - A page named in a query inside the hash: `data-odux-route="/#/admin?page=settings/general"`.
  - `data-odux-route="/#/*"` on the home page says the app routes by path, so an overlay under `#/` names no page.

The engine reads the route templates of Next.js, React Router, Remix, TanStack Router, Vue Router and Backbone by itself.

## Browsers

Safari 16.4 and later, and Chrome, Edge and Firefox from mid-2021. CI runs the engine's tests in Chromium, WebKit and Firefox.

## What the benchmark doesn't cover yet

- Closed shadow roots and cross-origin iframes: no page in it has one.
- Whether anyone is told. The engine reports every abstain and every flag, but the health view that alerts on them isn't built.
- Commercial products. Usertour, which is open source, runs beside the engine on request (`apps/benchmark/products`), and nothing else is published.

## Changes

This repository is a read-only copy of the public parts of our own, which CI writes after each change there. Pull requests aren't merged here: one we want is applied in our repository by hand, and arrives with the next copy.

## Licence

The packages and the benchmark are source-available under the Business Source License 1.1. You may read, change and run them for anything but production: rerunning the benchmark, or trying the engine in development, staging or a test. Using them in an app that real users use needs a commercial licence, which comes with an odux subscription. Each version becomes Apache-2.0 four years after its release. The licence is in `LICENSE`. Code by others in the repository, such as the files in each `vendor` folder, keeps its own licence, which sits beside it.

[site]: https://odux.app/?utm_source=readme
[page]: https://benchmark.odux.app/
[everyone]: https://benchmark.odux.app/#everyone
[another_customer]: https://benchmark.odux.app/#another_customer
[own_records]: https://benchmark.odux.app/#own_records
[untuned]: https://benchmark.odux.app/#untuned
[lists]: https://benchmark.odux.app/#lists
[paired]: https://benchmark.odux.app/#paired
[class-shadow-dom]: https://benchmark.odux.app/#class-shadow-dom
[records]: https://benchmark.odux.app/#records
[finds]: https://benchmark.odux.app/#finds
