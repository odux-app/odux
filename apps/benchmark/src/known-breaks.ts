import type { Product } from "./results.ts";
import type { ShownList } from "./shown.ts";

/**
 * Every step where a baseline finds the right element and the engine
 * doesn't, as `pnpm bench` finds them with its default seed, each with the
 * tickets that fix it. Each is a bug: wherever a selector-based DAP shows a
 * guide on the right element, ours must show it too. `pnpm bench:explain`
 * shows why the engine abstains on one.
 *
 * Since follow and flag (ODUX-73, ODUX-102), a step the engine can't resolve
 * on its score still shows wherever one of its recorded selectors finds it,
 * flagged, so it isn't a break: the CSS selector, or, where a redesign or a
 * rebuild changed the classes it was recorded by, the positional path or
 * the XPath. What's left is off the step's route, where nothing is followed.
 *
 * The parity check in parity.test.ts fails CI on any difference from this
 * list: a break that isn't here, and one that is here but no longer breaks.
 * So a change to the engine can only shrink it, and the PR that fixes a
 * break takes it off. A new fixture or mutation that turns up a break adds
 * it here with the ticket that will fix it, placed above every ticket that
 * changes none of the main goal's three counts, since a parity break is
 * never left without a fix.
 *
 * Keys are `fixture · mutation · step`, as `pnpm bench` prints them. Under
 * a mutation that changes one step at a time, the change follows the
 * mutation in brackets: `invoices · relabel (export: Export invoices →
 * Download invoices) · export`. Under another-page it is the URL the app
 * was opened at.
 */
export type KnownBreaks = BreakLists<FixedBy>;

/** Parity breaks by what the engine did instead, each with what fixes it. */
export interface BreakLists<Fix> {
  /** Breaks where the engine finds nothing. */
  readonly findsNothing: Readonly<Record<string, Fix>>;
  /**
   * Breaks where the engine points at another element, which is worse: the
   * guide shows on the wrong control. One that moves between the two lists
   * fails the check, so it can't get worse unnoticed.
   */
  readonly pointsElsewhere: Readonly<Record<string, Fix>>;
}

/**
 * Every step a real product shows on the right element and the engine
 * doesn't, where no baseline finds it either, by product, each with the
 * tickets that fix it. One a baseline finds too is a parity break, and one
 * the engine misses on a page nobody changed is in the lists below: each is
 * on one list only.
 *
 * A real product runs on request, with its own server (src/products), so
 * `pnpm bench --with usertour` checks this list and CI doesn't.
 */
export type KnownProductBreaks = Readonly<Record<Product, Readonly<Record<string, FixedBy>>>>;

/** The tickets that fix a break. Where there are several, all of them must land. */
export type FixedBy = readonly [Ticket, ...Ticket[]];

export type Ticket = `ODUX-${number}`;

export const knownBreaks: KnownBreaks = {
  findsNothing: {
    // The 17 that were here first were each a label reworded and the step
    // wrapped in one release (wrap-relabel, ODUX-51), and show, flagged, since
    // the CSS selector is read through the wrapper (ODUX-165). The 2 after
    // them were Ant Design's member name, once its record is edited and the
    // list moves it to the end, where Cypress's selector starts from the
    // row's key. They show, flagged, since the CSS selector is read from the
    // row with the step's record key (ODUX-173).
    //
    // These 9 are from the first run of Shoelace's article editor, a page
    // of web components the engine was never tuned on (ODUX-215, 12 Dec
    // 2026). Each card there has a Settings icon button and a Preview
    // button. A web component draws its real <button> inside its shadow
    // root, so its own element, the step, has no role, and the icon
    // button's name is an attribute of Shoelace's own, `label`. Capture
    // reads nothing of Settings but the side column it sits in, and takes
    // the <div> around Preview, which reads Preview too, for its twin.
    // Once a release moves part of the card into a shadow root, Settings
    // is too weak to show and its selectors no longer reach it, and
    // Preview is one of several that read the same. Playwright's locator
    // finds each by its card's title.
    "shoelace-articles · shadow-dom (save: in a shadow root, and each like it) · card-preview": [
      "ODUX-229",
    ],
    "shoelace-articles · shadow-dom (save: in a shadow root with its siblings, and each like it) · card-preview":
      ["ODUX-229"],
    "shoelace-articles · shadow-dom (card-settings: in a shadow root, and each like it) · card-settings":
      ["ODUX-229"],
    "shoelace-articles · shadow-dom (card-settings: an ancestor 2 up in a shadow root, and each like it) · card-settings":
      ["ODUX-229"],
    "shoelace-articles · shadow-dom (card-settings: an ancestor 2 up in a shadow root, and each like it) · card-preview":
      ["ODUX-229"],
    "shoelace-articles · shadow-dom (card-preview: in a shadow root, and each like it) · card-preview":
      ["ODUX-229"],
    "shoelace-articles · shadow-dom (card-preview: an ancestor 3 up in a shadow root, and each like it) · card-settings":
      ["ODUX-229"],
    "shoelace-articles · shadow-dom (card-preview: an ancestor 3 up in a shadow root, and each like it) · card-preview":
      ["ODUX-229"],
    "shoelace-articles · shadow-dom (card-preview: in a shadow root with its siblings, and each like it) · card-preview":
      ["ODUX-229"],
  },
  pointsElsewhere: {
    // The 2 that were here first were Ant Design's Delete on every row, a
    // link with no href or name, once a release wraps a level above it on
    // every row, or moves one into a shadow root. The engine showed the
    // Space item around the link, which reads Delete too, taken for a twin
    // by its record, with no flag, where Playwright's locator found the
    // link. A remembered lookalike is no twin since ODUX-174, so they show
    // the link.
    //
    // These 7 are the Settings icon button on Shoelace's cards (above),
    // once its card moves. Its score is too weak to show it, so the engine
    // follows the recorded CSS selector, which names the card by its place,
    // to another card's Settings, flagged. Playwright's locator names the
    // card by its title and finds the step's own.
    "shoelace-articles · change-record (card-settings: the record above removed) · card-settings": [
      "ODUX-229",
    ],
    "shoelace-articles · change-record (card-settings: a new record at the top) · card-settings": [
      "ODUX-229",
    ],
    "shoelace-articles · change-record (card-settings: the record moved to the end) · card-settings":
      ["ODUX-229"],
    "shoelace-articles · change-record (card-settings: the record moved to the top) · card-settings":
      ["ODUX-229"],
    "shoelace-articles · change-record (card-settings: the record swapped with the one below) · card-settings":
      ["ODUX-229"],
    "shoelace-articles · change-record (card-settings: the first record moved to the end) · card-settings":
      ["ODUX-229"],
    "shoelace-articles · change-record (card-settings: the record edited and moved to the end) · card-settings":
      ["ODUX-229"],
  },
};

/**
 * Every step where a baseline finds the right element and the engine
 * doesn't on a fixture's `-unstated` version: an app that serves a page
 * under each workspace's name, whose router leaves nothing to read, run
 * with no route stated, as for a customer who installed the snippet and
 * did nothing else (ODUX-98). Capture never guesses a parameter, so a step
 * captured on /fernhill/admin/users is looked for on Fernhill's page only,
 * and Harbourline's shows nothing. Each baseline ignores the URL, so it
 * stands in for a competitor's guide whose author wrote a URL rule that
 * matches every workspace's users page.
 *
 * Kept apart from knownBreaks, so the launch doesn't wait on them (agreed
 * 26 Nov 2026). One attribute fixes each today: the same fixture with its
 * developer's `data-odux-route` shows every step on the other workspace's
 * page. The fix that needs no developer is the author marking the name at
 * pick time, extension work in M5, which has no ticket before the
 * discovery gate. So each entry names that attribute, not a ticket. The
 * parity check holds this list to the `-unstated` rows as it holds
 * knownBreaks to the rest: any difference fails CI, so it only shrinks.
 */
export const unstatedBreaks: BreakLists<StatedRoute> = {
  findsNothing: {
    "angular-material-users-unstated · another-project · nav-dashboard": "data-odux-route",
    "angular-material-users-unstated · another-project · nav-users": "data-odux-route",
    "angular-material-users-unstated · another-project · nav-settings": "data-odux-route",
    "angular-material-users-unstated · another-project · filter": "data-odux-route",
    "angular-material-users-unstated · another-project · select-all": "data-odux-route",
    "angular-material-users-unstated · another-project · sort-name": "data-odux-route",
    "angular-material-users-unstated · another-project · sort-progress": "data-odux-route",
    "angular-material-users-unstated · another-project · select-row": "data-odux-route",
    "angular-material-users-unstated · another-project · row-actions": "data-odux-route",
    "angular-material-users-unstated · another-project · page-size": "data-odux-route",
    "angular-material-users-unstated · another-project · next-page": "data-odux-route",
  },
  pointsElsewhere: {},
};

/** What fixes a break on a fixture's `-unstated` version: the route its developer states. */
export type StatedRoute = "data-odux-route";

export const knownProductBreaks: KnownProductBreaks = {
  usertour: {},
};

/**
 * Every step the engine misses while its element is still on the page and
 * no baseline finds it either, each with the tickets that fix it. Showing
 * nothing is a miss, and so is showing another element, flagged or not.
 *
 * No selector-based DAP shows these guides on the right element, so none
 * breaks parity, and the parity check doesn't see them. They are bugs all
 * the same, by the main goal's second count: where a selector fails on an
 * element that is still on the page, ours finds it too. No recorded selector finds the element as
 * recorded, so following one so never fixes a miss. Each needs better
 * evidence, or a selector read so a release breaks it less often, as the
 * CSS selector is read through a wrapper a release added (ODUX-165).
 *
 * Like the list of breaks, this one only shrinks: the check in
 * parity.test.ts fails CI on a miss that isn't here, on one listed under
 * another outcome, and on one here that no longer misses (miss.ts). A new
 * fixture or mutation that turns up a miss adds it here with the ticket
 * that will fix it, placed as a parity break's is.
 *
 * Keys are `fixture · mutation · step`, as for the breaks.
 */
export interface KnownMisses {
  /** Misses where the engine shows nothing. */
  readonly findsNothing: Readonly<Record<string, FixedBy>>;
  /**
   * Misses where the engine points at another element only by following
   * what capture recorded, flagged for the author to confirm. The guide
   * shows on the wrong control, which is worse than nothing, but the author
   * is told.
   */
  readonly pointsElsewhereFlagged: Readonly<Record<string, FixedBy>>;
  /**
   * Misses where the engine points at another element with no flag, the
   * worst of the three: nothing tells the author. One that moves between
   * the lists fails the check, so it can't get worse unnoticed.
   */
  readonly pointsElsewhereSilently: Readonly<Record<string, FixedBy>>;
}

export const knownMisses: KnownMisses = {
  // Select row on record 3 of MUI's grid after two rows are added above it
  // was once here, where the selector's slot holds record 1. It is found by
  // its record's key (ODUX-72). Flowbite's Edit user and Delete user were
  // here after their Michael Gough row was edited and moved past its double,
  // a second row that read the same. Flowbite's demo listed each user
  // twice; the fixture now gives the second ten other names, since no real
  // list shows a person twice (ODUX-158).
  findsNothing: {
    // The 11 that were here first were each a label reworded to new words
    // and the step wrapped in one release (wrap-relabel, ODUX-51), which no
    // tool found either. Read through the wrapper, the engine's own CSS
    // selector finds each, and it shows, flagged (ODUX-165).
    //
    // This one is the same release on Shoelace's article editor (ODUX-215,
    // 12 Dec 2026). A web component's own element has no class, so Save's
    // recorded CSS selector is its tag and its place alone,
    // `sl-button:nth-child(2)`, which four buttons on the page match. Save
    // was the first of them. Once it is reworded and wrapped, the selector
    // finds the first card's Preview, and read through the wrapper it finds
    // the toolbar's Redo, alone in its tooltip, before Save. The engine
    // rightly takes neither.
    "shoelace-articles · wrap-relabel (save: Save changes → Save article, wrapped) · save": [
      "ODUX-228",
    ],
  },
  pointsElsewhereFlagged: {
    // The eight that were here first were the same two steps after their
    // row was carried past its double, moved to the end or with the list
    // reversed (ODUX-158, as above).
    //
    // These 2 are the Preview button on Shoelace's cards, once a card is
    // removed above its own or added on top (the parity list above has the
    // page). The <div> around the button reads Preview too and counts as
    // its twin, so the button is its own record, the same on every card,
    // and the recorded place decides. With a card fewer or a card more, the
    // engine's margin check fails (ambiguous), so it follows the recorded
    // CSS selector to another card's button, flagged.
    "shoelace-articles · change-record (card-settings: the record above removed) · card-preview": [
      "ODUX-229",
    ],
    "shoelace-articles · change-record (card-settings: a new record at the top) · card-preview": [
      "ODUX-229",
    ],
  },
  pointsElsewhereSilently: {
    // The twelve that were here first were three buttons whose icons are
    // images, which the engine didn't read, on header-twins, on
    // iframe-widget, and on a case page since removed. They were twins, so
    // a step carried past another of them was taken where each baseline's
    // selector took it, with no flag. Six more, with the first removed or a
    // fourth added before them, were followed to the button in the bell's
    // slot, flagged. The images are read now, so the three are told apart
    // by their icons (ODUX-123).
    //
    // These 5 are the same Preview button once its card moves among the
    // three: told from its twins by its recorded place, it shows on the
    // card now in that place, and nothing tells the author.
    "shoelace-articles · change-record (card-settings: the record moved to the end) · card-preview":
      ["ODUX-229"],
    "shoelace-articles · change-record (card-settings: the record moved to the top) · card-preview":
      ["ODUX-229"],
    "shoelace-articles · change-record (card-settings: the record swapped with the one below) · card-preview":
      ["ODUX-229"],
    "shoelace-articles · change-record (card-settings: the first record moved to the end) · card-preview":
      ["ODUX-229"],
    "shoelace-articles · change-record (card-settings: the record edited and moved to the end) · card-preview":
      ["ODUX-229"],
  },
};

/**
 * Every step the engine shows on an unchanged page (the identity mutation)
 * only by following its recorded selector, flagged for the author to
 * confirm, each with the tickets that will let it resolve on its score.
 * The selector is followed, flagged, rather than show nothing where a
 * selector-based DAP shows the guide.
 *
 * Nothing changed on these pages, so the author is asked about something
 * that didn't change. Like an abstain there, that is a bug ("Strict, but
 * usable"), and like the list of breaks, this one only shrinks: the check
 * in parity.test.ts fails CI on a step flagged on an unchanged page that
 * isn't here, and on one here that no longer is (flagged.ts). Steps flagged
 * after a change aren't listed: there, asking the author is the point.
 *
 * Keys are `fixture · identity · step`, as for the breaks.
 */
export const flaggedUnchanged: Readonly<Record<string, FixedBy>> = {
  // The nine that were here first were twins of their step: the same
  // control on every row, the same Add link beside every model, the same
  // Approve and Decline on every card. Each is now told by its record, or
  // by the place its recorded selector finds, with no flag (ODUX-72).
  //
  // This one is the Settings icon button on Shoelace's cards (ODUX-215, 12
  // Dec 2026). The engine reads no role, name or icon from a web
  // component's own element, so all it has is the side column the button
  // sits in: 2 points of evidence where the floor is 6. It shows by its
  // recorded CSS selector, flagged.
  "shoelace-articles · identity · card-settings": ["ODUX-229"],
};

/**
 * Every step the engine shows on another page of its app, where the step's
 * element isn't and the right answer is nothing (the another-page
 * mutation), each with the tickets that fix it, or, for one shown flagged
 * on purpose, the ticket that decided it.
 *
 * A step is looked for only on pages its route pattern matches. These apps
 * have one route for all their pages, because nothing the engine reads from
 * the URL tells the pages apart, so a step captured on General settings is
 * looked for on Billing too, and found on Billing's lookalike.
 *
 * No baseline is right on such a look, so it isn't a parity break, and the
 * parity check doesn't see it. This list holds it instead, and only
 * shrinks: the check in parity.test.ts fails CI on a step shown on another
 * page that isn't here, and on one here that no longer is (wrong-page.ts).
 *
 * Keys are `fixture · another-page (the URL opened) · step`.
 */
export type ShownOnAnotherPage = ShownList;

export const shownOnAnotherPage: ShownOnAnotherPage = {
  // None. Each break this list held was fixed, and its case page keeps it
  // fixed (cases/README.md).
  unflagged: {},
  flagged: {
    // The step's named section isn't on the page, and another section's
    // control of the same name is: Billing's Save changes with the Billing
    // tab open, in settings tabs that share one URL, and Workspace's Billing
    // tab once the Account section is removed. Nothing on the page tells it
    // from the step's own control in a renamed section, so the engine
    // follows the recorded selector, flagged, where it showed the control
    // with no flag, and every selector still does. Showing nothing there
    // would miss a renamed section's step that every selector shows
    // (ODUX-67, decided 20 Nov 2026).
    "shared-url-tabs · another-page (settings?tab=billing) · save-changes": ["ODUX-67"],
    "section-tabs · another-page (settings?release=3) · billing": ["ODUX-67"],
  },
};

/**
 * Every step the engine shows on another element after a change took the
 * step's own element away, where the right answer is nothing, each with
 * the tickets that fix it, or, for one shown flagged on purpose, the ticket
 * that decided it: a removal that leaves a lookalike in the step's slot, or
 * a record replaced by a new one in its place (gone.ts). Another page of
 * the app is `shownOnAnotherPage`'s.
 *
 * No baseline is right on such a look, so it isn't a parity break, and its
 * element isn't on the page, so it isn't a miss. It is a wrong element all
 * the same, the main goal's third count: wrong less often than each
 * baseline, and never silently. This list holds it, and only shrinks: the
 * check in parity.test.ts fails CI on such a look that isn't here, on one
 * listed as flagged that now shows with no flag, and on one here that no
 * longer shows.
 *
 * Keys are `fixture · mutation (the change) · step`, as for the breaks.
 */
export const shownWhereGone: ShownList = {
  // The thirteen that were here once were records replaced by a new one in
  // their place, shown on the new record's control with no flag, as every
  // selector shows them. Every other row there is still one capture
  // remembered, so the list is the author's own and the step's record has
  // left it: they are flagged now (ODUX-147, decided 18 Nov 2026).
  //
  // The last, on 24 Nov 2026, was on a page no app draws: Angular Material
  // names each row's checkbox after its record, select row 3, and a new
  // record drawn in row 3's place kept that label, so a checkbox named
  // exactly as the step sat in the step's place. A new record now gets a
  // label of its own, select row 6, and the step shows there flagged, as
  // below (ODUX-175).
  unflagged: {
    // The Preview button on Shoelace's cards, once the step's card is
    // replaced by a new one (ODUX-215, 12 Dec 2026). The <div> around the
    // button reads Preview too and counts as its twin, so the button is its
    // own record, the same on every card, and nothing says its card has
    // gone: it is told from its twins by its recorded place, with no flag
    // (the parity list above has the page).
    "shoelace-articles · change-record (card-settings: the record replaced by a new one) · card-preview":
      ["ODUX-229"],
  },
  flagged: {
    // A record replaced by a new one in its place: the engine shows the
    // step on the new record's control, flagged, where every selector shows
    // it with no flag. A guide meant for any row, such as "approve a
    // request", still works, and the author learns that the record it was
    // recorded on is gone. Showing nothing instead is the "this row only"
    // choice, which waits until a design partner asks (ODUX-147, decided 18
    // Nov 2026). Where the replaced record is another step's, as Decline is
    // looked for once Approve's card is replaced, the same holds. They are
    // listed under the ticket that decided it, and come off the list only
    // if that decision changes.
    "angular-material-users · change-record (row-actions: the record replaced by a new one) · row-actions":
      ["ODUX-147"],
    "angular-material-users · change-record (row-actions: the record replaced by a new one) · select-row":
      ["ODUX-147"],
    "antd-members · change-record (select-row: the record replaced by a new one) · select-row": [
      "ODUX-147",
    ],
    "antd-members · change-record (select-row: the record replaced by a new one) · delete": [
      "ODUX-147",
    ],
    "antd-members · change-record (delete: the record replaced by a new one) · select-row": [
      "ODUX-147",
    ],
    "antd-members · change-record (delete: the record replaced by a new one) · delete": [
      "ODUX-147",
    ],
    "django-admin-invoices · change-record (nav-add-customer: the record replaced by a new one) · nav-customers":
      ["ODUX-147"],
    "django-admin-invoices · change-record (nav-add-customer: the record replaced by a new one) · nav-add-customer":
      ["ODUX-147"],
    "element-plus-deliveries · change-record (select-row: the record replaced by a new one) · select-row":
      ["ODUX-147"],
    "element-plus-deliveries · change-record (select-row: the record replaced by a new one) · row-edit":
      ["ODUX-147"],
    "element-plus-deliveries · change-record (select-row: the record replaced by a new one) · row-delete":
      ["ODUX-147"],
    "element-plus-deliveries · change-record (row-edit: the record replaced by a new one) · select-row":
      ["ODUX-147"],
    "element-plus-deliveries · change-record (row-edit: the record replaced by a new one) · row-edit":
      ["ODUX-147"],
    "element-plus-deliveries · change-record (row-edit: the record replaced by a new one) · row-delete":
      ["ODUX-147"],
    "element-plus-deliveries · change-record (row-delete: the record replaced by a new one) · select-row":
      ["ODUX-147"],
    "element-plus-deliveries · change-record (row-delete: the record replaced by a new one) · row-edit":
      ["ODUX-147"],
    "element-plus-deliveries · change-record (row-delete: the record replaced by a new one) · row-delete":
      ["ODUX-147"],
    "mui-dashboard · change-record (select-row: the record replaced by a new one) · select-row": [
      "ODUX-147",
    ],
    "semantic-ui-inbox · change-record (approve: the record replaced by a new one) · approve": [
      "ODUX-147",
    ],
    "semantic-ui-inbox · change-record (approve: the record replaced by a new one) · decline": [
      "ODUX-147",
    ],
    "semantic-ui-inbox · change-record (decline: the record replaced by a new one) · approve": [
      "ODUX-147",
    ],
    "semantic-ui-inbox · change-record (decline: the record replaced by a new one) · decline": [
      "ODUX-147",
    ],
    "shadcn-tasks · change-record (select-row: the record replaced by a new one) · select-row": [
      "ODUX-147",
    ],
    "shadcn-tasks · change-record (select-row: the record replaced by a new one) · row-menu": [
      "ODUX-147",
    ],
    "shadcn-tasks · change-record (row-menu: the record replaced by a new one) · select-row": [
      "ODUX-147",
    ],
    "shadcn-tasks · change-record (row-menu: the record replaced by a new one) · row-menu": [
      "ODUX-147",
    ],
    "shoelace-articles · change-record (card-settings: the record replaced by a new one) · card-settings":
      ["ODUX-147"],
    "shoelace-articles · change-record (card-preview: the record replaced by a new one) · card-preview":
      ["ODUX-147"],
    "tailwind-users · change-record (edit-user: the record replaced by a new one) · select-row": [
      "ODUX-147",
    ],
    "tailwind-users · change-record (edit-user: the record replaced by a new one) · edit-user": [
      "ODUX-147",
    ],
    "tailwind-users · change-record (edit-user: the record replaced by a new one) · delete-user": [
      "ODUX-147",
    ],
    "tailwind-users · change-record (delete-user: the record replaced by a new one) · select-row": [
      "ODUX-147",
    ],
    "tailwind-users · change-record (delete-user: the record replaced by a new one) · edit-user": [
      "ODUX-147",
    ],
    "tailwind-users · change-record (delete-user: the record replaced by a new one) · delete-user":
      ["ODUX-147"],
    "row-menu · change-record (row-menu: the record replaced by a new one) · row-menu": [
      "ODUX-147",
    ],
    // Ten new emails at the top push email 3 off the drawn rows of the
    // virtualized inbox, and its selector finds the new email numbered as it
    // was. Email 2, remembered as its neighbour, is still drawn, so this is
    // the author's list and a record nobody saw sits in the step's slot: the
    // same case as a replaced record, shown flagged on the same decision.
    "shadcn-inbox-virtualized · new-rows · email-3": ["ODUX-147"],
    // A control told by its icon alone, replaced by another control in its
    // place: the header's bell taken out and a labelled button put where it
    // was. The engine shows the new control, flagged, where every selector
    // shows it with no flag. Nothing on the page tells the new control from
    // the step rebuilt with a label in place of its icon, as a redesign
    // does, and showing nothing there would miss a guide every selector
    // shows, so follow and flag decides (ODUX-73, decided 10 Nov 2026). The
    // record changes run on these controls since ODUX-154 (19 Nov 2026).
    "antd-members · change-record (collapse-sider among its siblings: the record replaced by a new one) · collapse-sider":
      ["ODUX-73"],
    "element-plus-deliveries · change-record (settings-menu among its siblings: the record replaced by a new one) · settings-menu":
      ["ODUX-73"],
    "mui-dashboard · change-record (color-mode among its siblings: the record replaced by a new one) · color-mode":
      ["ODUX-73"],
    "semantic-ui-inbox · change-record (add-users among its siblings: the record replaced by a new one) · add-users":
      ["ODUX-73"],
    "shoelace-articles · change-record (undo among its siblings: the record replaced by a new one) · undo":
      ["ODUX-73"],
    "shoelace-articles · change-record (bold among its siblings: the record replaced by a new one) · bold":
      ["ODUX-73"],
    "tailwind-users · change-record (theme-toggle among its siblings: the record replaced by a new one) · theme-toggle":
      ["ODUX-73"],
    "tailwind-users · change-record (toolbar-settings among its siblings: the record replaced by a new one) · toolbar-settings":
      ["ODUX-73"],
    "tailwind-users · change-record (toolbar-delete among its siblings: the record replaced by a new one) · toolbar-delete":
      ["ODUX-73"],
    "header-twins · change-record (notifications among its siblings: the record replaced by a new one) · notifications":
      ["ODUX-73"],
    "icon-backgrounds · change-record (notifications among its siblings: the record replaced by a new one) · notifications":
      ["ODUX-73"],
    "icon-buttons · change-record (notifications among its siblings: the record replaced by a new one) · notifications":
      ["ODUX-73"],
    "icon-elements · change-record (notifications among its siblings: the record replaced by a new one) · notifications":
      ["ODUX-73"],
    "icon-font-spans · change-record (notifications among its siblings: the record replaced by a new one) · notifications":
      ["ODUX-73"],
    "iframe-widget · change-record (expand among its siblings: the record replaced by a new one) · expand":
      ["ODUX-73"],
    // Shoelace's cards, at the page's first run (ODUX-215, 12 Dec 2026; the
    // parity list above has the page). Once the step's card is removed,
    // the card below takes its place, and the engine follows the recorded
    // CSS selector to that card's Settings and Preview, flagged: it reads
    // too little of a web component's own element to know the step's card
    // from the next. These are bugs, not a decision, and come off with
    // their ticket.
    "shoelace-articles · change-record (card-settings: the record removed) · card-settings": [
      "ODUX-229",
    ],
    "shoelace-articles · change-record (card-settings: the record removed) · card-preview": [
      "ODUX-229",
    ],
    // The user's menu button on the same page. The <sl-dropdown> around it
    // reads as the button does and counts as its twin, so the button is its
    // own record, and the record changes run on it as on a row: replaced by
    // a new one, it shows flagged, as any replaced record does. With a role
    // read from the component, it has no twin and no record, and this look
    // is no longer made.
    "shoelace-articles · change-record (user-menu: the record replaced by a new one) · user-menu": [
      "ODUX-229",
    ],
  },
};
