import { onTestFinished } from "vitest";
import { is } from "../src/dom/dom.ts";

/**
 * Mounts a fixture and returns its element marked `data-target`, looking
 * inside open shadow roots and same-origin iframes too. Shadow roots are
 * written as declarative `<template shadowrootmode="open">`, which
 * setHTMLUnsafe parses and innerHTML doesn't.
 */
export async function render(html: string): Promise<Element> {
  const container = await mount(html);
  const target = findTarget(container);
  if (!target) throw new Error(`No element marked data-target in: ${html}`);
  return target;
}

/** Mounts a fixture in the page, removed when the test ends, and returns its container. */
export async function mount(html: string): Promise<HTMLElement> {
  const container = document.createElement("div");
  document.body.append(container);
  onTestFinished(() => container.remove());
  container.setHTMLUnsafe(html);
  // An iframe loads its document later, so wait for it.
  await Promise.all(
    Array.from(
      container.querySelectorAll("iframe"),
      (frame) => new Promise((resolve) => frame.addEventListener("load", resolve, { once: true })),
    ),
  );
  return container;
}

function findTarget(root: ParentNode): Element | undefined {
  const target = root.querySelector("[data-target]");
  if (target) return target;
  for (const element of Array.from(root.querySelectorAll("*"))) {
    const inner = element.shadowRoot ?? (is(element, "iframe") ? element.contentDocument : null);
    const found = inner && findTarget(inner);
    if (found) return found;
  }
  return undefined;
}
