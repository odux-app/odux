import { describe, expect, it } from "vitest";
import { html, open } from "../../test/page.ts";
import { flush } from "../../test/step.ts";
import { boxOf } from "./follow.ts";

// Where a step's element is, as everything drawn beside one reads it before
// each paint. The engine says which element a step means, and can say so some
// frames after the page changed: until it does, an element with no box is
// what keeps a guide from being drawn where its element was.

const button = `<section id="panel"><button data-target style="position: absolute; left: 120px; top: 90px; width: 100px; height: 40px">Save</button></section>`;

describe("the box of an element", () => {
  it("is where the element is drawn in the window", async () => {
    const page = await open({ html: html(flush, button) });
    const target = page.document.querySelector("[data-target]");
    if (!target) throw new Error("The page has no button.");

    expect(boxOf(target, page.document)).toEqual({ left: 120, top: 90, width: 100, height: 40 });
  });

  it("is none once the element is removed from the page", async () => {
    const page = await open({ html: html(flush, button) });
    const target = page.document.querySelector("[data-target]");
    if (!target) throw new Error("The page has no button.");

    target.remove();

    expect(boxOf(target, page.document)).toBeUndefined();
  });

  it("is none while the element is inside something hidden", async () => {
    // A panel closed with display: none keeps its elements in the page.
    const page = await open({ html: html(flush, button) });
    const target = page.document.querySelector("[data-target]");
    const panel = page.document.querySelector<HTMLElement>("#panel");
    if (!target || !panel) throw new Error("The page has no button in a panel.");

    panel.style.display = "none";
    expect(boxOf(target, page.document)).toBeUndefined();

    panel.style.display = "";
    expect(boxOf(target, page.document)).toEqual({ left: 120, top: 90, width: 100, height: 40 });
  });

  it("adds the corner and the border of the iframe the element is in, and is none once that iframe is hidden", async () => {
    const inner = `<body style='margin: 0'><button data-target style='position: absolute; left: 30px; top: 20px; width: 80px; height: 30px'>Insert</button></body>`;
    const page = await open({
      html: html(
        flush,
        `<iframe srcdoc="${inner}" style="position: absolute; left: 200px; top: 100px; width: 300px; height: 200px; border: 5px solid"></iframe>`,
      ),
    });
    const frame = page.document.querySelector("iframe");
    await expect.poll(() => frame?.contentDocument?.querySelector("[data-target]")).toBeTruthy();
    const target = frame?.contentDocument?.querySelector("[data-target]");
    if (!frame || !target) throw new Error("The page has no button in an iframe.");

    expect(boxOf(target, page.document)).toEqual({ left: 235, top: 125, width: 80, height: 30 });

    frame.remove();
    expect(boxOf(target, page.document)).toBeUndefined();
  });
});
