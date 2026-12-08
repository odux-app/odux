// How two values of one signal compare, from 0 (nothing alike) to 1 (equal).

/** Case-folded with whitespace collapsed, so "Save  Changes" and "save changes" are equal. */
export function foldText(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Text similarity, after folding: the lower of two comparisons, by letters
 * and by words.
 *
 * By letters, it forgives the edits labels go through between releases:
 * "Add member" and "Add members" score 0.95, "Inbox 3" and "Inbox 12" 0.77.
 *
 * By words, it keeps apart labels that differ by a word. Letters alone let
 * the words two labels share hide the one they don't: "Export invoices" and
 * "Import invoices" are 0.86 alike by letters, as close as a typo. By words
 * they are 0.2, so a step on Export neither confuses Import with it nor
 * points at Import once Export is gone.
 *
 * The cost falls on a label rewritten with another word, which no longer
 * matches: "Delete invoice" → "Remove invoice" and "Continue" → "Continue to
 * payment" score 0.2.
 */
export function textSimilarity(a: string, b: string): number {
  const x = prepare(a);
  const y = foldText(b);
  if (x.folded === y) return 1;
  const letters = dice(x.pairs, letterPairs(y));
  // The lower of the two is 0 whatever the words say.
  if (letters === 0) return 0;
  return Math.min(letters, wordSimilarity(x.words, y));
}

/** A text folded, with its letter pairs and words worked out. */
interface Prepared {
  readonly folded: string;
  readonly pairs: Uint32Array;
  /** Undefined for text written without spaces, whose words can't be told apart. */
  readonly words: readonly string[] | undefined;
}

/**
 * The text last prepared. The scorer compares a fingerprint's name with
 * every candidate's in turn, so the name is prepared once rather than once
 * per candidate. Its visible text usually folds to the same string.
 */
let last: Prepared | undefined;

function prepare(text: string): Prepared {
  const folded = foldText(text);
  if (last?.folded === folded) return last;
  last = {
    folded,
    pairs: letterPairs(folded),
    words: unspaced.test(folded) ? undefined : words(folded),
  };
  return last;
}

/**
 * The text's pairs of adjacent characters, each as one number, sorted so two
 * texts' pairs can be counted against each other in one pass. One character
 * has no pairs, so only equality can match it: "×", "+".
 */
function letterPairs(text: string): Uint32Array {
  const pairs = new Uint32Array(Math.max(0, text.length - 1));
  for (let i = 0; i < pairs.length; i++) {
    pairs[i] = text.charCodeAt(i) * 0x10000 + text.charCodeAt(i + 1);
  }
  return pairs.sort();
}

/** The Dice coefficient over two sorted lists of letter pairs: twice the shared pairs over both counts. */
function dice(x: Uint32Array, y: Uint32Array): number {
  if (x.length === 0 || y.length === 0) return 0;
  let shared = 0;
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    const a = x[i] ?? 0;
    const b = y[j] ?? 0;
    if (a === b) shared++;
    if (a <= b) i++;
    if (a >= b) j++;
  }
  return (2 * shared) / (x.length + y.length);
}

/**
 * Chinese, Japanese and the scripts of South East Asia are written without
 * spaces between words, so splitting their text finds phrases, not words.
 */
const unspaced =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

/**
 * The words two texts share, over those plus twice the words only one of
 * them has. Counting a word twice against them makes one changed word
 * outweigh the words around it: "Download as PDF" and "Download as CSV"
 * share 2 words of 4, but score 2 / (2 + 2 × 2) = 0.33. A label of up to
 * four words with one word swapped stays under the 0.5 name check.
 *
 * Text with no words to compare is left to the letters: a label of numbers
 * or symbols only, such as "12" or "×", and text written without spaces.
 */
function wordSimilarity(xs: readonly string[] | undefined, y: string): number {
  if (xs === undefined || unspaced.test(y)) return 1;
  const ys = words(y);
  const shared = sharedWords(xs, ys);
  const counted = shared + 2 * (xs.length + ys.length - 2 * shared);
  return counted === 0 ? 1 : shared / counted;
}

const wordPattern = /[\p{L}\p{M}\p{N}]+/gu;
const letter = /\p{L}/u;

/**
 * The words in folded text: runs of letters and digits, so "sign-in" is two
 * words. A number on its own isn't a word. In a label it is usually a count,
 * as in "Inbox 3", or part of an id, as in "INV-250", so the letters compare
 * it.
 */
function words(text: string): string[] {
  return (text.match(wordPattern) ?? []).filter((word) => letter.test(word));
}

/**
 * Two words a typo or an ending apart are the same word: "member" and
 * "members" (0.91), "cancel" and "cancelled" (0.77). Words less alike than
 * this are two words: "export" and "import" (0.6), "kofi" and "sofia" (0.57).
 */
const sameWord = 0.7;

/**
 * How many words the two lists share, pairing each word at most once:
 * equal words first, then words a typo apart, closest first.
 */
function sharedWords(xs: readonly string[], ys: readonly string[]): number {
  const left = [...ys];
  const unpaired: string[] = [];
  for (const word of xs) {
    const index = left.indexOf(word);
    if (index === -1) unpaired.push(word);
    else left.splice(index, 1);
  }
  const leftPairs = left.map(letterPairs);
  const close: { x: number; y: number; similarity: number }[] = [];
  for (const [x, word] of unpaired.entries()) {
    const pairs = letterPairs(word);
    for (const [y, other] of leftPairs.entries()) {
      const similarity = dice(pairs, other);
      if (similarity >= sameWord) close.push({ x, y, similarity });
    }
  }
  close.sort((p, q) => q.similarity - p.similarity);
  const pairedX = new Set<number>();
  const pairedY = new Set<number>();
  for (const { x, y } of close) {
    if (pairedX.has(x) || pairedY.has(y)) continue;
    pairedX.add(x);
    pairedY.add(y);
  }
  return xs.length - unpaired.length + pairedX.size;
}

/**
 * How much two lists share, as a Dice coefficient: twice the matches over
 * both lengths. Extra items on either side lower it, so an element that moved
 * into a new dialog matches less than one still in the old one.
 */
export function overlap<T>(
  stored: readonly T[],
  found: readonly T[],
  same: (a: T, b: T) => boolean,
): number {
  if (stored.length + found.length === 0) return 1;
  const unmatched = [...found];
  let matches = 0;
  for (const item of stored) {
    const index = unmatched.findIndex((other) => same(item, other));
    if (index !== -1) {
      unmatched.splice(index, 1);
      matches++;
    }
  }
  return (2 * matches) / (stored.length + found.length);
}
