/**
 * The class names that build tools write with a hash in them, as the
 * rehash-classes mutation finds them, and the same class with a new hash, as
 * the next build would write it.
 *
 * Each format is written from the tool's own output, with real examples in
 * the engine's token corpus (packages/engine-core/fixtures/tokens), and never
 * from the engine's classifier. If the mutation renamed only what the engine
 * knows is hashed, a format the engine misreads would never be renamed, and
 * the benchmark could never show the miss.
 */

export type HashFormat =
  | "webpack_css_modules"
  | "vite_css_modules"
  | "turbopack_css_modules"
  | "turbopack_legacy_css_modules"
  | "next_font_css_modules"
  | "emotion";

/** A class with a hash in it, split around the hash. */
export interface HashedClass {
  readonly format: HashFormat;
  /** The part a rebuild changes. */
  readonly hash: string;
  /** A hash such as this format writes, drawn from `random`. */
  readonly newHash: (random: () => number) => string;
  /** The class as it reads with another hash in place of this one. */
  readonly withHash: (hash: string) => string;
}

interface Format {
  readonly name: HashFormat;
  /** Captures what comes before the hash, the hash, and what comes after. */
  readonly pattern: RegExp;
  /** How the tool writes a hash, so a new one has the shape a rebuild gives. */
  readonly newHash: (random: () => number) => string;
  /** Joins the parts again. Only Turbopack's needs more than concatenation. */
  readonly join?: (before: string, hash: string, after: string) => string;
}

// The CSS-module hashes below are base64, which adds + and / (or - and _)
// to letters and digits. New ones are drawn from letters and digits alone,
// which gives up a little realism to keep every new class free of
// characters a selector has to escape.
const alphanumeric = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const base36 = "0123456789abcdefghijklmnopqrstuvwxyz";

const formats: readonly Format[] = [
  // webpack's css-loader, as Create React App and Next.js configure it:
  // [file]_[local]__[hash], the hash five characters of base64, such as
  // Button_primary__VIPCG and Checkout_submit__VICu+.
  {
    name: "webpack_css_modules",
    pattern: /^([0-9A-Za-z-]+_[\w-]+__)([\w+/-]{5})()$/,
    newHash: (random) => pick(alphanumeric, 5, random),
  },
  // Vite: _[local]_[hash]_[line], the hash five base-36 characters of a hash
  // of the whole file, so every class in one file shares it: _primary_9l6sj_1.
  {
    name: "vite_css_modules",
    pattern: /^(_[\w-]+_)([0-9a-z]{5})(_\d+)$/,
    newHash: (random) => pick(base36, 5, random),
  },
  // Turbopack, through Lightning CSS, before it took the hash-first format
  // below: [file]-module__[hash]__[local], inter_6a166f28-module__775SPq__variable.
  {
    name: "turbopack_legacy_css_modules",
    pattern: /^([\w-]+-module__)([\w-]{6})(__[\w-]+)$/,
    newHash: (random) => pick(alphanumeric, 6, random),
  },
  // next/font on webpack is a CSS module named after a hash of the font,
  // with nothing of the developer's in it: __className_d8ebd1.
  {
    name: "next_font_css_modules",
    pattern: /^(__(?:className|variable)_)([0-9a-f]{6})()$/,
    newHash: (random) => pick("0123456789abcdef", 6, random),
  },
  // Turbopack: [hash]_[local], six characters of a hash of the file, so
  // every class in one file shares it: uZcxsW_form. A hash that starts with
  // a digit gets an underscore in front, since a class can't: _3dJGfa_primary.
  //
  // `header_title` and `navBar_item` have the same shape, so the first part
  // counts as a hash only when it has a digit, or a capital letter that
  // doesn't start a word. A real hash has neither about once in 140.
  {
    name: "turbopack_css_modules",
    pattern: /^(_(?=\d)|)((?![_-])[\w-]{6})(_[\w-]+)$/,
    newHash: (random) => pick(alphanumeric, 6, random),
    join: (_, hash, after) => `${/^\d/.test(hash) ? "_" : ""}${hash}${after}`,
  },
  // Emotion: css-[hash], or css-[hash]-[label] when the styles carry a label,
  // as MUI's do in development: css-1yc1k0h, css-i572rh-MuiButtonBase-root.
  // The hash is a 32-bit number in base 36, so five to seven characters but
  // for one hash in 2,500. antd's CSS-in-JS writes the same shape
  // (css-1y106cm) and changes it with the theme, so it is renamed too.
  {
    name: "emotion",
    pattern: /^(css-)([0-9a-z]{5,7})((?:-[\w-]+)?)$/,
    newHash: (random) => Math.floor(random() * 2 ** 32).toString(36),
  },
];

/** The class split around its hash, or undefined when no format here wrote it. */
export function parseHashedClass(token: string): HashedClass | undefined {
  for (const format of formats) {
    const [, before = "", hash, after = ""] = format.pattern.exec(token) ?? [];
    if (hash === undefined) continue;
    if (format.name === "turbopack_css_modules" && !turbopackHash(hash)) continue;
    const join = format.join ?? ((b: string, h: string, a: string) => `${b}${h}${a}`);
    return {
      format: format.name,
      hash,
      newHash: format.newHash,
      withHash: (next) => join(before, next, after),
    };
  }
  return undefined;
}

/** Words: lowercase, camelCase or PascalCase. */
const wordShaped = /^[A-Za-z][a-z]*(?:[A-Z][a-z]+)*$/;

function turbopackHash(run: string): boolean {
  return /\d/.test(run) || (/[A-Z]/.test(run) && !wordShaped.test(run));
}

function pick(alphabet: string, length: number, random: () => number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[Math.floor(random() * alphabet.length)];
  return out;
}
