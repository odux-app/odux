import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

export default {
  // The sidebar's user menu shows the user's name and email. Their first
  // name is passed too, as apps commonly pass it, and the emails that
  // greet Dana keep it: a shared inbox reads the same for anyone.
  viewer: {
    attributes: {
      name: { from: "Dana Whitfield", to: "Kofi Mensah" },
      firstName: { from: "Dana", to: "Kofi" },
      email: { from: "dana@fernhill.io", to: "kofi@fernhill.io" },
    },
    shown: [
      { from: "Dana Whitfield", to: "Kofi Mensah" },
      { from: "dana@fernhill.io", to: "kofi@fernhill.io" },
    ],
    // The emails that greet Dana are records: they read the same for Kofi.
    steps: ["user-menu"],
  },
  relabel: {
    "nav-inbox": { from: "Inbox", to: "Primary inbox" },
    "nav-sent": { from: "Sent", to: "Sent items" },
    "nav-trash": { from: "Trash", to: "Bin" },
    unreads: { from: "Unreads", to: "Unread" },
    search: {
      from: "Type to search...",
      to: "Search mail...",
      restyle: [{ from: "bg-background", to: "bg-sidebar" }],
    },
    // Its label is the signed-in user's name and email, which change with the user.
    "user-menu": null,
    "toggle-sidebar": { from: "Toggle Sidebar", to: "Toggle sidebar" },
    "all-inboxes": {
      from: "All Inboxes",
      to: "All inboxes",
      restyle: [{ from: "hover:text-foreground", to: "hover:text-sidebar-accent-foreground" }],
    },
    // An email's label is the email itself: its sender, date, subject and
    // first lines, which no release rewords.
    "email-3": null,
    "email-10": null,
    "email-60": null,
    "email-110": null,
  },
  // All 120 emails, the list a team virtualizes once an inbox gets slow.
  virtualize: {
    list: "[data-slot=sidebar-group-content]:has(> a)",
    steps: ["email-3", "email-10", "email-60", "email-110"],
  },
  // Ten emails that arrived after the guide was written, newest first. Each
  // reads: sender, time, subject, preview. Email 3 moves down to row 13.
  newRows: {
    list: "[data-slot=sidebar-group-content]:has(> a)",
    rows: [
      [
        "Amara Okafor",
        "4:05 PM",
        "Contract redlines from legal",
        "Legal sent back the Northgate MSA with three redlines.\nThe liability cap is the only one I think we need to push on.",
      ],
      [
        "Lukas Becker",
        "3:47 PM",
        "Standup moved to 10:30 tomorrow",
        "The design review runs long on Thursdays, so standup moves to 10:30.\nSame link as always.",
      ],
      [
        "Mei Chen",
        "3:20 PM",
        "Draft: release notes for 4.2",
        "First pass at the release notes is in the doc.\nCould you check the wording on the import changes?",
      ],
      [
        "Carlos Ruiz",
        "2:58 PM",
        "Invoice 4471 is overdue",
        "Finance flagged invoice 4471 as 30 days overdue.\nDo you know who owns the Ridgeway account now?",
      ],
      [
        "Sofia Rossi",
        "2:31 PM",
        "Usability sessions booked",
        "Five sessions are booked for next week, Tuesday to Thursday.\nI added you as an optional observer on two of them.",
      ],
      [
        "Daniel Kim",
        "2:12 PM",
        "On-call handover",
        "Handing over on-call at 6. Two alerts this week, both noise.\nThe runbook has the notes.",
      ],
      [
        "Fatima Haddad",
        "1:44 PM",
        "Offsite venue shortlist",
        "Three venues made the shortlist, all within an hour of the office.\nVotes close on Friday.",
      ],
      [
        "Jonas Lindqvist",
        "1:15 PM",
        "Bug bash results",
        "We logged 41 bugs in the bash, 6 of them blockers.\nThe board is sorted by area if you want to take a look.",
      ],
      [
        "Grace Mensah",
        "12:52 PM",
        "Customer call recap: Halden",
        "Halden wants SSO before they expand to the EU team.\nI said we would come back with a date next week.",
      ],
      [
        "Ravi Shah",
        "12:20 PM",
        "Lunch and learn on Friday",
        "This Friday is a lunch and learn on accessibility testing.\nFood arrives at noon in the big room.",
      ],
    ].map((text) => ({ text })),
  },
  // Each named section a step sits in, reworded as a release rewords a
  // heading, for the rename-section mutation.
  sections: [{ from: "breadcrumb", to: "You are here" }],
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
