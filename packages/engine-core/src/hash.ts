/**
 * Each byte's two hex digits, so a hash is written by four lookups. Writing
 * it with toString(16) and padStart costs fourteen times as much, which
 * shows where a look hashes every part of 400 rows: 1.4 ms against 0.1 ms
 * on the page of 5,000 elements, CPU throttled six times (19 Nov 2026).
 */
const byteHex = Array.from({ length: 256 }, (_, byte) => byte.toString(16).padStart(2, "0"));

/**
 * 32-bit FNV-1a, each UTF-16 code unit hashed as one value, as 8 lowercase
 * hex digits. What a flow stores in place of text it mustn't copy from the
 * page, and of data too long to keep: an element's look (lookalikes.ts) and
 * an icon's shape (engine-web's icon.ts). flow-schema describes both hashes
 * for a platform that can't run this.
 */
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return (
    (byteHex[hash >>> 24] ?? "") +
    (byteHex[(hash >>> 16) & 0xff] ?? "") +
    (byteHex[(hash >>> 8) & 0xff] ?? "") +
    (byteHex[hash & 0xff] ?? "")
  );
}
