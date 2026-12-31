import { describe, expect, it } from "vitest";
import { fnv1a } from "./hash.ts";

describe("fnv1a", () => {
  // The published FNV-1a 32-bit vectors. Each character here is one UTF-16
  // code unit under 0x80, so hashing code units hashes the same values as
  // hashing bytes. Mobile SDKs compute the same hashes from flow-schema's
  // description, so these are what they test against too.
  it("gives the published 32-bit FNV-1a hashes", () => {
    expect(fnv1a("")).toBe("811c9dc5");
    expect(fnv1a("a")).toBe("e40c292c");
    expect(fnv1a("foobar")).toBe("bf9cf968");
  });

  // Written by a table of byte digits, not toString(16), since a look can
  // hash every part of 400 rows. The table must write what toString writes,
  // leading zeros included: a hash under 0x10000000 is still 8 digits.
  it("writes 8 lowercase hex digits, as toString(16) padded would", () => {
    const plain = (text: string) => {
      let hash = 0x811c9dc5;
      for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
      return (hash >>> 0).toString(16).padStart(8, "0");
    };
    const texts = Array.from(
      { length: 20_000 },
      (_, i) => `row ${i} ünïcödé ${String.fromCharCode(i)}`,
    );
    expect(texts.filter((text) => fnv1a(text) !== plain(text))).toEqual([]);
    expect(texts.some((text) => fnv1a(text).startsWith("0"))).toBe(true);
    expect(texts.every((text) => /^[0-9a-f]{8}$/.test(fnv1a(text)))).toBe(true);
  });
});
