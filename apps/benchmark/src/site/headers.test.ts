import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

/** `_headers` as Cloudflare reads it: each path with its headers. */
async function rules(): Promise<Map<string, Map<string, string>>> {
  const text = await readFile(new URL("_headers", import.meta.url), "utf8");
  const parsed = new Map<string, Map<string, string>>();
  let current: Map<string, string> | undefined;
  for (const line of text.split("\n")) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      current = new Map();
      parsed.set(line.trim(), current);
      continue;
    }
    const at = line.indexOf(":");
    current?.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  return parsed;
}

describe("the results page's response headers on Cloudflare", () => {
  it("hold the policy ODUX-62 checked the page under, and https only, on every path", async () => {
    const all = await rules();
    expect([...all.keys()]).toEqual(["/*"]);
    expect(Object.fromEntries(all.get("/*") ?? [])).toEqual({
      // The page has no script, and its only style is style.css beside it.
      "Content-Security-Policy":
        "default-src 'none'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      "X-Content-Type-Options": "nosniff",
      // A year, for this site alone: no includeSubDomains, which would reach
      // subdomains another service hosts for us, and no preload, which takes
      // months to leave (ODUX-225).
      "Strict-Transport-Security": "max-age=31536000",
    });
  });
});
