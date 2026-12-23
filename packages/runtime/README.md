# @odux/runtime

The snippet a customer installs: it draws odux's guides on their page.

So far it holds the host and the tooltip.

## The host

`mountHost(document)` adds one element to the page, `<odux-root>`, with a Shadow DOM root where all of odux's UI is drawn:

- **The page's CSS doesn't change what is drawn there.** A reset on every element, a forced font, a rule that hides custom elements until they are defined: none of them reaches into the root, and the host puts every property it would inherit back to its initial value.
- **odux's CSS doesn't reach the page.** Its styles belong to the root alone, and the host is out of the page's flow, so nothing of the page moves when it arrives.
- **It runs under a strict Content Security Policy.** No `eval`, no inline script, and no `<style>` element or `style` attribute: the styles are a stylesheet made in script and adopted by the root, which a policy without `unsafe-inline` allows.

## The tooltip

`showTooltip(host, step)` shows a tooltip step of a flow: it finds the step's element with `@odux/engine-web`, draws the tooltip beside it, and keeps it there until `remove()` is called.

- **It stays beside its element.** Where the element is gets read before every paint, so the tooltip is beside it in the same frame after a scroll of the page or of a list inside it, a resize, a banner opening above or a panel sliding in.
- **It stays inside the window.** It goes on the side the step asks for, on another side where that one has no room, and its arrow keeps pointing at the element when the tooltip has to move off centre. A step that names no side goes below.
- **It shows only on the right element.** While the engine can't tell which element the step means, nothing is drawn. When a framework replaces the element with a new node, the tooltip moves to it.
- **The element is scrolled into view** the first time the step finds it, unless all of it already shows.
- **A step's title and body are text**, never HTML, so a flow can't put markup into the page.
- **Its look comes from custom properties** set on the host, `--odux-bg`, `--odux-ink` and the rest in `src/tokens.ts`, which the page's CSS can't change.

Placing it and following its element take 0.8 kB gzipped and no dependency.

The tests run in Chromium, WebKit and Firefox, on a page served under a strict policy among others.

It isn't on npm yet.

## Browsers

Safari 16.4 and later, Chrome 73, Edge 79 and Firefox 101: the first of each with stylesheets a root can adopt.

## Licence

Source-available under the Business Source License 1.1. It is not open source. See the [LICENSE](../../LICENSE) at the root of the repository.
