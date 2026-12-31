# Real products in the benchmark

The baselines stand in for competitors: the selectors a simple recorder saves, and the locators that Playwright, Selenium IDE and Cypress record ([`src/page/baselines`](../src/page/baselines/README.md)). A real product may save more or less, wait for an element, or give up, and only running it says which. This folder holds what a run with a real product needs. The code is in `src/products`.

A product runs on request, never in CI: it needs its own server.

```
pnpm bench --with usertour
```

## The rule

We run only a product whose terms allow it, and we write down what was read. If a clause is unclear, we stop and ask before running anything.

| Product | Runs here | What was read |
| --- | --- | --- |
| Usertour | Yes | `usertour/README.md` |
| UserGuiding, Pendo | Not yet (ODUX-111) | ODUX-111 has the clauses |
| Appcues, Whatfix, Product Fruits | Never | Their terms forbid using them to build a competing product. ODUX-111 has the clauses |

## How a product is run

As its customer runs it:

1. **Its own picker saves what it saves** for each step's element, at its default rules, on the unchanged page. The picks are in the product's `picks.json`.
2. **Its own builder's format makes the guide**: one tooltip on the saved selector, everything else as the builder leaves it.
3. **Its own script plays it**, installed on the fixture page as its installation guide says. The page loads, the mutation changes it, then the guide starts through the product's documented JavaScript API, so it looks for its element on the changed page, as for a user who arrives after a deploy.
4. **The harness reads what is drawn** (`src/page/tooltip.ts`): the tip of the tooltip's arrow lies on the edge of the element it points at. It never asks the product which element it found, and never reads the product's code to decide. The same reader has to work for products whose code we don't read.

A look waits 10 seconds for a tooltip before it counts as nothing, as long as the engine waits.

## Where the rows go

A product is one more engine in a run that has it. Its rows sit beside the engine's and the baselines' in the results (`products` names them), and every table gives it a column. A run without `--with` has no trace of it, so CI's output is unchanged.

Two lists stay the baselines' own, since every run checks them and CI has no product: the parity breaks and the misses in `src/tables/known-breaks.ts`. A step a product shows on the right element and the engine doesn't is checked against `knownProductBreaks` there, by `--with` runs only.

A product's misses are counted by whether it recorded them where its author can see (`reported` on its rows), never as "not measured".

## The looks on another URL of the app

`another-project` and `another-page` open the app at another URL. A product decides whether a guide shows there by the URL rule its author writes. So these looks run twice: with the guide as the builder leaves it, and with the rule an author writes for the step's page. The tables show the looks with the rule, and the run prints the counts without it. `src/products/run.ts` says why.

## Adding a product

Write a `RealProduct` (`src/products/product.ts`): how its script is installed, how a guide starts, where its tooltip is in what it draws, and which looks it reported. `src/products/looks.test.ts` runs a made-up one.
