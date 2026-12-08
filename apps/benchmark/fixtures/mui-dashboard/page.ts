import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

export default {
  // The sidebar's footer shows the user's name and email, beside the
  // options menu.
  viewer: {
    attributes: {
      name: { from: "Riley Carter", to: "Kofi Mensah" },
      email: { from: "riley@email.com", to: "kofi@email.com" },
    },
    shown: [
      { from: "Riley Carter", to: "Kofi Mensah" },
      { from: "riley@email.com", to: "kofi@email.com" },
    ],
  },
  relabel: {
    "company-select": { from: "Select company", to: "Switch company" },
    home: { from: "Home", to: "Overview" },
    analytics: { from: "Analytics", to: "Site analytics" },
    clients: { from: "Clients", to: "Customers" },
    settings: { from: "Settings", to: "Workspace settings" },
    "get-discount": {
      from: "Get the discount",
      to: "Claim the discount",
      restyle: [{ from: "MuiButton-contained", to: "MuiButton-outlined" }],
    },
    "user-options": { from: "Open menu", to: "Open account menu" },
    search: { from: "search", to: "Search" },
    // Its label is the date picked, which the user changes, not a release.
    "date-range": null,
    notifications: { from: "Open notifications", to: "Show notifications" },
    // An icon button with no name and no text.
    "color-mode": null,
    "get-insights": {
      from: "Get insights",
      to: "Get more insights",
      restyle: [{ from: "MuiButton-contained", to: "MuiButton-outlined" }],
    },
    "select-all": { from: "Select all rows", to: "Select every row" },
    "page-title-header": { from: "Page Title", to: "Page title" },
    "select-row": {
      from: "Select row",
      to: "Select this row",
      lookalikes: "input[name=select_row]",
    },
    // A cell that shows a row's data, which no release rewords.
    "row-page-title": null,
    "next-page": { from: "Go to next page", to: "Go to the next page" },
    "tree-blog": { from: "Blog", to: "Blog posts" },
  },
  // Two pages launched since the guide was written, at the top of the grid
  // sorted newest first. Each row reads: page title, status, users, event
  // count, views per user, average time. Two, so the rows below keep their
  // even and odd stripes, as MUI restripes them.
  newRows: {
    list: "[role=rowgroup]:has(> [data-id])",
    rows: [
      {
        key: "22",
        text: ["Pricing Page - Annual Plans", "Online", "98540", "4120", "11.3", "1m 55s"],
      },
      { key: "21", text: ["Onboarding Checklist", "Online", "45210", "2875", "6.4", "3m 05s"] },
    ],
  },
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
