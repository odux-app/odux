import { describe, expect, it } from "vitest";
import { rewriteKind } from "./rewrite-kind.ts";

describe("rewriteKind", () => {
  // shadcn's Tasks example capitalises Add Task; a copy pass lowers it.
  it("keeps the words when only the case changes", () => {
    expect(rewriteKind("Add Task", "Add task")).toBe("keeps_words");
  });

  it("keeps the words when one becomes plural", () => {
    expect(rewriteKind("Add member", "Add members")).toBe("keeps_words");
    expect(rewriteKind("Recipient:", "Recipients:")).toBe("keeps_words");
  });

  // Semantic UI's inbox: three dots become an ellipsis character.
  it("keeps the words when only the punctuation changes", () => {
    expect(rewriteKind("Search mail...", "Search mail…")).toBe("keeps_words");
  });

  it("adds a word when every old word stays", () => {
    expect(rewriteKind("Save", "Save changes")).toBe("adds_words");
    expect(rewriteKind("Go to next page", "Go to the next page")).toBe("adds_words");
  });

  // Favorite → Add to favorites keeps "favorite" as a plural, and adds two.
  it("adds words when an old one stays only as a plural", () => {
    expect(rewriteKind("Favorite", "Add to favorites")).toBe("adds_words");
  });

  it("swaps a word when one is gone", () => {
    expect(rewriteKind("Delete invoice", "Remove invoice")).toBe("swaps_words");
    expect(rewriteKind("Customers", "Clients")).toBe("swaps_words");
  });

  // Make a copy → Duplicate drops words as well as adding one.
  it("swaps when the old words are gone, however many there were", () => {
    expect(rewriteKind("Make a copy", "Duplicate")).toBe("swaps_words");
  });

  // "invoices" and "invoice" are one word, and the second "invoice" in the
  // new label has nothing left to match.
  it("matches each old word once", () => {
    expect(rewriteKind("Invoice", "Invoice invoices")).toBe("adds_words");
  });
});
