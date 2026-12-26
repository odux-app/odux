# @odux/runtime

The snippet a customer installs: it draws odux's guides on their page.

So far it holds the host, the three kinds of step a flow has (the tooltip, the modal and the beacon) and the check that refuses a flow it can't play. Each step is shown on its own: nothing plays a flow's steps in order yet.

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

## The modal

`showModal(host, step, { onClose })` shows a modal step: a box in the middle of the window with the step's title and body, over the page, until the user closes it or `remove()` is called.

- **It is above everything on the page.** It is the browser's own modal dialog, drawn in the top layer: above a header fixed at any `z-index`, and above the page's own dialogs that were open before it.
- **The page is out of reach while it is open.** It takes no click and no key, and gets them back when the modal goes.
- **Keyboard focus moves into it, stays there, and goes back.** Tab and Shift+Tab go round inside the modal, in Safari as in the others, and when it closes focus is where it was.
- **The user closes it** with its close button or Escape. `onClose` hears of it, and what that means for the guide is the caller's to say.
- **It fits the window.** 480 pixels wide at most, 16 from the window's edges on a phone, and no taller than the window: a long body scrolls inside it.

## The beacon

`showBeacon(host, step)` shows a beacon step: a small pulsing marker on the corner of the step's element, which shows the step's title and body when the user asks.

- **It stays on its element,** as a tooltip stays beside its own, and is gone while the engine can't tell which element the step means. It never scrolls the page to itself.
- **It opens on a click, and from the keyboard** with Enter or Space. The same again closes it, and so do Escape and a click anywhere else, both of which the page still gets.
- **Its hint doesn't cover its element.** It opens above the marker, or under the element where there is no room above.
- **It doesn't pulse for a user who asked their system for less motion,** and stops for everyone once it has been opened.
- **A screen reader hears a button,** named by the step's title, and whether it is open.

## Refusing a flow

`refusalOf(flow)` says what stops this runtime playing a flow, or `undefined` where nothing does.

A runtime stays installed for years, bundled into a customer's app or pinned to a version, and meets flows published long after it was built. One of those can hold a kind of step, a targeting rule or a value it has never heard of.

- **It refuses the whole flow.** Playing the rest would show a guide with a step missing, and skipping a rule would show it to users it wasn't meant for.
- **It says what it didn't know and where:** `{ at: "steps[3].type", value: "checklist" }`.
- **It checks every place the schema allows only named values:** the flow's `schemaVersion`, each targeting rule's type and operator, each step's type, a tooltip's placement, and how the rows of a step's element are counted.
- **A field it doesn't know is ignored,** so a flow can gain optional fields without leaving old runtimes behind.
- **It is not a validation.** odux's API validates a flow against the whole schema when it is published. This reads the schema's plain values and no Zod, which is twice the runtime's size budget.

The tests run in Chromium, WebKit and Firefox, on a page served under a strict policy among others. The flow check's run in Node.

It isn't on npm yet.

## Browsers

Safari 16.4 and later, Chrome and Edge 87, and Firefox 101. That Safari and that Firefox are the first with stylesheets a root can adopt, and that Chrome and Edge the first to lay the modal out.

## Licence

Source-available under the Business Source License 1.1. It is not open source. See the [LICENSE](../../LICENSE) at the root of the repository.
