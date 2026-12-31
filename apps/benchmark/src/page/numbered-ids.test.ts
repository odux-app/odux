import { describe, expect, it } from "vitest";
import { renumber } from "./numbered-ids.ts";

// Each case is an id a fixture's framework wrote, or one its framework's
// source writes, moved as the next release moves it.

const moved = (attribute: string, value: string, by = 3) => renumber(attribute, value, by).value;

describe("React's useId", () => {
  it("moves React 19.2's ids, as Radix writes one on shadcn's user menu", () => {
    expect(renumber("id", "radix-_r_5_", 3)).toEqual({
      value: "radix-_r_8_",
      moved: [{ framework: "react", id: "_r_5_" }],
    });
  });

  it("moves React 19.1's, between guillemets", () => {
    expect(moved("id", "radix-«r5»")).toBe("radix-«r8»");
  });

  it("moves React 18's and 19.0's, between colons, as on the shared-url-tabs case page", () => {
    expect(moved("aria-controls", "radix-:r0:-content-general")).toBe("radix-:r3:-content-general");
  });

  it("counts in base 32, as React writes the counter", () => {
    expect(moved("id", "_r_s_")).toBe("_r_v_");
    expect(moved("id", "_r_v_", 1)).toBe("_r_10_");
    expect(moved("id", "_r_1s_", 4)).toBe("_r_20_");
  });

  it("moves an id inside another library's, as MUI X's tree items and rc-menu's items hold one", () => {
    expect(moved("id", "_r_11_-1.4")).toBe("_r_14_-1.4");
    expect(moved("data-menu-id", "rc-menu-uuid-_r_1_-3")).toBe("rc-menu-uuid-_r_4_-3");
    expect(moved("clip-path", "url(#_r_a_-clip-path)")).toBe("url(#_r_d_-clip-path)");
  });

  it("moves every id an attribute refers to", () => {
    expect(renumber("aria-labelledby", "_r_2_ _r_3_", 3)).toEqual({
      value: "_r_5_ _r_6_",
      moved: [
        { framework: "react", id: "_r_2_" },
        { framework: "react", id: "_r_3_" },
      ],
    });
  });

  it("leaves an id React wrote while hydrating, which names a place in the tree and counts nothing", () => {
    expect(renumber("id", "_R_1l6_", 3)).toEqual({ value: "_R_1l6_", moved: [] });
    expect(renumber("id", ":R1aH1:", 3)).toEqual({ value: ":R1aH1:", moved: [] });
  });
});

describe("Angular Material's id generator", () => {
  it("moves a component's counter, as on the users admin's filter field", () => {
    expect(renumber("for", "mat-input-0", 3)).toEqual({
      value: "mat-input-3",
      moved: [{ framework: "angular_material", id: "mat-input-0" }],
    });
  });

  it("keeps the suffix a component adds to its id, as the checkbox's input has", () => {
    expect(renumber("id", "mat-mdc-checkbox-3-input", 3)).toEqual({
      value: "mat-mdc-checkbox-6-input",
      moved: [{ framework: "angular_material", id: "mat-mdc-checkbox-3" }],
    });
  });

  it("moves the CDK's described-by message's counter, not its service's number", () => {
    expect(renumber("aria-describedby", "cdk-describedby-message-ng-1-2", 3)).toEqual({
      value: "cdk-describedby-message-ng-1-5",
      moved: [{ framework: "angular_material", id: "cdk-describedby-message-ng-1-2" }],
    });
  });

  it("leaves a class with a number in it, such as Material's elevation", () => {
    expect(renumber("class", "mat-shadow-2", 3)).toEqual({ value: "mat-shadow-2", moved: [] });
  });

  it("leaves an id with no number, and one a person wrote", () => {
    expect(moved("id", "cdk-overlay-container")).toBe("cdk-overlay-container");
    expect(moved("id", "checkbox-3")).toBe("checkbox-3");
  });
});

describe("Element Plus's useId", () => {
  it("moves the counter and the prefix a page load draws, as on the deliveries' search field", () => {
    expect(renumber("id", "el-id-1385-13", 3)).toEqual({
      value: "el-id-1388-16",
      moved: [{ framework: "element_plus", id: "el-id-1385-13" }],
    });
    expect(moved("for", "el-id-1385-12")).toBe("el-id-1388-15");
    expect(moved("aria-controls", "el-id-1385-5")).toBe("el-id-1388-8");
  });

  it("keeps the prefix below 10000, as the draw does", () => {
    expect(moved("id", "el-id-9998-0")).toBe("el-id-1-3");
  });

  it("moves the prefix on the element the poppers are put in", () => {
    expect(renumber("id", "el-popper-container-1385", 3)).toEqual({
      value: "el-popper-container-1388",
      moved: [{ framework: "element_plus", id: "el-popper-container-1385" }],
    });
  });

  it("leaves the classes a table numbers its columns in, and an id a person wrote", () => {
    expect(renumber("class", "el-table_1_column_2", 3)).toEqual({
      value: "el-table_1_column_2",
      moved: [],
    });
    expect(moved("id", "el-id-form")).toBe("el-id-form");
    expect(moved("id", "delivery-12")).toBe("delivery-12");
  });
});
