# @odux/runtime

The snippet a customer installs: it draws odux's guides on their page.

So far it holds the first part, the host. `mountHost(document)` adds one element to the page, `<odux-root>`, with a Shadow DOM root where all of odux's UI is drawn:

- **The page's CSS doesn't change what is drawn there.** A reset on every element, a forced font, a rule that hides custom elements until they are defined: none of them reaches into the root, and the host puts every property it would inherit back to its initial value.
- **odux's CSS doesn't reach the page.** Its styles belong to the root alone, and the host is out of the page's flow, so nothing of the page moves when it arrives.
- **It runs under a strict Content Security Policy.** No `eval`, no inline script, and no `<style>` element or `style` attribute: the styles are a stylesheet made in script and adopted by the root, which a policy without `unsafe-inline` allows.

The tests run in Chromium, WebKit and Firefox, on a page served under such a policy among others.

It isn't on npm yet.

## Browsers

Safari 16.4 and later, Chrome 73, Edge 79 and Firefox 101: the first of each with stylesheets a root can adopt.

## Licence

Source-available under the Business Source License 1.1. It is not open source. See the [LICENSE](../../LICENSE) at the root of the repository.
