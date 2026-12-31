import { frameOf } from "./dom.ts";

/**
 * The page's language as its <html lang> declares it, or undefined when it
 * declares none. An iframe that declares none, such as a rich-text editor's
 * srcdoc frame, is in the language of the page around it.
 */
export function localeOf(document: Document): string | undefined {
  const lang = document.documentElement.getAttribute("lang")?.trim();
  if (lang) return lang;
  const frame = frameOf(document);
  return frame ? localeOf(frame.ownerDocument) : undefined;
}
