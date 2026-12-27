// What the build writes into the loader (snippet/build.ts). Apart from the
// loader's own module, so that the build, which runs in Node, reads this
// without reading anything of the page's.

/** What the loader is built with. */
export interface Built {
  /** The runtime's file, served beside the loader's own. */
  readonly file: string;
  /** The hash of that file's bytes, as a script's `integrity` holds it: `sha384-…`. */
  readonly integrity: string;
  /** The version of the engine in that file, which the API is told. */
  readonly engine: string;
}
