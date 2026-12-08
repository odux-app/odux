/**
 * Markup the page can hold as it is: built by `html`, with every value put
 * into it escaped. A step's name or a fixture's label comes from a page we
 * didn't write, so nothing reaches the page unescaped by accident.
 */
export interface Html {
  readonly html: string;
}

/** What `html` takes between its markup: text, numbers, markup, or nothing. */
export type Part = Html | string | number | false | null | undefined | readonly Part[];

const entities: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escape(text: string): string {
  return text.replace(/[&<>"']/g, (character) => entities[character] ?? character);
}

function isHtml(part: Part): part is Html {
  return typeof part === "object" && part !== null && !Array.isArray(part) && "html" in part;
}

function render(part: Part): string {
  if (typeof part === "string") return escape(part);
  if (typeof part === "number") return count(part);
  if (part === false || part === null || part === undefined) return "";
  if (isHtml(part)) return part.html;
  return part.map(render).join("");
}

/** A template of markup, its values escaped: html`<td>${name}</td>`. */
export function html(strings: TemplateStringsArray, ...parts: readonly Part[]): Html {
  return {
    html: strings.reduce(
      (all, text, i) => all + text + (i < parts.length ? render(parts[i]) : ""),
      "",
    ),
  };
}

/** A count as the page writes it, with a comma every three digits: 14,158. */
export function count(value: number): string {
  return value.toLocaleString("en-US");
}
