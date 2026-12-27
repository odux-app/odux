// Where the test server serves what the tests load (pages.ts), for the
// server and for the tests in the browser alike: nothing here is Node's.

/** Where the pages are served, below the test server's own address. */
export const base = "/odux-test-pages/";

/** Where the snippet's two files are served, as the build makes them. */
export const snippetFolder = `${base}snippet/`;

/**
 * Where the same loader is served beside a runtime file that isn't the one
 * it was built with: one statement was added to it after the build, as on a
 * host that was broken into, so its bytes no longer have the hash the loader
 * holds. The statement leaves `oduxTampered` on the page's window where the
 * browser runs it.
 */
export const tamperedFolder = `${base}tampered/`;

/** A customer's page with the snippet installed in its `<head>`, under a policy (pages.ts). */
export const installedPage = `${base}installed.html`;
