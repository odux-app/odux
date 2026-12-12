import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { BrowserContext } from "playwright";

/**
 * A page to run the steps on: a folder with an index.html, whose steps'
 * elements carry the marker attribute (see results.ts).
 *
 * - An `app` is in fixtures/: a realistic app, built from a library's own
 *   examples by the rules in fixtures/README.md.
 * - A `case` is in cases/: a small page written by hand to reproduce one
 *   parity break, as cases/README.md says. The harness runs it as it runs an
 *   app, and the headline rates leave it out, since it was written to break.
 */
export interface Fixture {
  readonly name: string;
  readonly kind: FixtureKind;
  /** Its folder on disk, which holds everything the page loads. */
  readonly folder: string;
  /** Where every mutation loads it, the unchanged page's included. */
  readonly url: string;
  /** What its page.ts declares, or nothing. */
  readonly declares: PageDeclaration;
  /**
   * Set on the version of a fixture whose declared list the app virtualizes
   * as it loads, named after the fixture with `-virtualized`. Its author
   * captured each step on a row after scrolling to it, and every mutation
   * changes the page before the list is virtualized, as a release changes
   * the app that draws it.
   */
  readonly virtualizedOnLoad?: true;
  /**
   * Set on the version of a fixture whose developer states its route in a
   * `data-odux-route` attribute, named after the fixture with `-unstated`.
   * It is served with every such attribute taken out, as for a customer who
   * installed the snippet and did nothing else (ODUX-98, agreed 17 Nov
   * 2026). Its rows are never added to the fixture's.
   */
  readonly unstated?: true;
}

export type FixtureKind = "app" | "case";

/**
 * The attribute a customer's developer states a page's route in, as
 * engine-web's route-attribute.ts reads it.
 */
const statedRoute = /\sdata-odux-route="[^"]*"/g;

/**
 * What a page tells the mutations that need more than its HTML, in a
 * page.ts beside its index.html, as `export default { … } satisfies
 * PageDeclaration`. Each mutation reads its own part, and has nothing to
 * change on a page that declares none.
 */
export interface PageDeclaration {
  /**
   * The path the app serves the page at, below the page's folder, with one
   * segment that names the project, written `:slug`: `projects/:slug/settings`.
   * The first slug is the project the author captured on, where every
   * mutation loads the page. The another-project mutation loads it at the
   * second.
   *
   * The page holds what its app's router leaves on it, as a real build
   * does, or where the router leaves nothing to read, the `data-odux-route`
   * attribute its developer would write. A page that states its route that
   * way also runs with the attribute taken out (`unstated` in Fixture).
   */
  readonly route?: { readonly path: string; readonly slugs: readonly [string, string] };
  /**
   * The URLs an app shows from this folder, each below the page's folder:
   * `#/settings/billing` in an app that routes in the URL's hash,
   * `admin.php?page=billing` in one that names its pages in the query. The
   * author captured on the first, where every mutation loads the page. The
   * another-page mutation loads each of the others in turn. Most are other
   * pages of the app, where none of the steps' elements is. One may be the
   * same page in another state, such as with an overlay open under
   * `#/photo/3`, where they still are. The markers say which, as on any page.
   */
  readonly pages?: { readonly captured: string; readonly others: readonly [string, ...string[]] };
  /**
   * Who is signed in: the author, who captures every step, and another
   * user, whom the another-viewer mutation shows the page to.
   */
  readonly viewer?: Viewer;
  /**
   * How a release rewords each step's label, for the relabel mutation, by
   * step. A page that declares it names every step, so the rewrites run on
   * the steps the remove mutation runs on, and every fixture declares it.
   * A step with no label a release would reword, such as an icon button with
   * no name or a cell that shows a record's data, maps to null, with a
   * comment saying why.
   */
  readonly relabel?: Readonly<Record<string, Rewrite | null>>;
  /**
   * The attributes the page's web components take their wording in, besides
   * the ones a browser names an element by: Shoelace's `label` on a field or
   * an icon button, and `content` on a tooltip. A component draws what such
   * an attribute says inside its shadow root, so a release that rewords one
   * changes the attribute and what the component drew from it, and so does
   * a translation. The relabel and translate mutations change both, on a
   * page that is saved HTML with no component to draw it again. Left out,
   * `<sl-input label="Title">` would keep its attribute while its label read
   * Article title, and a selector made of the attribute would still find it,
   * where in the app it breaks.
   */
  readonly labelAttributes?: readonly string[];
  /**
   * How a release rewords the name of each named section the steps sit in,
   * for the rename-section mutation: a landmark or a dialog with a name,
   * such as the form named Profile, which becomes Your profile. Every
   * fixture whose steps sit in one declares a rename for each.
   */
  readonly sections?: readonly TextChange[];
  /**
   * A list long enough that a team virtualizes it once it gets slow, for the
   * virtualize mutations.
   */
  readonly virtualize?: VirtualizedList;
  /** Records added at the top of a list, for the new-rows mutation. */
  readonly newRows?: NewRows;
  /**
   * The page in another language, for the translate mutations. Every
   * fixture declares one.
   */
  readonly translation?: Translation;
}

/**
 * The page in another language, as a user who switches the app's language
 * sees it: every text the app writes, translated, and the data its users
 * wrote or its records hold left as it is.
 */
export interface Translation {
  /** The language's tag, as the app writes it in `<html lang>`: `de-DE`. */
  readonly lang: string;
  /**
   * Each text the page shows in full and its translation, the text with
   * its spaces gathered and trimmed: a label, a heading, a status, a
   * column's name, a hint, a date or a number written the language's way.
   * Never a record's data: a customer's name, an email's subject, an
   * invoice's number.
   */
  readonly text: Readonly<Record<string, string>>;
}

/**
 * A long list and the steps on its rows. The virtualize mutation leaves the
 * list at the top, and virtualize-scrolled scrolls it to each of these
 * steps' rows in turn.
 */
export interface VirtualizedList {
  /** A selector that finds the one element whose children are the list's rows, 100 or more. */
  readonly list: string;
  /** Every step on a row, or inside one, in the list's order. */
  readonly steps: readonly string[];
}

/**
 * Records added at the top of a list, newest first, as new mail arrives in
 * an inbox or new orders in a grid sorted by date. Every row below moves
 * down, so a selector that counts rows finds another record in each slot.
 */
export interface NewRows {
  /** A selector that finds the one element whose children are the list's rows. */
  readonly list: string;
  /** The new records, newest first. */
  readonly rows: readonly NewRow[];
}

export interface NewRow {
  /**
   * The text the row shows, one string for each piece of text a row of the
   * list has, in the order they read. Each new row is drawn from the row
   * whose slot it takes, so a list that styles its rows by place, as MUI's
   * even and odd rows, keeps its pattern there.
   */
  readonly text: readonly string[];
  /** The record's id, for a list that writes one on each row, such as MUI's `data-id`. */
  readonly key?: string;
}

export interface TextChange {
  readonly from: string;
  readonly to: string;
}

/**
 * The signed-in user, as a page that declares one has them. Every page
 * loads signed in as the author, whose attributes the harness passes to
 * capture and to the engine, as the snippet would pass them. The
 * another-viewer mutation signs the other user in.
 */
export interface Viewer {
  /**
   * The user's attributes as the app passes them to the snippet, by name:
   * the author's value, and the other user's in its place. They needn't be
   * on the page: an app passes the email to the snippet where its page
   * shows only the user's initials.
   */
  readonly attributes: Readonly<Record<string, TextChange>>;
  /**
   * What the page shows of the user, replaced in its text for the other
   * user: their data, or what the app makes of it, such as their initials.
   * Only where it stands for the signed-in user: a list of users that has
   * the author's own row would read the same for anyone, so a change that
   * the page also shows as a record names where it stands for the user
   * (`within`).
   */
  readonly shown: readonly [ShownChange, ...ShownChange[]];
  /**
   * The steps on a control that shows each user their own data, such as an
   * account menu named after whoever is signed in. Wherever a step's label
   * holds the author's data, the picker asks whether every user sees their
   * own there (CaptureOptions in engine-web), and the author answers Yes
   * for these. For any other, a record about the author such as their row
   * in a users table, the author answers No.
   */
  readonly steps?: readonly [string, ...string[]];
}

/** A text the page shows of the signed-in user, and the other user's in its place. */
export interface ShownChange extends TextChange {
  /**
   * A CSS selector for the one element whose text it is replaced in, where
   * the page shows the same text elsewhere as a record: Flowbite's user
   * menu reads Neil Sims, and so does the users table's first row.
   * Replaced in the whole page when left out.
   */
  readonly within?: string;
}

/** Each attribute's value for the author, or the other user, as the snippet is given them. */
export function signedIn(
  viewer: Viewer,
  who: "author" | "other",
): Readonly<Record<string, string>> {
  const side = who === "author" ? "from" : "to";
  return Object.fromEntries(
    Object.entries(viewer.attributes).map(([name, change]) => [name, change[side]]),
  );
}

/**
 * Text in a step's label and what a release rewords it as. Write rewrites
 * a real release would make, of every kind: keeping the words ("Add Task" →
 * "Add task"), adding one ("Export" → "Export CSV"), and swapping one
 * ("Customers" → "Clients").
 */
export interface Rewrite extends TextChange {
  /**
   * Classes a redesign swaps on the element along with the label, such as
   * Bootstrap's `btn-primary` for `btn-success`. The mutation then makes the
   * rewrite twice, once alone and once with the classes swapped, so the two
   * read side by side. Swap classes that only change colour, so the element
   * keeps its size and place.
   */
  readonly restyle?: readonly TextChange[];
  /**
   * A selector for the elements drawn from the same template as the step's,
   * such as the same checkbox on every row. A release rewords the template,
   * so they are reworded, and restyled, along with it.
   */
  readonly lookalikes?: string;
}

/**
 * Where each kind is served from, so each page has a real URL and route, as
 * it would in an app. `.test` is reserved for testing, so no request can
 * reach a real site.
 */
const sources: Record<FixtureKind, { readonly origin: string; readonly root: string }> = {
  app: {
    origin: "http://fixtures.bench.test",
    root: fileURLToPath(new URL("../fixtures/", import.meta.url)),
  },
  case: {
    origin: "http://cases.bench.test",
    root: fileURLToPath(new URL("../cases/", import.meta.url)),
  },
};

/**
 * Every app in fixtures/ and then every case in cases/, each in order of
 * name, which the disk doesn't promise.
 */
export async function listFixtures(): Promise<Fixture[]> {
  const fixtures = [...(await listKind("app")), ...(await listKind("case"))];
  const names = fixtures.map(({ name }) => name);
  const repeated = names.find((name, i) => names.indexOf(name) !== i);
  if (repeated !== undefined) {
    throw new Error(
      `"${repeated}" names both an app and a case, so results can't tell them apart.`,
    );
  }
  return fixtures;
}

async function listKind(kind: FixtureKind): Promise<Fixture[]> {
  const { root } = sources[kind];
  const entries = await readdir(root, { withFileTypes: true });
  const folders = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const fixtures = await Promise.all(
    folders.map(async (name) => {
      const folder = path.join(root, name);
      if (!(await isFile(path.join(folder, "index.html")))) return [];
      const declares = await readDeclaration(path.join(folder, "page.ts"));
      const fixture: Fixture = {
        name,
        kind,
        folder,
        declares,
        url: urlAt({ folder, kind, declares }),
      };
      // A case page is written to break, so it runs one way only.
      if (kind === "case") return [fixture];
      // An app that declares a long list also loads with it virtualized, as
      // once a team has virtualized it.
      const virtualized = declares.virtualize
        ? [{ ...fixture, name: `${name}-virtualized`, virtualizedOnLoad: true as const }]
        : [];
      // An app whose developer states its route also loads with nothing
      // stated, as for a customer who did nothing else.
      const unstated =
        declares.route && (await statesRoute(folder))
          ? [{ ...fixture, name: `${name}-unstated`, unstated: true as const }]
          : [];
      return [fixture, ...virtualized, ...unstated];
    }),
  );
  return fixtures.flat();
}

/** Whether the page's index.html states its route in a `data-odux-route` attribute. */
async function statesRoute(folder: string): Promise<boolean> {
  const html = await readFile(path.join(folder, "index.html"), "utf8");
  return html.search(statedRoute) >= 0;
}

/** The page's HTML with every route its developer states taken out. */
export function withoutStatedRoutes(html: string): string {
  return html.replace(statedRoute, "");
}

/**
 * The page's URL, at the declared route with the given slug, by default
 * the author's. An app that declares its pages is at the one the author
 * captured on. With neither, the page is its folder.
 */
export function urlAt(
  fixture: Pick<Fixture, "folder" | "kind" | "declares">,
  slug = fixture.declares.route?.slugs[0],
): string {
  const { route, pages } = fixture.declares;
  if (pages) return pageUrl(fixture, pages.captured);
  if (!route || slug === undefined) return pageUrl(fixture, "");
  return pageUrl(fixture, route.path.replace(":slug", encodeURIComponent(slug)));
}

/** The URL of one of an app's pages, given as its page.ts declares it, below the page's folder. */
export function pageUrl({ folder, kind }: Pick<Fixture, "folder" | "kind">, page: string): string {
  return `${sources[kind].origin}/${path.basename(folder)}/${page}`;
}

async function readDeclaration(file: string): Promise<PageDeclaration> {
  if (!(await isFile(file))) return {};
  const module = (await import(pathToFileURL(file).href)) as { default?: PageDeclaration };
  const declares = module.default ?? {};
  const { route } = declares;
  if (route) {
    const slugs = route.path.split("/").filter((segment) => segment === ":slug");
    if (route.path.startsWith("/") || slugs.length !== 1) {
      throw new Error(
        `${file} declares the route "${route.path}". It must be a path below the page's ` +
          "folder, with no leading slash, and exactly one :slug segment.",
      );
    }
    if (route.slugs[0] === route.slugs[1]) {
      throw new Error(`${file} declares one slug twice, so another project would be the same one.`);
    }
  }
  const { pages } = declares;
  if (pages) {
    if (route) {
      throw new Error(`${file} declares both a route and pages. A page is served one way.`);
    }
    const all = [pages.captured, ...pages.others];
    if (all.some((page) => page.startsWith("/")) || new Set(all).size !== all.length) {
      throw new Error(
        `${file} declares the pages "${all.join('", "')}". Each must be a URL below the ` +
          "page's folder, with no leading slash, and no two the same.",
      );
    }
  }
  return declares;
}

/**
 * Serves fixtures/ and cases/ to the context's pages from disk, and refuses
 * every other request, so a page can't depend on the network and a run on
 * another day loads the same page.
 *
 * A path the fixture's route matches, with any slug, serves its index.html,
 * as an app serves one page for every project. So does the path of each
 * page it declares, as an app that names its pages in the query serves one
 * document for all of them.
 *
 * `install` rewrites the fixture's index.html before it is served, for a
 * run that installs a real product's script on the page, as its customer
 * pastes the snippet into the app's HTML (src/products). The `-unstated`
 * version of a fixture is served with its stated routes taken out.
 */
export async function serveFixtures(
  context: BrowserContext,
  fixture: Fixture,
  install?: (html: string) => string,
): Promise<void> {
  const rewrites = [
    ...(fixture.unstated ? [withoutStatedRoutes] : []),
    ...(install ? [install] : []),
  ];
  // Playwright tries the most recently added route first.
  await context.route("**", (route) => route.abort("blockedbyclient"));
  for (const { origin } of Object.values(sources)) {
    await context.route(`${origin}/**`, async (route) => {
      const file = await fileFor(fixture, new URL(route.request().url()));
      if (!file) return route.fulfill({ status: 404 });
      if (rewrites.length === 0 || file !== path.join(fixture.folder, "index.html")) {
        return route.fulfill({ path: file });
      }
      const html = await readFile(file, "utf8");
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: rewrites.reduce((page, rewrite) => rewrite(page), html),
      });
    });
  }
}

/**
 * The file a request for the URL is answered with while the fixture is
 * being served, or undefined for a 404: the file at its path under
 * fixtures/ or cases/, and the fixture's index.html for a path on its route
 * or of one of its pages.
 */
export async function fileFor(fixture: Fixture, url: URL): Promise<string | undefined> {
  const served = Object.entries(sources).find(([, { origin }]) => origin === url.origin);
  if (!served) return undefined;
  const [kind, { root }] = served;
  const { pathname } = url;
  const file = path.join(
    root,
    decodeURIComponent(pathname),
    pathname.endsWith("/") ? "index.html" : "",
  );
  if (file.startsWith(root) && (await isFile(file))) return file;
  if (kind === fixture.kind && onRoute(fixture, pathname)) {
    return path.join(fixture.folder, "index.html");
  }
  return undefined;
}

/** The hosts the fixtures and case pages are served under: `fixtures.bench.test`. */
export const hosts: readonly string[] = Object.values(sources).map(
  ({ origin }) => new URL(origin).host,
);

/**
 * Whether the path is the fixture's route, with any slug in the slug's
 * place, or the path of one of the pages it declares.
 */
function onRoute(fixture: Fixture, pathname: string): boolean {
  const { folder, declares } = fixture;
  const { pages } = declares;
  if (pages) {
    return [pages.captured, ...pages.others].some(
      (page) => new URL(pageUrl(fixture, page)).pathname === pathname,
    );
  }
  if (!declares.route) return false;
  const expected = [path.basename(folder), ...declares.route.path.split("/")];
  const actual = pathname.split("/").slice(1);
  return (
    actual.length === expected.length &&
    expected.every((segment, i) => (segment === ":slug" ? actual[i] !== "" : segment === actual[i]))
  );
}

async function isFile(file: string): Promise<boolean> {
  return stat(file).then(
    (info) => info.isFile(),
    () => false,
  );
}
