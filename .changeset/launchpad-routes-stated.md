---
"@odux/engine-web": minor
---

Capture no longer reads the router of the UI framework whose launchpad names each page in a hash with no slash, as `#PurchaseOrder-manage&/PurchaseOrders('4500000001')`. The reasons are legal, not technical.

What changes for you:

- In such a launchpad, state each page's route with `data-odux-route`: `<main data-odux-route="/#PurchaseOrder-manage&/PurchaseOrders(:key)">` on a purchase order's page, and `/#PurchaseOrder-manage` on the app's list. A step then shows on every purchase order's page, and on no supplier's page, list or other app. Where nothing is stated, a step's route is the page's path alone, so it is looked for on every page of the launchpad, where it can show on another page's lookalike.
- A step captured there with an earlier version keeps its route, and is still looked for on its own pages only.
- The capture version is now 29. Every other app's fingerprints are the same as under 28.
