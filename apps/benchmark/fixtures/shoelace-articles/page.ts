import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

export default {
  // The header's menu button is named after whoever is signed in.
  viewer: {
    attributes: {
      name: { from: "Jonas Pellegrini", to: "Amina Sesay" },
      email: { from: "jonas@saltmarsh.example", to: "amina@saltmarsh.example" },
    },
    shown: [{ from: "Jonas Pellegrini", to: "Amina Sesay" }],
    steps: ["user-menu"],
  },
  // What Shoelace's components are worded in, besides the attributes a
  // browser names an element by: label on a field, an icon and an icon
  // button, and content on a tooltip.
  labelAttributes: ["label", "content"],
  relabel: {
    search: { from: "Search articles", to: "Search the help centre" },
    // The button reads the signed-in user's name, which no release rewords.
    "user-menu": null,
    "nav-settings": { from: "Settings", to: "Setup" },
    "nav-categories": { from: "Categories", to: "Article categories" },
    "crumb-articles": { from: "Articles", to: "All articles" },
    undo: { from: "Undo", to: "Undo change" },
    bold: { from: "Bold", to: "Strong" },
    title: { from: "Title", to: "Article title" },
    category: { from: "Category", to: "Section" },
    published: { from: "Published", to: "Visible to customers" },
    // No step here has a restyle: a Shoelace component's own element has no
    // class to swap. Its look is an attribute, variant="primary", and the
    // classes are on the parts inside its shadow root.
    save: { from: "Save changes", to: "Save article" },
    "card-settings": {
      from: "Settings",
      to: "Link settings",
      lookalikes: "sl-card sl-icon-button",
    },
    "card-preview": {
      from: "Preview",
      to: "Open preview",
      lookalikes: "sl-card sl-button",
    },
  },
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
