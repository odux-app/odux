---
"@odux/engine-web": minor
"@odux/engine-core": minor
"@odux/flow-schema": minor
---

A route pattern can now hold a record's key inside a segment, so a step stays on its own page in an app that routes as `#PurchaseOrder-manage&/PurchaseOrders('4500000001')`.

- **A parameter inside a segment.** `PurchaseOrders(:key)` matches `PurchaseOrders('4500000001')` and `PurchaseOrders(%274500000002%27)`, and not `Suppliers('S1')`. Inside a segment, a parameter is `:` and a name after a character that is no letter, digit or colon, so `report-:quarter` has one and `Category:Physics` is text. A segment that starts with `:` is still one parameter. `engine-core` exports the check as `segmentFits`.
- **A query before an app's own route.** In a hash with no slash, a query ends where `&/` starts what the app routes to: the page at `#PurchaseOrder-manage?plant=1000&/PurchaseOrders('4500000002')` has the route `#PurchaseOrder-manage&/PurchaseOrders('4500000002')`, and a step captured on the app's list no longer shows there. An empty route after `&/` adds nothing, so `#PurchaseOrder-manage&/` is the list.
- **One more router read at capture**, the one whose apps route that way. Its route's pattern, `PurchaseOrders({key})`, is stored as `#PurchaseOrder-manage&/PurchaseOrders(:key)`, so a step on one purchase order shows on every other, and not on a supplier's page, the app's list or another app.

What changes for you:

- A `data-odux-route` that mixes text into a parameter, as `/reports/report-:quarter`, used to be ignored and is now taken.
- A pattern whose segment holds `:` and a name after a character such as `-` or `(`, meant as plain text, now reads it as a parameter, so it matches any text in that place, not only the name.
- An older `engine-core` reads a parameter inside a segment as text, so it shows such a step on no page. An older `engine-web` cuts the hash at its first `?`, so it takes a record opened with a query for the app's list. Use the same version of each package.

The capture version is now 15. A step captured with an earlier version in such an app holds the path alone and is looked for on every page of it, so capture it again.
