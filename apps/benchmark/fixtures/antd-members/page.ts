import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

export default {
  relabel: {
    dashboard: { from: "Dashboard", to: "Overview" },
    events: { from: "Events", to: "Events calendar" },
    "all-members": { from: "All members", to: "Member list" },
    files: { from: "Files", to: "Documents" },
    // A clickable div with only an arrow icon in it, and no name.
    "collapse-sider": null,
    reload: {
      from: "Reload",
      to: "Refresh",
      restyle: [{ from: "ant-btn-color-primary", to: "ant-btn-color-dangerous" }],
    },
    search: { from: "Search members", to: "Search by name" },
    // An icon button named only by its icon's name, search, which Ant
    // Design writes and no release rewords.
    "search-button": null,
    "select-all": { from: "Select current page", to: "Select all on this page" },
    "select-row": {
      from: "Select row",
      to: "Select member",
      lookalikes: "tbody .ant-checkbox-input",
    },
    // A link that shows a record's data, which no release rewords.
    "member-name": null,
    invite: {
      from: "Invite",
      to: "Send an invite to",
      lookalikes: "tbody .ant-space-item:first-child > a",
    },
    delete: {
      from: "Delete",
      to: "Remove",
      lookalikes: "tbody .ant-space-item:last-child > a",
    },
    "next-page": { from: "Next Page", to: "Next page" },
  },
  // Two members who joined since the guide was written, at the top of the
  // list sorted newest first. Each row reads: name, age, address, its tags,
  // the invite link and Delete. Each is drawn from the row whose slot it
  // takes, so the first has two tags, as Maya Okafor's row does, and the
  // second one, as Tom Hargreaves' does.
  newRows: {
    list: "tbody.ant-table-tbody",
    rows: [
      {
        key: "1192",
        text: [
          "Aiden Walsh",
          "15",
          "6 Sion Hill, Bristol",
          "JUNIOR",
          "COX",
          "Invite Aiden Walsh",
          "Delete",
        ],
      },
      {
        key: "1190",
        text: [
          "Nora Kim",
          "27",
          "33 Picton Street, Bristol",
          "NOVICE",
          "Invite Nora Kim",
          "Delete",
        ],
      },
    ],
  },
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
