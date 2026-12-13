import type { RecordedSelectors, Row, RowKey, Signals } from "@odux/flow-schema";

/**
 * A kind of selector capture records: `css`, `positionalPath` or `xpath`.
 * `frames` is no selector for the element: it says where the three are
 * looked up.
 */
export type RecordedSelectorName = Exclude<keyof RecordedSelectors, "frames">;

/**
 * One element the platform offers as a possible match.
 *
 * `Handle` is whatever the platform needs to find the element again: a DOM
 * `Element` on web, a view reference on React Native. The engine never looks
 * inside it; it only hands back the handle of the candidate that won.
 */
export interface Candidate<Handle> {
  readonly handle: Handle;
  /**
   * Extracted the same way capture fills a fingerprint, so the two compare
   * like for like. Signals that are costly to compute, such as the accessible
   * name on web, may be getters, so the provider pays only for what the
   * scorer reads.
   */
  readonly signals: Signals;
  /**
   * The template the app's router served the candidate's page with,
   * compared with a fingerprint's `routeTemplate` (ServedTemplate).
   * A function, since reading it can cost a pass over the page: the engine
   * calls it only for a fingerprint that has a template, and the candidates
   * of one page share it, so a provider reads it once for them all and the
   * look of any other step pays nothing. On web a getter in `signals`
   * would do the same, and was measured: on a page of 5,000 elements with
   * the CPU throttled six times, one more getter on every candidate added
   * 2 to 3 ms to each look, where this adds nothing. Left out where the
   * platform reads none, and undefined where the page's router says nothing.
   */
  readonly template?: () => ServedTemplate | undefined;
}

/** The template a page was served with, as a candidate's `template` gives it. */
export interface ServedTemplate {
  /** The template, in the router's own syntax: /projects/[slug], /projects/:id(\d+). */
  readonly path: string;
  /**
   * Every route the same router has now, in the same syntax, where it lists
   * them and two routes of one shape can both serve pages: Vue Router's and
   * React Router 5's, whose parameter may say what it matches. They say
   * which route is the step's after a release writes it another way
   * (sameTemplate). Left out for any other router.
   */
  readonly routes?: readonly string[];
}

/**
 * How engine-core sees the elements on screen, and the only way it does.
 * engine-web implements it over the DOM; the React Native SDK will implement
 * it over the RN element tree.
 */
export interface CandidateProvider<Handle> {
  /**
   * Every element that renders on the current page or screen.
   *
   * Don't narrow the list by what the fingerprint looks for. The engine
   * won't take the best candidate on its score when it doesn't clearly beat
   * the runner-up, and that check is only safe if the runner-up is in the
   * list: a provider that drops it makes the wrong element look unambiguous.
   *
   * Do leave out elements that aren't rendered, since nobody can be pointed
   * at them. A layout that keeps a hidden copy of its navigation for small
   * screens would otherwise make every link tie with its twin.
   *
   * Synchronous, so every candidate describes the same moment: nothing can
   * change the tree between collecting candidates and scoring them.
   */
  candidates(): Iterable<Candidate<Handle>>;
  /**
   * The element a selector recorded at capture finds on the page now, as a
   * candidate, or undefined when it finds none that renders. It looks the
   * selector up as a selector-based DAP does, first match and all, since
   * that is the guide the engine must not miss. The engine asks only when it would otherwise
   * show nothing, and decides itself whether to follow what comes back.
   *
   * Engine-core runs no selectors, since it has no DOM: on web this is a
   * `querySelector`, or a `document.evaluate` for the XPath. `name` says
   * which kind the selector is, so the platform knows how to look it up. A
   * platform that records no selectors leaves it out, and the engine never
   * follows one there. Like `candidates`, it is synchronous, so what it
   * finds describes the same moment.
   *
   * `frames` is what capture recorded beside the selector for an element
   * inside a page of its own within the page, on web a same-origin iframe:
   * how to find each from the one around it, outermost first. The selector
   * is then looked up inside the innermost, where it was recorded, and
   * finds nothing when one of them isn't there. A support widget's Send is
   * `button.btn-primary`, and so is Save on the page around the widget:
   * looked up in the page, the selector finds Save.
   *
   * `throughWrapper` asks for the selector read so that a wrapper a release
   * put round the element, or round a level above it, doesn't break it: on
   * web, the CSS selector `li.nav-item:nth-child(2) > a.nav-link` with each
   * `>` read as any number of levels, and an element's own place read as
   * the place of a wrapper that holds it. The engine asks it only of the
   * CSS selector, and only where that finds nothing it may take as
   * recorded. A platform that can't read a selector so returns undefined.
   *
   * `inRow` asks for the CSS selector read from the row that carries the
   * step's record key, `depth` levels above the element, as Cypress's
   * selector starts from it: the levels it names below the row, looked up
   * in that row only. The engine asks it only of the CSS selector, and only
   * where none of the three finds anything it may take. A platform that
   * can't read a selector so returns undefined.
   */
  follow?(
    name: RecordedSelectorName,
    selector: string,
    frames?: readonly string[],
    throughWrapper?: boolean,
    inRow?: { readonly key: RowKey; readonly depth: number },
  ): Candidate<Handle> | undefined;
  /**
   * Whether the recorded CSS selector, read through a wrapper as `follow`
   * reads it with `throughWrapper`, matches the candidate, in the document
   * the selector is looked up in, which `frames` leads to as for `follow`.
   * `follow` gives the first element a reading matches. This asks about one
   * more: the engine's own best candidate, which the engine follows only
   * where no recorded selector finds anything it may take (bestThroughWrapper
   * in resolve.ts). A platform that can't read a selector so leaves it out.
   */
  matchesThroughWrapper?(
    selector: string,
    frames: readonly string[] | undefined,
    candidate: Candidate<Handle>,
  ): boolean;
  /**
   * The one icon a candidate holds, whatever else it shows, read as a
   * nameless element's `icon` signal is read: Flowbite's bell button holds
   * a bell SVG beside a label only a screen reader gets. Undefined where it
   * holds none, or more than one.
   *
   * The engine asks it only for a step that recorded one (labelledIcon on
   * the fingerprint), and only of the best candidate and the rivals that
   * come within the margin of it, so it is never read for the rest of the
   * page. A platform that can't tell icons apart leaves it out, and the
   * engine then never uses one to tell candidates apart.
   */
  icon?(candidate: Candidate<Handle>): string | undefined;
  /**
   * The row a candidate sits in, `depth` levels above it, read as capture
   * read the step's: its place, the number and the key the page writes on
   * it, what it shows, and what each of its parts shows. Undefined when the
   * candidate has nothing that far up, or the row says none of those.
   *
   * The engine asks at the depth the fingerprint's own row was recorded at,
   * since rows are only compared at the same depth, and only for the few
   * candidates a rule needs it for: the element a recorded selector found,
   * and the twins of a step that had some. What a row shows costs the most
   * to read, so a provider may compute `content` and `parts` in getters.
   *
   * A platform with no lists leaves it out, and the engine then tells no
   * row from another.
   */
  row?(candidate: Candidate<Handle>, depth: number): Row | undefined;
  /**
   * The list a candidate's row is one of: the element that holds the row
   * `depth` levels above the candidate, as `row` reads it. The engine only
   * compares two of them, to tell whether two twins sit in the same list,
   * so any handle the platform can compare by identity will do. Undefined
   * when the candidate has nothing that far up.
   *
   * A page can hold several lists of the same twins. Django's admin sidebar
   * has a table for each app, each row with the same Add link. Give the
   * step's table another customer's records, and the other tables still
   * read as they did: they say nothing of whose list the step's is. A
   * platform with no lists leaves it out, and the engine then takes every
   * twin to be in one list.
   */
  rowList?(candidate: Candidate<Handle>, depth: number): Handle | undefined;
  /**
   * The record keys every row of a candidate's list carries in
   * `attribute`, as the page writes them: the list of the row `depth`
   * levels above the candidate, as `row` reads it. Empty when the
   * candidate has nothing that far up.
   *
   * The engine asks it only for a step with no twins whose row had a key,
   * and only of a row a recorded selector found with a key no row had at
   * capture (`listRows` on the fingerprint). Where no row of the list has
   * a key capture saw, as on another customer's invoices, the row is one
   * the author never saw, and the selector is followed into it, flagged.
   * Where one still does, the list is the author's own, and the row is a
   * new record in the step's place, which the engine doesn't take. A
   * platform with no lists leaves it out, and the engine then takes every
   * such row for one the author never saw.
   */
  rowKeys?(candidate: Candidate<Handle>, depth: number, attribute: string): readonly string[];
  /**
   * Where a candidate's own link goes, hashed as the fingerprint's
   * `signals.row.target` is, or undefined for one that links nowhere.
   * Django's sidebar has an Add link on each model's row, and only Add
   * customer goes to `/admin/billing/customer/add/`, whatever the row's
   * label reads.
   *
   * The engine asks it only for a step that recorded a target, and only of
   * its twins, once no row shows all of what the step's showed. A platform
   * with no links leaves it out, and the engine then tells twins apart by
   * their rows alone.
   */
  target?(candidate: Candidate<Handle>): string | undefined;
}
