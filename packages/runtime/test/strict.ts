import { expect } from "vitest";
import { open, type Page } from "./page.ts";
import type { TestPage } from "./pages/boot.ts";

// The page served under a strict Content Security Policy (pages.ts), and
// how a test tells what the runtime was refused from what the test itself
// is refused on purpose.

/** The page served under the strict policy (test/pages.ts), and what the runtime left on it. */
export async function served(): Promise<{ page: Page; test: TestPage }> {
  const page = await open({ url: "/odux-test-pages/strict.html" });
  const test = page.window.oduxTest;
  if (!test) throw new Error("The page never ran the runtime: its policy refused it, or it threw.");
  return { page, test };
}

/**
 * Adds to the page the three things a strict policy refuses, a style
 * element, an inline script and a style attribute, and waits for the
 * browser's report of each. A browser reports each kind in the order it
 * refused them, so once these are in, so is the report of anything the
 * runtime did before. Returns what was added.
 */
export async function addInline(page: Page, test: TestPage) {
  const style = page.document.createElement("style");
  style.textContent = "#text { color: rgb(255, 0, 0); }";
  const script = page.document.createElement("script");
  script.textContent = "window.inlineScriptRan = true;";
  const styled = page.document.createElement("p");
  page.document.head.append(style, script);
  page.document.body.append(styled);
  styled.setAttribute("style", "color: rgb(255, 0, 0)");
  const added: EventTarget[] = [style, script, styled];
  await expect
    .poll(() => added.every((element) => test.refused.some(({ on }) => on === element)))
    .toBe(true);
  return { added, styled };
}
