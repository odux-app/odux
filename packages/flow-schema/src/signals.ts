import { z } from "zod";
import { rowIndexKinds, signalNames, weightClasses } from "./values.ts";

// Signals are named by meaning, not by web primitive, so the iOS, Android and
// React Native SDKs fill the same shape from their accessibility trees.
//
// Rule for this package: no Zod refinements. Every constraint must survive
// the JSON Schema export, because the mobile SDKs only ever see that.

export const StableId = z
  .object({
    attribute: z
      .string()
      .min(1)
      .describe(
        "Where the id came from: data-odux-id, data-testid, id or name on web; accessibilityIdentifier, resourceId, testTag or testID on mobile.",
      ),
    value: z.string().min(1),
  })
  .describe("A developer-assigned identifier. Generated values are rejected before capture.")
  .meta({ id: "StableId" });
export type StableId = z.infer<typeof StableId>;

export const Container = z
  .object({
    role: z.string().min(1).describe("Landmark or dialog role, e.g. navigation, form, dialog."),
    name: z.string().min(1).optional().describe("The container's accessible name, if it has one."),
  })
  .describe("An ancestor that scopes the element: a landmark, dialog, screen or view container.")
  .meta({ id: "Container" });
export type Container = z.infer<typeof Container>;

export const RecordedSelectors = z
  .object({
    css: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Web only. The element's id if no other element has it, otherwise its tag and classes, such as button.btn. Where a sibling matches the same, its position: button.btn:nth-child(2). While an element elsewhere still matches first, its parents' parts in front: div.toolbar > button.btn:nth-child(2).",
      ),
    positionalPath: z
      .string()
      .min(1)
      .optional()
      .describe(
        "The element's position among its parent's children at every level from the top of the page. On web, a CSS selector from body: body > main:nth-child(2) > button:nth-child(1).",
      ),
    xpath: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Web only. The element's absolute XPath: one tag for each level from the top of the page, with its position among the siblings of the same tag where there are several, such as /html/body/main/div/button[2]. It counts only those siblings, so it still finds the element where a sibling with another tag is added or removed before it, which moves the positional path.",
      ),
    frames: z
      .array(z.string().min(1))
      .min(1)
      .optional()
      .describe(
        "Web only. For an element inside a same-origin iframe, how to find that iframe from the top of the page, the topmost document the page's scripts can reach: the iframe element's own selector, made as css is. For an iframe inside another, one for each, outermost first, each looked up in the document that holds its iframe. css, positionalPath and xpath are then looked up in the innermost iframe's document, as a recorder that supports iframes looks them up, and nowhere when an iframe isn't found. Left out for an element in the top document, where they are looked up in the document the guide plays in.",
      ),
  })
  .describe(
    "The selectors a selector-based DAP's recorder would save for the element, hashed classes and generated ids included, as its selectors have them. Each is kept only if it found the element on the page it was captured from, as a recorder checks. For an element inside an iframe, none is kept unless frames finds that iframe.",
  )
  .meta({ id: "RecordedSelectors" });
export type RecordedSelectors = z.infer<typeof RecordedSelectors>;

export const RowIndex = z
  .object({
    kind: z
      .enum(rowIndexKinds)
      .describe(
        "What the number counts. aria_rowindex: the place in the whole grid, from 1, header rows included. aria_posinset: the place in the whole list, from 1. list_index: the place in the whole list, from 0, as a virtualized list writes it (data-index on web).",
      ),
    value: z.int().min(0),
  })
  .describe(
    "The number the page writes on the row for its place in the whole list, and what it counts, so only numbers that count alike are compared.",
  )
  .meta({ id: "RowIndex" });
export type RowIndex = z.infer<typeof RowIndex>;

export const RowKey = z
  .object({
    attribute: z
      .string()
      .min(1)
      .describe(
        "Where the key came from: data-id (MUI X's data grid), data-row-key (Ant Design's table) or row-id (AG Grid) on web.",
      ),
    value: z.string().min(1),
  })
  .describe(
    "The id of the record a row shows, as the list writes it on the row. It stays with the record however the rows are sorted, numbered or added to.",
  )
  .meta({ id: "RowKey" });
export type RowKey = z.infer<typeof RowKey>;

export const Row = z
  .object({
    depth: z
      .int()
      .min(0)
      .describe(
        "How many levels up from the element its row is: 0 when the element is the row, as an inbox's email link is. Rows are compared only at the same depth.",
      ),
    place: z
      .int()
      .min(0)
      .optional()
      .describe(
        "Where the row sits among the rows on the page, from 0: among its siblings the page numbers the same way, or, where the page numbers none, among its siblings of the same kind. On a page that numbers none it is recorded only for a row in the page's flow, since a row a virtualized list has placed sits in a slot, not at its number.",
      ),
    index: RowIndex.optional(),
    key: RowKey.optional(),
    content: z
      .string()
      .regex(/^[0-9a-f]{8}$/)
      .optional()
      .describe(
        "What the row shows, as a hash, so the record can be told where the list writes no key on its rows: a card that moved is still the card with this text. A 32-bit FNV-1a hash, as 8 lowercase hex digits, each UTF-16 code unit hashed as one value, of the row's text content with all whitespace removed, lowercased and cut to its first 2,000 UTF-16 code units. A hash and never the text. Recorded only for an element that had a twin at capture, in a row with no key. Where the row of one of its twins showed the same, the hash is in twinRows too, so no row is taken for the record by it alone, and the recorded selector tells them apart.",
      ),
    parts: z
      .array(z.string().regex(/^[0-9a-f]{8}$/))
      .min(1)
      .max(8)
      .optional()
      .describe(
        "What the row's own parts show, each as a hash, so the record can still be told once one of its fields is edited: a task renamed still shows its id. A part is the text one element in the row holds itself, with all whitespace removed, lowercased, cut to its first 2,000 UTF-16 code units and hashed as content is. Only the parts no twin's row showed at capture are kept, in the page's order, with no repeats and at most 8. Where no row shows content, resolution takes the one row that shows at least half of these and more of them than any other row. Recorded only beside content. Hashes only, never the text.",
      ),
    target: z
      .string()
      .regex(/^[0-9a-f]{8}$/)
      .optional()
      .describe(
        "Where the element's own link went, as a hash, so its record can still be told once what its row shows changes: Django's Add customer goes to /admin/billing/customer/add/, whatever the row's label reads. On web, the element's href attribute up to any #, trimmed, hashed as content is. Recorded only for an element that had a twin at capture, in a row with no key, where no twin's link went there. Where no row shows content, resolution takes the one twin whose link goes there, before the row's parts. A hash and never the address.",
      ),
  })
  .describe(
    "The row of a list or grid the element sits in: where it sits on the page, the number the page writes on it, its record's key, what it shows, and where the element's own link went. Written only with one of the five, or with its depth alone where the fingerprint's twinRows says what the rows of the element's twins were. For an element that had a twin at capture, the row is the largest part of the page that holds the element and none of its twins, such as its card or its table row.",
  )
  .meta({ id: "Row" });
export type Row = z.infer<typeof Row>;

export const Signals = z
  .object({
    stableIds: z
      .array(StableId)
      .min(1)
      .optional()
      .describe("Highest weight. Every stable id the element had, best first."),
    role: z
      .string()
      .min(1)
      .optional()
      .describe(
        "High weight. ARIA role on web; mobile maps accessibility traits to the nearest ARIA role.",
      ),
    accessibleName: z
      .string()
      .min(1)
      .optional()
      .describe(
        "High weight, locale-sensitive. Computed accessible name, or accessibilityLabel / contentDescription.",
      ),
    icon: z
      .string()
      .min(1)
      .optional()
      .describe(
        "High weight. The icon of an element that shows one icon and nothing else, told by the icon itself and never by its size or colour. On web, for an inline SVG: the name it carries in data-icon (delete), or else the part after # of the sprite symbol it draws with <use> (icon-trash), or else its shape, as a 32-bit FNV-1a hash, in 8 lowercase hex digits, each UTF-16 code unit hashed as one value, of what its shapes are drawn from: for each element inside the SVG in document order, each of its d, points, cx, cy, rx, ry, x, y, x1, y1, x2, y2, r, width, height and transform attributes in the order written, as name=value; with each run of whitespace in the value made one space and the value trimmed, and the first 2,000 UTF-16 code units of the whole hashed. For an SVG image, an <img> or a background-image or mask-image a stylesheet draws: where it is a data: URI, the shape of the SVG it holds, hashed the same way from its markup; or else the file's name, or the fragment after # in a sprite's URL, without folder, query and extension, split at each run of ., _ and -, with the runs a build generates removed, joined by - and lowercased (bell.3f9a2c.svg and /icons/bell-BZ3x9a1F.svg read bell), where a sprite moved by pixels to show it follows with a space and the stylesheet's position (-20px 0px). An image that isn't an SVG is never an icon. A background or mask is read on an empty <span> inside the element, and, where the element is a button, link, menu item or tab with nothing inside it, on the element itself, either on it or on its ::before or ::after. For an icon font's empty <i>, or an empty <span> or such an element whose ::before or ::after draws a glyph, its class names with generated ones removed, sorted and joined by spaces (add icon, glyphicon glyphicon-search). For a custom element whose tag name holds a hyphen and the word icon and that renders in an open shadow root: its icon or name attribute (mdi:home, gear), or else its src read as an image, or else its tag name where the tag names the icon after -icon- (sp-icon-bell), or else the shape of the SVG in its shadow root. On mobile: the name of the image asset, SF Symbol or drawable. Two icons are the same only when these are equal. A fingerprint with neither an accessible name nor text is named by its icon: resolution compares the icon as the name too. Web capture stores it only for such an element.",
      ),
    containerChain: z
      .array(Container)
      .min(1)
      .optional()
      .describe("Medium weight. Enclosing containers, nearest first."),
    textNormalized: z
      .string()
      .min(1)
      .optional()
      .describe("Medium weight, locale-sensitive. Visible text, trimmed and case-folded."),
    classTokens: z
      .array(z.string().min(1))
      .min(1)
      .optional()
      .describe(
        "Low weight, web only. Class names with generated ones removed. CSS Modules names keep only the class name from the stylesheet: primary, not Button_primary__VIPCG.",
      ),
    routePattern: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Context filter, not scored. On web, the page's route with each part that names a record made a parameter, which may sit inside a segment (PurchaseOrders(:key)): the URL's path (/projects/:slug), where a parameter written :id(id) matches only a segment that reads as an id, a number, a record key or a generated token, as the one capture makes of /projects/8f3a9c2b does, then each query parameter stated to name the page (?page=billing), then the route in the URL's hash where the app routes there (#/settings/billing, or #settings/billing where the app writes it with no slash and something states that it is a route, without the query inside each part that &/ starts). Ends #/* where the page is routed by its path, so that whatever the hash routes to names no page. Screen name on mobile.",
      ),
    excludedRoutes: z
      .array(z.string().min(1))
      .min(1)
      .optional()
      .describe(
        "Deprecated, and ignored by resolution: written by capture versions 18 to 23, and no longer written since version 24 (ODUX-159). The template the router served the page with keeps a step off the routes it listed (routeTemplate).",
      )
      .meta({ deprecated: true }),
    routeTemplate: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Context filter, not scored. The template the app's router served the step's page with, as the router writes it: /projects/[slug] in Next.js, /projects/:slug in React Router. On a page the router says it served with another template, the step isn't looked for: Next.js serves /projects/new with /projects/new, and a page added in a later release, /projects/import, is served with its own. Parameter names don't count, nor a splat added at the end or an optional segment, so /projects/:projectSlug/* is the same template. Where a parameter may say what it matches, as in Vue Router and React Router 5, the router's list of routes says which route is the step's now: after a release makes /projects/:id into /projects/:id(\\d+) beside a new /projects/:slug, the first is the step's and the second another page. On web, capture stores it where routePattern was made from it and the snippet reads the same template back when the step is looked for.",
      ),
    routeSample: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Deprecated, and ignored by resolution: written by capture versions 19 to 23 for Vue Router and React Router 5, and no longer written since version 24 (ODUX-159). The step's path with each parameter's letters and digits masked.",
      )
      .meta({ deprecated: true }),
    statedRoute: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Context filter, not scored. The route the app's developer states on the nearest element around the step, in data-odux-route, as written: /projects/:slug. An element whose nearest stated route is another is on another page, and the step isn't looked for there: the New project form states /projects/new. Parameter names don't count, so /projects/:projectSlug is the same route. On web, capture stores it where routePattern was made from it.",
      ),
    recordedSelectors: RecordedSelectors.optional().describe(
      "Not scored. Resolution follows them only in the cases its rules name, so it never misses an element a competitor's selector finds.",
    ),
    row: Row.optional().describe(
      "Not scored. Read to tell whose record a row holds. A recorded selector isn't followed to an element in another record's row: a selector recorded on a virtualized list counts the rows on the page, so it finds whichever record sits in that slot. And among an element's twins, resolution takes the one in the row with this key, or that shows this content, or, where no row does, the one whose link goes to this target, or else the one whose row still shows most of these parts. Where no recorded selector finds anything resolution may take, the recorded CSS selector is read from the row with this key: the levels it names below the row, depth of them, looked up in that row only.",
    ),
  } satisfies Record<SignalName, z.ZodType>)
  .meta({ id: "Signals" });
export type Signals = z.infer<typeof Signals>;

export const SignalName = z.enum(signalNames).meta({ id: "SignalName" });
export type SignalName = z.infer<typeof SignalName>;

export const WeightClass = z.enum(weightClasses).meta({ id: "WeightClass" });
export type WeightClass = z.infer<typeof WeightClass>;
