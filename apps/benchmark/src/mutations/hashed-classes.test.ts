import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseHashedClass, type HashFormat } from "./hashed-classes.ts";
import { seededRandom } from "./random.ts";

// Checked against the engine's token corpus: real class names, rendered by
// the libraries themselves or taken from real sites, labelled by what the
// library does. Reading it from engine-core keeps one corpus, so a token
// added for the engine is checked here too.

interface Case {
  case: string;
  expect: "stable" | "generated" | "partly_generated";
  on: "class" | "id";
  tokens: string[] | Record<string, string>;
}

const root = new URL("../../../../packages/engine-core/fixtures/tokens/", import.meta.url);
const corpus = readdirSync(root)
  .sort()
  .flatMap((file) =>
    (JSON.parse(readFileSync(new URL(file, root), "utf8")) as Case[])
      .filter((c) => c.on === "class")
      .map((c) => ({
        file,
        ...c,
        tokens: Array.isArray(c.tokens) ? c.tokens : Object.keys(c.tokens),
      })),
  );

// Every hashed class from CSS Modules, under each bundler, and from emotion,
// on its own and inside MUI and react-select.
const rehashed = ["css-modules.json", "emotion.json", "mui.json", "react-select.json"];
const hashedByARebuild = corpus.filter(
  ({ file, expect }) => rehashed.includes(file) && expect !== "stable",
);
// antd's CSS-in-JS writes emotion's shape in production (css-1y106cm), so it
// is rehashed as emotion is, but not in development, where a prefix comes
// first. Neither is this mutation's to cover, so antd is left out of both.
const otherGenerators = corpus.filter(
  ({ file, expect }) => !rehashed.includes(file) && file !== "antd.json" && expect !== "stable",
);

describe("finding hashed classes", () => {
  it.each(hashedByARebuild.map((c) => [`${c.file}: ${c.case}`, c.tokens] as const))(
    "finds the hash in every class of %s",
    (_, tokens) => {
      for (const token of tokens) {
        const parsed = parseHashedClass(token);
        expect(parsed, token).toBeDefined();
        // Splitting and joining again gives back the same class.
        expect(parsed?.withHash(parsed.hash)).toBe(token);
      }
    },
  );

  it("takes no class the corpus calls stable for a hashed one", () => {
    const stable = corpus.filter(({ expect }) => expect === "stable").flatMap((c) => c.tokens);
    expect(stable.length).toBeGreaterThan(3000);
    expect(stable.filter((token) => parseHashedClass(token))).toEqual([]);
  });

  it("leaves the classes of other generators to their own mutations", () => {
    const tokens = otherGenerators.flatMap((c) => c.tokens);
    expect(tokens.filter((token) => parseHashedClass(token))).toEqual([]);
  });

  it("names the format, so classes that shared a hash can share the new one", () => {
    const formats: Record<string, HashFormat> = {
      Button_primary__VIPCG: "webpack_css_modules",
      Button_root__GP_6s: "webpack_css_modules",
      _primary_9l6sj_1: "vite_css_modules",
      _3dJGfa_primary: "turbopack_css_modules",
      uZcxsW_form: "turbopack_css_modules",
      "inter_6a166f28-module__775SPq__variable": "turbopack_legacy_css_modules",
      __className_d8ebd1: "next_font_css_modules",
      "css-1yc1k0h": "emotion",
      "css-i572rh-MuiButtonBase-root-MuiButton-root": "emotion",
    };
    for (const [token, format] of Object.entries(formats)) {
      expect(parseHashedClass(token)?.format, token).toBe(format);
    }
    expect(parseHashedClass("_3dJGfa_primary")?.hash).toBe("3dJGfa");
    expect(parseHashedClass("_primary_9l6sj_1")?.hash).toBe("9l6sj");
  });
});

describe("new hashes", () => {
  const random = seededRandom(1);
  const draws = (token: string, count = 200) => {
    const parsed = parseHashedClass(token);
    if (!parsed) throw new Error(`${token} isn't hashed`);
    return Array.from({ length: count }, () => parsed.withHash(parsed.newHash(random)));
  };

  // Each new class keeps everything but the hash, and the hash keeps the
  // length and alphabet its tool writes.
  it.each([
    ["Checkout_submit__VICu+", /^Checkout_submit__[0-9A-Za-z]{5}$/],
    ["_primary_9l6sj_1", /^_primary_[0-9a-z]{5}_1$/],
    [
      "inter_6a166f28-module__775SPq__variable",
      /^inter_6a166f28-module__[0-9A-Za-z]{6}__variable$/,
    ],
    ["__className_d8ebd1", /^__className_[0-9a-f]{6}$/],
    ["css-19ulasa-Button", /^css-[0-9a-z]{1,7}-Button$/],
  ])("rewrites %s as its tool would", (token, shape) => {
    for (const renamed of draws(token)) expect(renamed).toMatch(shape);
  });

  it("puts an underscore before a Turbopack hash only when it starts with a digit", () => {
    for (const renamed of draws("_3dJGfa_primary")) {
      expect(renamed).toMatch(/^(?:_[0-9][0-9A-Za-z]{5}|[A-Za-z][0-9A-Za-z]{5})_primary$/);
    }
  });

  it("draws emotion's hash from the whole 32-bit range, so most are six or seven characters", () => {
    const lengths = draws("css-1yc1k0h", 1000).map((name) => name.length - "css-".length);
    expect(lengths.filter((n) => n >= 6).length).toBeGreaterThan(950);
    expect(Math.max(...lengths)).toBe(7);
  });

  it("draws the same hashes from the same seed", () => {
    const parsed = parseHashedClass("css-1yc1k0h");
    const run = (seed: number) => {
      const next = seededRandom(seed);
      return Array.from({ length: 5 }, () => parsed?.newHash(next));
    };
    expect(run(3)).toEqual(run(3));
    expect(run(3)).not.toEqual(run(4));
  });
});
