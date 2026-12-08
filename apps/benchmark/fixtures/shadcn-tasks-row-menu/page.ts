import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

export default {
  // shadcn-tasks' route, with row 3's menu open.
  route: { path: "projects/:slug/tasks", slugs: ["checkout-redesign", "mobile-app"] },
  relabel: {
    edit: { from: "Edit", to: "Edit task" },
    "make-copy": { from: "Make a copy", to: "Duplicate" },
    favorite: { from: "Favorite", to: "Add to favorites" },
    labels: { from: "Labels", to: "Tags" },
    delete: { from: "Delete", to: "Delete task" },
  },
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
