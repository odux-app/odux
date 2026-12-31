// Types for the test tools' code that the page bundles, which ships none.
// Only what src/page/baselines calls is declared.

/**
 * Selenium IDE's recorder, copied unchanged into vendor/selenium-ide and
 * reached through an alias in src/harness/bundle.ts, so the type check never reads
 * its own code.
 */
declare module "selenium-ide/locator-builders" {
  export default class LocatorBuilders {
    constructor(window: Window);
    /** Each builder's name, in Selenium IDE's default order. */
    static readonly order: readonly string[];
    /** The builder's locator for the element, such as `id=status`, or a falsy value for none. */
    buildWith(name: string, element: Element): string | null | undefined;
    /** The locator's first match in the window's document, by Selenium's own atoms, or null. */
    findElement(locator: string): Element | null;
  }
}

/**
 * Cypress's selector library, `lib/index.js` of `@cypress/unique-selector`
 * 2.2.0. It is CommonJS, and the benchmark's code is ES modules, which
 * import it as Node does: the default import is its whole `exports`, and
 * the function is their `default`.
 */
declare module "@cypress/unique-selector" {
  export interface Options {
    /** The kinds of selector to try, first to last. */
    readonly selectorTypes?: readonly string[];
  }
  const exports: {
    /** A selector unique on the element's page, or `*` when it makes none. */
    readonly default: (element: Element, options?: Options) => string;
  };
  export default exports;
}
