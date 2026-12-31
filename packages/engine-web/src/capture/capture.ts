import {
  defaultThresholds,
  fnv1a,
  identifiedLook,
  scoreCandidates,
  scoreContenders,
  signature,
  userDataOf,
  type Candidate,
  type CandidateScore,
  type UserAttributes,
} from "@odux/engine-core";
import type { Fingerprint, Row, SignalName, Signals, StableId } from "@odux/flow-schema";
import { signalNames } from "@odux/flow-schema/values";
import { candidatesIn, domCandidateProvider } from "../candidates/candidates.ts";
import { drawnControl } from "../signals/component.ts";
import { attribute, parentOrHost, roots, topDocument } from "../dom/dom.ts";
import { localeOf } from "../dom/locale.ts";
import { readRecordedSelectors, throughWrapper } from "../candidates/recorded-selectors.ts";
import { stepRouteFor } from "../route/route.ts";
import { linkTarget, otherRowKeys, readRow, readRowAt } from "../candidates/row.ts";
import { captureVersion } from "./capture-version.ts";
import { iconOf, readSignals } from "../signals/signals.ts";

/**
 * Which version of these capture rules made a fingerprint. Capture writes it
 * on every fingerprint.
 *
 * Bump it whenever capture's output for the same element changes: a signal
 * read differently, a new signal, an id or class kept or dropped by a new
 * rule. That includes changes to readSignals, which candidates read through
 * too. A fingerprint is stored when its flow is published and compared for
 * as long as the flow lives. Without a bump, one captured under the old rules
 * stops matching the candidates read under the new ones, and nothing says
 * why. A change to how engine-core compares signals changes nothing capture
 * stores, so it needs no bump.
 *
 * The capture-version check in apps/benchmark (src/harness/captures.test.ts) fails
 * when capture's output for its pages changes and this doesn't.
 *
 * A fingerprint made by an older version is read by the rules that made it
 * (decided 27 Dec 2026). So a change to how an element on the page is read,
 * readSignals included, is written behind the fingerprint's captureVersion,
 * and the reading it replaces stays for as long as a published flow holds a
 * fingerprint of that version: a guide then plays after an engine update as
 * it did before it. Read by the newer rules instead, a guide that worked
 * breaks: version 29's fingerprints of Shoelace's article editor, read by
 * version 30's rules, lose 38 looks under the benchmark's changes, 10 of
 * them shown on another card's button with no flag. Nothing is kept for
 * versions 29 and below, which no published flow holds.
 *
 * Add a line below for each version:
 * 1. The first stamped: every signal in flow-schema's Signals, the recorded
 *    selectors included, and the page's locale.
 * 2. Remembers the step's lookalikes, as the looks of the close rivals and
 *    of the elements around it.
 * 3. Records the row of a list or grid the element sits in (row.ts): its
 *    place among the rows on the page, and the number and the record's key
 *    the page writes on it.
 * 4. No longer records the element's index among its siblings or its box.
 *    Both only ordered candidates whose scores were equal, and a tie is
 *    never resolved on its score: measured on the benchmark, leaving them
 *    out changed no look.
 * 5. Counts the step's twins, and hashes the look of an element with no
 *    accessible name with its text as the name, as engine-core's signature
 *    now does, so the looks remembered for such elements changed.
 * 6. Records the icon of an element that shows one icon and nothing else,
 *    and has no accessible name (icon.ts). The look of an element with
 *    neither a name nor text carries its icon, as engine-core's signature
 *    now does, so those looks changed, and with them which elements count
 *    as such a step's twins.
 * 7. Takes the route pattern from the template of the page's route, where
 *    the app's router states it (route-template.ts): a slug the router
 *    calls a parameter is stored as one, where the path alone kept it, and
 *    a segment the router fixes is kept, where the path alone made a
 *    number an id.
 * 8. Keeps the route in the URL's hash in the route pattern, where the hash
 *    starts `#/` or `#!/` (route.ts): a step captured on
 *    /app/#/settings/general is stored with that route, where the path
 *    alone stored /app/, which every page of the app matched. A step
 *    captured there under an earlier version holds /app/, which now
 *    matches the app's home page only, so it has to be captured again.
 * 9. For a step that has twins, records the row that holds it and none of
 *    them, such as its card or its table row, where it recorded the row a
 *    list's shape suggested: its record's key, or else a hash of what it
 *    shows, and what each twin's row shows (recordAmong below).
 * 10. Records the element's absolute XPath among the selectors a recorder
 *    would save, beside the CSS selector and the positional path
 *    (recorded-selectors.ts).
 * 11. Records the step's number among the twins its record doesn't tell
 *    from it: those whose row shows exactly what its own shows, or every
 *    twin where the rows show nothing (recordAmong below). A step captured
 *    among such twins under an earlier version has no number, and is still
 *    told from them by the place its CSS selector finds.
 * 12. For an element inside a same-origin iframe, records how to find the
 *    iframe from the page, beside the selectors a recorder would save
 *    (`frames` in recorded-selectors.ts), and no selector where the iframe
 *    can't be found by one. A step captured inside an iframe under an
 *    earlier version has no frames, and its selectors are still looked up
 *    in the page around the iframe, so it has to be captured again.
 * 13. Takes the route pattern from the route the app's developer states
 *    in a `data-odux-route` attribute (route-attribute.ts), and reads a
 *    route's template from four more routers: Next.js's app router, React
 *    Router outside framework mode, TanStack Router, and a Vue app that
 *    hydrates what a server rendered, as Nuxt's does (route-template.ts).
 *    A step captured in such an app under an earlier version holds the
 *    project's slug it was captured on, and still shows on that project
 *    only, so it has to be captured again to show on every project's.
 * 14. Tells a page from a link to a section where the hash alone can't
 *    (route.ts). A hash with no slash, as Gmail's #settings/general, is
 *    kept in the route pattern where the app's developer states it in
 *    `data-odux-route` or Backbone's router matches it. And where a router
 *    or the developer says the page is routed by its path, the pattern
 *    ends `#/*`, so the step still shows once an overlay opens under a
 *    hash that reads like a route, as a photo at /gallery#/photo/3. A step
 *    captured in such an app under an earlier version holds the path
 *    alone: it is still looked for on every page of an app that routes in
 *    a hash with no slash, and shows nothing while the overlay is open, so
 *    it has to be captured again.
 * 15. Reads the router of Larkspur's UI framework, whose launchpad names
 *    the app in a hash with no slash and then what the app routes to
 *    (route-template.ts), and keeps a record's key that sits inside a
 *    segment a parameter there: a step on a purchase order is stored as
 *    #PurchaseOrder-manage&/PurchaseOrders(:key), and a step on the app's
 *    list as #PurchaseOrder-manage. A route the developer states may hold
 *    such a parameter too (route-attribute.ts). A step captured in such an
 *    app under an earlier version holds the path alone and is looked for on
 *    every page of the launchpad, and one whose stated route mixed text into
 *    a parameter holds the record it was captured on, so either has to be
 *    captured again.
 * 16. For a step that has twins, in a row with no key, records what each
 *    part of its row shows that no twin's row shows, such as a task's id
 *    and its title (`parts`, recordAmong below), so the row is still known
 *    once one field of its record is edited. A step captured under an
 *    earlier version has no parts, and is found as before: by all of what
 *    its row shows, or else by the place its recorded selector finds.
 * 17. Counts the step's number among the twins that match it exactly,
 *    containers included, where it counted every twin: a Team card's bell
 *    is the second of the card's three icon buttons, where it was the fifth
 *    of six with the identical three in the toolbar above the card. A step
 *    captured among such twins under an earlier version is still told from
 *    them only by following its recorded selector, flagged, so it has to be
 *    captured again.
 * 18. Stores the routes the app's router serves with another page though
 *    the step's pattern matches them (`excludedRoutes`, route.ts): beside
 *    /projects/:slug, the /projects/new that Next.js sends to a New project
 *    form, whose Save is a project's Save to the scorer. A step captured
 *    under an earlier version stores none, and is still looked for on them,
 *    so it has to be captured again.
 * 19. Tells the step's page from the others its pattern matches where
 *    nothing lists the routes the router tries first (route.ts):
 *    - stores the template the app's router served the page with
 *      (`routeTemplate`), and the route stated around the step, where the
 *      pattern was made from it (`statedRoute`);
 *    - writes a parameter the id rule made as `:id(id)`, which matches only
 *      a segment that reads as an id;
 *    - keeps a parameter a router writes inside a segment, `team-:name`;
 *    - reads a component nested in an app of Larkspur's UI framework;
 *    - ends a path router's home page `#/*`;
 *    - keeps a query a developer states inside the hash.
 *    A step captured under an earlier version stores none of them, and is
 *    still looked for on the pages they keep it off, so it has to be
 *    captured again.
 * 20. Reads four more kinds of icon (icon.ts): an SVG image, by its file's
 *    name or the shape its `data:` URI draws; an SVG a stylesheet draws as
 *    a background or mask, on an empty `<span>` or on the button itself;
 *    an icon font's glyph on an empty `<span>`; and a custom element that
 *    draws its icon in its own shadow root, by the icon it names. The look
 *    of an element with neither a name nor text carries its icon, so the
 *    looks remembered for such elements changed, and with them which
 *    elements count as such a step's twins: a header's three buttons drawn
 *    with images are told apart by their icons, where they were twins. A
 *    step captured under an earlier version holds no icon for them, so it
 *    is still told from them only as a twin, and has to be captured again.
 *    In the same version:
 *    - an element with an accessible name keeps the one icon it holds
 *      apart from its signals, never scored (`labelledIcon`);
 *    - the looks remembered start with what a recorded selector would find
 *      in the step's place once it, or a row it sits in, is gone: the
 *      element at its place in the elements before and after it and each
 *      of the four levels above, and the CSS selector's next match (rivalsOf);
 *    - an element with the step's own look is remembered by its look with
 *      a stable id only it carries, such as the next row's `checkbox-4`;
 *    - what the twins' rows show (`alikeTwins.rowContent`) is kept only
 *      where a twin is counted with the step.
 *    A step captured before then shows on the element that slid into its
 *    place, flagged, where it now shows nothing.
 * 21. A step with twins whose own link no twin's shares keeps where it went
 *    (`signals.row.target`), and the rows that read alike keep what they
 *    showed that no other twin's row did (`alikeTwins.rowParts`), so the
 *    step's record is still told once one of its fields is edited. And the
 *    32 looks remembered closest by score come on top of what slides into
 *    the step's place, not after it, so a flow holds up to 43. A step
 *    captured before then is shown flagged after such an edit, where it is
 *    now shown with no flag, and forgets up to 11 of its closest looks.
 * 22. A step among rows that read exactly alike keeps the order of the
 *    rows around them (`alikeTwins.rowOrder`), so the step's row is told
 *    from its double once one has moved past the other. A step captured
 *    before then is taken by its number there, which points at the double,
 *    flagged.
 * 23. Records no number and no order among twins nothing tells apart
 *    (`alikeTwins` is no longer written, ODUX-158). Rows that show exactly
 *    the same thing, and identical buttons in no rows, are told apart by
 *    the recorded selector, as a selector-based DAP tells them, since real
 *    lists rarely show the same row twice. What such a row shows is kept as
 *    the step's and among its twins' rows both, so no row is taken for the
 *    step's record by it alone. A step captured under an earlier version
 *    keeps the field, and resolving ignores it.
 * 24. Stores neither the routes the router tries first (`excludedRoutes`)
 *    nor the step's path masked for the router to resolve (`routeSample`,
 *    ODUX-159). The template read back when the step is looked for tells
 *    the step's page from the others its pattern matches. A step captured
 *    under an earlier version keeps both fields, and resolving ignores
 *    them.
 * 25. Stores no counter id of Larkspur's UI framework (`__button0`,
 *    `__xmlview1--page`) or of MUI X Tree View up to v8
 *    (`mui-tree-view-1-grid`) among the stable ids (entropy.ts in
 *    engine-core), since a control or tree created before the step's takes
 *    its number. A step captured under an earlier version keeps the id, and
 *    scoring leaves it out (scorer.ts in engine-core), so the step is
 *    found as one captured today.
 * 26. Given the author's attributes, records where their data sits in the
 *    step's name and text (`userData`), or that the whole name is the
 *    initials of their name, so an account menu named after whoever is
 *    signed in is compared with the viewer's own data too, once the
 *    author says every user sees their own there (ODUX-70).
 *    Captured with no attributes, a fingerprint is as it was. A step
 *    captured under an earlier version holds the author's data as written,
 *    so it is found for the author and shown flagged for everyone else.
 * 27. For a step with no twins in a row its list keys, records the keys of
 *    the other rows of the list (`listRows`, ODUX-132), so a row with a key
 *    nobody saw, as on another customer's grid, is followed into, flagged.
 *    A step captured under an earlier version has none, and takes any
 *    other key for another record's, as it did.
 * 28. Remembers what the recorded CSS selector, read through a wrapper a
 *    release added, would find in the step's place once it is gone: the
 *    first element other than the step that each reading matches
 *    (slideIns). The engine follows the selector read so where a release
 *    wrapped the step and the selector as recorded finds nothing (ODUX-165).
 *    A step captured under an earlier version hasn't remembered them, so
 *    once it is removed, a reading can lead to such an element, shown
 *    flagged where it shows nothing for a step captured now.
 * 29. Reads no router of Larkspur's UI framework (a codename), for reasons
 *    that are legal, not technical: versions 15 to 28 read it. A step
 *    captured in its launchpad has the page's path alone for its route,
 *    unless the developer states one with `data-odux-route`
 *    (route-attribute.ts), so it is looked for on every page of the
 *    launchpad. A step captured there under an earlier version keeps the
 *    pattern the read made, and is still found on its own pages only: the
 *    page's route still carries the hash (routeOf in route.ts), and a
 *    template nothing reads counts for nothing (onRoute in engine-core).
 * 30. Reads a web component with no role of its own as the one control it
 *    draws in its open shadow root (drawnControl in component.ts): the
 *    control's role, its name where the component has none, and its icon
 *    where the component's own content holds none. Shoelace's
 *    `<sl-icon-button label="Settings">` is a button named Settings with a
 *    gear, where it had no role, name or icon, and the control itself is
 *    no candidate. So such a step's look changed, and with it which
 *    elements count as its twins and its row: the same button on each card
 *    is told apart by its card, and the `<div>` round a button is no twin
 *    of it. A step captured under an earlier version is still found where
 *    it was, flagged where it was flagged. But the looks it remembered were
 *    read with no role on any component, so they no longer match one: once
 *    the step is removed, the component that slides into its place is
 *    followed to, flagged, where a step captured now shows nothing. Such a
 *    step has to be captured again.
 *
 * The number itself is in capture-version.ts, which the snippet reads
 * without loading capture.
 */
export { captureVersion };

/** What capture is told beside the element. */
export interface CaptureOptions {
  /**
   * The author's own attributes, as the host app passes them for the
   * signed-in user (UserAttributes in engine-core). Where their values sit
   * in the step's name or text, capture records where (`userData`), and
   * resolving compares the viewer's in their place too.
   *
   * Whether every user sees their own data there is the author's to say,
   * never the engine's. An account menu that reads Dana Whitfield for its
   * author reads Kofi Mensah for Kofi, but Dana's row in a members list,
   * a task assigned to her and her avatar among a document's
   * collaborators read Dana Whitfield for everyone. Where the fingerprint
   * has `userData`, the picker asks the author, and keeps it only on a Yes.
   *
   * A guess from the page can't tell them apart. A build of 20 Nov 2026
   * recorded the data on any control that opens a menu or a popup, or sits
   * in the page's header. It showed a step on Dana's task on Kofi's own
   * task, with no flag, on another customer's task list, and flagged it
   * where master finds it once Kofi had a task of his own. A collaborators'
   * avatar alone in the header reads like an account control either way.
   * The tests in capture.test.ts keep each page, as the author answers it.
   */
  readonly user?: UserAttributes | undefined;
}

/**
 * The fingerprint of an element a PM picked: what the step will look for.
 *
 * Every signal is read through readSignals, as candidates read theirs, so a
 * fingerprint and a candidate compare like for like. Capture adds eleven
 * things of its own:
 * - The version of these rules, captureVersion above.
 * - The route becomes a pattern, so what names a record in the path doesn't
 *   tie the step to that record: /projects/8f3a9c2b/settings becomes
 *   /projects/:id(id)/settings, and /projects/acme-website/settings becomes
 *   /projects/:slug/settings where the app's router says the slug is a
 *   parameter, or its developer states the route in `data-odux-route`.
 *   The pattern keeps the route in the URL's hash, where the hash starts
 *   `#/` or something states that it is a route, and leaves out the
 *   query but for a parameter the developer states (routePatternFor).
 *   Beside it, the template the app's router served the page with
 *   (routeTemplate) and the route stated around the element (statedRoute),
 *   each compared with the page's when the step is looked for (onRoute in
 *   engine-core).
 * - A stable id is kept only when no other element on the page has it.
 *   Radios in a group share their name, and every submit button in a Rails
 *   app is name="commit", so neither name identifies one element.
 * - The icon is kept only for an element with no accessible name, which
 *   the icon then names (engine-core's scorer). MUI's Go to next page is a
 *   chevron with an `aria-label`: its name tells it from Go to previous
 *   page, and nothing is lost when a redesign redraws the chevron. A
 *   candidate keeps its icon whatever it is called, so a button that is
 *   given an `aria-label` after capture still matches by its icon.
 * - For an element that has a name, the one icon it holds, kept apart from
 *   its signals and never scored (labelledIcon). While the best candidate
 *   still holds it, a rival that holds another icon isn't counted as the
 *   runner-up, so a control reworded until its name comes close to the
 *   step's is still told from it.
 * - The page's locale, for a caller that tells resolve the language of the
 *   page it searches: text is then compared only on a page in the same
 *   language. The snippet tells it none (anchor.ts has why).
 * - The selectors a competitor's recorder would save, and for an element
 *   inside an iframe, how to find the iframe. A candidate never has them,
 *   because the scorer never compares them (recorded-selectors.ts).
 * - The step's lookalikes, as short hashes of their look, which resolving
 *   never takes for the step (rivalsOf below).
 * - How many twins the step has: lookalikes no look can tell from it, so
 *   resolving never takes a candidate for the step on its score alone.
 * - For a step with twins, the record it belongs to and the records its
 *   twins belong to, so resolving takes the twin in the step's own row,
 *   wherever the row moved and after one of its fields is edited, and
 *   never one in a twin's (recordAmong below).
 * - For a step with no twins in a row its list keys, the keys of the other
 *   rows of that list, so resolving tells a row it never saw from another
 *   record's (listRowsOf below).
 * - Given the author's attributes, where their data sits in the name and
 *   text, so an account menu that reads Dana Kim for its author matches
 *   Kofi Mensah's on Kofi's page, once the author says every user sees
 *   their own data there (CaptureOptions above, userDataOf in engine-core).
 *
 * The result is plain data, read once, ready to store.
 */
export function captureFingerprint(element: Element, options: CaptureOptions = {}): Fingerprint {
  const document = element.ownerDocument;
  const route = stepRouteFor(element);
  const read = readSignals(element, { route: route?.routePattern });
  const signals: Signals = {};
  for (const name of signalNames) copy(signals, read, name);
  // Each only where it made the pattern: a template the snippet reads
  // back, and the route stated around the step (stepRouteFor). A
  // candidate reads both of its page, so the copies above are dropped.
  delete signals.routeTemplate;
  delete signals.statedRoute;
  if (route?.routeTemplate !== undefined) signals.routeTemplate = route.routeTemplate;
  if (route?.statedRoute !== undefined) signals.statedRoute = route.statedRoute;
  const ids = signals.stableIds?.filter((id) => identifies(element, id));
  if (ids?.length) signals.stableIds = ids;
  else delete signals.stableIds;
  // A named element is told by its name, and its icon is kept apart, never
  // scored (labelledIcon).
  const labelled =
    signals.accessibleName !== undefined ? iconOf(element, drawnControl(element)) : undefined;
  if (signals.accessibleName !== undefined) delete signals.icon;
  const row = readRow(element);
  if (row) signals.row = row;
  const selectors = readRecordedSelectors(element);
  if (selectors) signals.recordedSelectors = selectors;
  const locale = localeOf(document);
  const fingerprint: Fingerprint = { captureVersion, signals };
  const { lookalikes, twins } = rivalsOf(element, fingerprint);
  if (lookalikes.length > 0) fingerprint.lookalikes = lookalikes;
  if (twins.length > 0) {
    fingerprint.twins = twins.length;
    const { row: among, twinRows } = recordAmong(element, twins);
    if (among) signals.row = among;
    if (twinRows.length > 0) fingerprint.twinRows = twinRows;
  } else if (signals.row?.key !== undefined) {
    const listRows = listRowsOf(element, signals.row.depth);
    if (listRows.length > 0) fingerprint.listRows = listRows;
  }
  const userData = options.user ? userDataOf(signals, options.user) : undefined;
  if (userData) fingerprint.userData = userData;
  if (locale !== undefined) fingerprint.locale = locale;
  if (labelled !== undefined) fingerprint.labelledIcon = labelled;
  return fingerprint;
}

/** A candidate scoring at least this share of the step's own score is remembered. */
const closeShare = 0.5;

/** Every element under the step's ancestor this many levels up is remembered. */
const levelsAround = 4;

/**
 * At most this many looks are remembered by score, on top of the up to
 * thirteen of what slides into the step's place (slideIns), so a flow holds
 * up to 45. Taken out of the 32, as they were when ODUX-114 added them, the
 * slid-in looks cost 97 of the 175 steps captured for the benchmark up to
 * eleven of their closest lookalikes (ODUX-156). A look is eight hex digits,
 * so the thirteen add about 140 bytes to a step, and nothing to the snippet.
 */
const lookalikeLimit = 32;

/**
 * The looks of the elements a step's element could later be confused with:
 * what a recorded selector would find in its place once it is gone
 * (slideIns below), and then the 32 most similar: each candidate on the
 * page scoring at least half the step's own score, as the Status column
 * header does against shadcn's Status filter, and each element within four
 * levels of the step, as Import invoices is beside Export invoices. Once
 * Export is removed, Import may slide into its slot, where a selector finds
 * it. Looks equal to the step's own are left out, since a look can't tell
 * identical rows apart, and the recorded position does. An element with the
 * step's look that a stable id only it carries tells apart is remembered by
 * its look and that id (identifiedLook in engine-core).
 *
 * Those are counted instead, as the step's twins: every other element that
 * has the step's own look and scores within the margin of it. Semantic UI's
 * inbox has an Approve on Elliot's card and an identical one on Jenny's, so
 * Jenny's has one twin. Were Jenny's removed, Elliot's would be alone on the
 * page and match the fingerprint exactly, and only the count says that the
 * score can't tell whose it is (resolve in engine-core). An element with the
 * step's look that scores further off isn't one: where the step is a Save
 * that carries a test id, the Save beside it falls short by the id, and
 * can't be taken for it.
 *
 * Elements of equal score keep their order on the page, never their boxes,
 * so the same page captures the same looks on any machine.
 *
 * Starting values: half the score, four levels and 32 looks. The M2
 * benchmark measures them. The margin is engine-core's default.
 *
 * A twin in other containers counts too: a team page's toolbar has the
 * same three icon buttons as the Team card below it, and against the
 * card's bell the toolbar's score 0.90, since they sit in main alone and
 * the card's in the Team region too. They are still twins, so the bell is
 * never taken on its score.
 */
function rivalsOf(
  element: Element,
  fingerprint: Fingerprint,
): {
  lookalikes: string[];
  twins: Element[];
} {
  const page = Array.from(domCandidateProvider(topDocument(element.ownerDocument)).candidates());
  const order = new Map(page.map(({ handle }, index) => [handle, index]));
  let around = element;
  for (let level = 0; level < levelsAround; level++) around = parentOrHost(around) ?? around;
  // The step scores 1 against its own fingerprint, the most any candidate
  // can, so these are the candidates within half of it.
  const close = scoreContenders(fingerprint, page, closeShare);
  const scores = [...close, ...scoreCandidates(fingerprint, candidatesIn(around))].sort((a, b) => {
    const place = (order.get(a.candidate.handle) ?? 0) - (order.get(b.candidate.handle) ?? 0);
    return b.total - a.total || place;
  });
  const own = signature(fingerprint.signals);
  const looks = new Set<string>();
  // An element with the step's own look is remembered by its look and a
  // stable id only it carries. MUI's grid writes name="select_row" on
  // every row's checkbox, the step's too, and that names none of them.
  let carriers: Map<string, number> | undefined;
  const onlyOne = ({ attribute, value }: StableId) => {
    if (!carriers) {
      carriers = new Map();
      for (const { signals } of page) {
        for (const id of signals.stableIds ?? []) {
          const key = `${id.attribute}=${id.value}`;
          carriers.set(key, (carriers.get(key) ?? 0) + 1);
        }
      }
    }
    return carriers.get(`${attribute}=${value}`) === 1;
  };
  const remember = (candidate: Candidate<Element>) => {
    if (candidate.handle === element) return;
    const look = signature(candidate.signals);
    if (look !== own) looks.add(look);
    else {
      for (const id of candidate.signals.stableIds ?? []) {
        if (onlyOne(id)) looks.add(identifiedLook(look, id));
      }
    }
  };
  // What a recorded selector would find in the step's place first, then
  // the rest by score.
  const candidateOf = new Map(page.map((candidate) => [candidate.handle, candidate]));
  for (const slid of slideIns(element, fingerprint.signals.recordedSelectors?.css)) {
    const candidate = candidateOf.get(slid);
    if (candidate) remember(candidate);
  }
  const limit = looks.size + lookalikeLimit;
  for (const { candidate } of scores) {
    if (looks.size >= limit) break;
    remember(candidate);
  }
  // The step scores 1, so a rival is one it doesn't lead by the margin.
  // Counted among the close candidates, which hold each element once.
  const rival = ({ candidate, total }: CandidateScore<Element>) =>
    candidate.handle !== element &&
    1 - total < defaultThresholds.margin &&
    signature(candidate.signals) === own;
  // Nearest the step first, and of two as near, the one after it: remove a
  // row, and the one below slides into its slot.
  const at = order.get(element) ?? 0;
  const apart = (twin: Element) => {
    const by = (order.get(twin) ?? 0) - at;
    return by > 0 ? 2 * by - 1 : -2 * by;
  };
  const rivals = close.filter(rival);
  const twins = rivals.map(({ candidate }) => candidate.handle);
  return {
    lookalikes: Array.from(looks),
    twins: twins.sort((a, b) => apart(a) - apart(b)),
  };
}

/**
 * The elements a recorded selector would find in the step's place once the
 * step, or a row it sits in, is gone, or once a row is added before it:
 * - At the step's place in the element before and after the step, and in
 *   the ones before and after each of the four levels above it. Remove the
 *   step, and the next slides into the slot its CSS selector and nth-child
 *   path count. On shadcn's inbox of 120 emails, Lars Andersen's below
 *   Sofia Brown's is no closer to it than thirty others, so by score alone
 *   it wasn't among the 32 looks, and with Sofia's deleted the step showed
 *   on Lars's, flagged (ODUX-114). Remove a row of Flowbite's users table,
 *   and the next row's checkbox slides into the slot of the step's, three
 *   levels down in the row.
 * - The next element the recorded CSS selector matches, which it finds once
 *   the step is gone. MUI's grid draws the header's Select all rows and
 *   each row's Select row from one component with the same classes, so
 *   the header's selector matches every row's too. Remove the header's,
 *   and it finds the first row's.
 * - The first element other than the step that each reading of the CSS
 *   selector through a wrapper matches (throughWrapper in
 *   recorded-selectors.ts), which the engine follows where the selector as
 *   recorded finds nothing (ODUX-165). Django's search button is
 *   `input:nth-child(3)`, read through a wrapper as `:nth-child(3) >
 *   input:only-child`. Where a form below puts each field's input in a
 *   div of its own, that reading matches the third field's, and once the
 *   search button is removed, finds it.
 *
 * At most thirteen, and fewer where they are the same element or not there.
 */
function slideIns(element: Element, css: string | undefined): Element[] {
  const found: Element[] = [];
  const path: number[] = [];
  let node = element;
  for (let level = 0; level <= levelsAround; level++) {
    for (const sibling of [node.previousElementSibling, node.nextElementSibling]) {
      const counterpart = sibling && atPath(sibling, path);
      if (counterpart) found.push(counterpart);
    }
    const parent = node.parentElement;
    if (!parent) break;
    path.unshift(Array.prototype.indexOf.call(parent.children, node));
    node = parent;
  }
  for (const selector of css ? [css, ...throughWrapper(css)] : []) {
    const next = nextMatch(element, selector);
    if (next) found.push(next);
  }
  return found;
}

/** The element at a path of child positions below another, if there is one. */
function atPath(from: Element, path: readonly number[]): Element | undefined {
  let node: Element | undefined = from;
  for (const at of path) node = node?.children[at];
  return node;
}

/** The first element other than the step that a CSS selector matches. */
function nextMatch(element: Element, css: string): Element | undefined {
  try {
    for (const match of Array.from(element.ownerDocument.querySelectorAll(css))) {
      if (match !== element) return match;
    }
  } catch {
    // A selector capture wrote parses; one that doesn't finds nothing.
  }
  return undefined;
}

/** At most this many of the twins' rows, or of the other rows of a step's list, are remembered. */
const twinRowLimit = 32;

/**
 * The keys of the other rows of the list a step with no twins sits in, as
 * hashes, nearest first, up to 32, where its row has a key (otherRowKeys
 * in row.ts). A grid of invoices keys each row with its record's id, and
 * names each row's menu after its invoice, so INV-252's menu has no twin.
 * Given another customer's invoices, no menu has its name, and no row a
 * key capture saw: each is a record the author never saw, and the
 * selector recorded on INV-252's row is followed to the one in its place,
 * flagged, as a selector-based DAP shows its guide there. On the author's
 * own invoices, a row with a key capture saw is another record's, and the
 * step is never shown on it (resolve in engine-core, ODUX-132).
 *
 * A key is a customer's record id, so only its hash goes into the flow,
 * as for the twins' rows (recordAmong below). Nearest first, so a long
 * list keeps the rows likeliest to slide into the step's slot.
 */
function listRowsOf(element: Element, depth: number): string[] {
  const keys = new Set(otherRowKeys(element, depth).map((key) => fnv1a(key)));
  return Array.from(keys).slice(0, twinRowLimit);
}

/**
 * The record a step with twins belongs to: the row that holds the step and
 * none of its twins, and what the twins' own rows show.
 *
 * A twin looks exactly like the step, so only where each sits says which is
 * which. The row is the largest part of the page that holds the step and no
 * twin: for Approve on Jenny's card, the card, three levels up, since the
 * list of cards above it holds Elliot's Approve too. For Select row on
 * record 3 of a grid, the grid's row. It is read at that level, where the
 * shape of a list alone (readRow) would take Approve and Decline, two
 * `<div>`s side by side, for a list of two.
 *
 * The record is known by the key the page writes on that row, such as MUI's
 * `data-id`, never one on the step itself, which names the control. With no
 * key it is known by what the row shows, as a hash (rowContent), and by
 * what each of its parts shows that no twin's row shows, so a task renamed
 * is still known by its id (ownParts below). The twins'
 * rows are remembered the same way, by a hash of each one's key or of what
 * it shows, nearest first, up to 32. Resolving then takes the twin in the
 * step's own row, wherever the row moved, and never one in a row that was a
 * twin's. A row that is neither is one nobody saw at capture, such as
 * another customer's, and there the recorded selector's place decides
 * (resolve in engine-core).
 *
 * Where a twin's row shows exactly what the step's does and the rows have
 * no key, both rows hold the step's record as far as anything can tell, and
 * the recorded selector picks between them, as a selector-based DAP does
 * (amongTwins in engine-core). Real lists don't show the same record twice,
 * so no more is recorded for it (ODUX-158).
 *
 * Where the row has no key and the step is a link no twin's link shares,
 * the row keeps where it went (`target`): Django's Add customer goes to
 * `/admin/billing/customer/add/`, and each model's Add elsewhere, so the
 * record is still told once its label is renamed or taken away.
 *
 * No row comes back when it says nothing to go by, and the step keeps the
 * row readRow found, if any.
 */
function recordAmong(
  element: Element,
  twins: readonly Element[],
): {
  row?: Row;
  twinRows: string[];
} {
  const depth = levelApart(element, twins);
  const read = readRowAt(element, depth);
  if (!read) return { twinRows: [] };
  const { place, index, key, content } = read;
  const row: Row = { depth };
  if (place !== undefined) row.place = place;
  if (index !== undefined) row.index = index;
  const twinRows = new Set<string>();
  if (key === undefined || depth === 0) {
    const target = linkTarget(element);
    if (target !== undefined && twins.every((twin) => linkTarget(twin) !== target)) {
      row.target = target;
    }
  }
  if (key !== undefined && depth > 0) {
    row.key = key;
    // The keys the twins' rows had, so a key nobody had at capture reads as
    // a record the author never saw, not as another record of theirs.
    for (const twin of twins) {
      const other = readRowAt(twin, depth)?.key;
      if (other?.attribute === key.attribute && other.value !== key.value) {
        if (twinRows.size < twinRowLimit) twinRows.add(fnv1a(other.value));
      }
    }
  } else if (content !== undefined) {
    // Nearest first, so the rows remembered are the ones likeliest to slide
    // into the step's slot. A twin's row that shows what the step's own does
    // is remembered too, so that what the step's row showed is never taken
    // for its record alone: edit the step's row, and its double would be the
    // one row left showing it. Such rows are left to the recorded selector,
    // as in a selector-based DAP (ODUX-158).
    row.content = content;
    for (const twin of twins) {
      const other = readRowAt(twin, depth)?.content;
      if (other !== undefined && twinRows.size < twinRowLimit) twinRows.add(other);
    }
    const parts = ownParts(read.parts, twins, depth);
    if (parts) row.parts = parts;
  }
  const says = Object.keys(row).length > 1 || twinRows.size > 0;
  return { ...(says ? { row } : {}), twinRows: Array.from(twinRows) };
}

/** At most this many of a row's parts are kept. */
const partLimit = 8;

/**
 * The parts of the step's row that no twin's row shows, in the page's
 * order, at most eight, or undefined where none is left (rowParts in
 * row.ts). Task 4113's row on shadcn's tasks table shows TASK-4113,
 * Documentation, its title, Backlog, Low and Open menu, and other tasks
 * show all but the id and the title. Those two are kept, and resolving
 * takes the row that still shows at least one of them where no row shows
 * all of what task 4113's did (editedRecord in engine-core's row.ts).
 *
 * A part every task shares says nothing of whose record a row holds, and a
 * flow carries no more of a customer's data than tells the record. Eight
 * is a starting value: no step's row on the benchmark keeps more than four.
 */
function ownParts(
  parts: readonly string[] | undefined,
  twins: readonly Element[],
  depth: number,
): [string, ...string[]] | undefined {
  if (parts === undefined) return undefined;
  const shared = new Set<string>();
  for (const twin of twins) {
    for (const part of readRowAt(twin, depth)?.parts ?? []) shared.add(part);
  }
  const [first, ...rest] = parts.filter((part) => !shared.has(part)).slice(0, partLimit);
  return first === undefined ? undefined : [first, ...rest];
}

/**
 * How many levels above the element the largest part of the page that holds
 * it and none of its twins is: one below the nearest ancestor it shares
 * with a twin. 0 when a twin sits right beside it, or inside it.
 */
function levelApart(element: Element, twins: readonly Element[]): number {
  const above = new Map<Element, number>();
  for (let node: Element | null = element; node; node = parentOrHost(node)) {
    above.set(node, above.size);
  }
  let shared = above.size;
  for (const twin of twins) {
    for (let node: Element | null = twin; node; node = parentOrHost(node)) {
      const at = above.get(node);
      if (at === undefined) continue;
      shared = Math.min(shared, at);
      break;
    }
  }
  return Math.max(shared - 1, 0);
}

/** Copies one signal from `from` to `to`, unless it's missing. */
function copy<Name extends SignalName>(to: Signals, from: Signals, name: Name): void {
  const value = from[name];
  if (value !== undefined) to[name] = value;
}

/**
 * Whether the id belongs to this element alone, anywhere on the page: in any
 * open shadow root or same-origin iframe. An id that's unique inside each of
 * a design system's shadow roots is shared by every instance of the
 * component.
 */
function identifies(element: Element, { attribute: name, value }: StableId): boolean {
  for (const root of roots(topDocument(element.ownerDocument))) {
    for (const other of Array.from(root.querySelectorAll(`[${name}]`))) {
      if (other !== element && attribute(other, name) === value) return false;
    }
  }
  return true;
}
