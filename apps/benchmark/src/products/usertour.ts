import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Guides, RealProduct } from "./product.ts";

// Usertour (https://github.com/usertour/usertour), the one real product
// whose terms leave no doubt: open source, MIT for the community edition,
// run on our own machine. products/usertour/README.md says how to run it
// and what was read.

const folder = new URL("../../products/usertour/", import.meta.url);

/** Where the local Usertour is and what was set up in it, written by setup-usertour.ts. */
export interface UsertourLocal {
  /** Its address: `http://localhost:8011`. */
  readonly base: string;
  /** The environment's Usertour.js token, which the page's snippet passes to `init`. */
  readonly environmentToken: string;
  /** Its v2 API, to make the guides and read what it reports. */
  readonly api: {
    readonly projectId: string;
    readonly environmentId: string;
    readonly token: string;
  };
  /** The admin account the setup made, to sign in to its dashboard. */
  readonly admin: { readonly email: string; readonly password: string };
  readonly guides: Guides;
}

/** The file the setup writes, kept out of git: it holds this machine's tokens. */
export const localFile = fileURLToPath(new URL("local.json", folder));

async function readLocal(): Promise<UsertourLocal> {
  const text = await readFile(localFile, "utf8").catch(() => {
    throw new Error(
      `${localFile} isn't there. Start Usertour and run \`pnpm --filter @odux/benchmark ` +
        "usertour:setup` first, as products/usertour/README.md says.",
    );
  });
  return JSON.parse(text) as UsertourLocal;
}

/**
 * The user attribute that names the one guide with a URL rule that may
 * start for a user (`only` in RealProduct's install). The setup gives each
 * such guide a second condition on it, beside its URL rule.
 */
export const onlyGuide = "bench_guide";

interface UsertourJs {
  start(contentId: string): Promise<boolean>;
}

/** How long `start` may take to answer. It asks the server, which is on this machine. */
const startTimeout = 10_000;

/** Usertour as set up on this machine. */
export async function usertour(): Promise<RealProduct> {
  const local = await readLocal();
  const loader = await readFile(new URL("loader.js", folder), "utf8");
  // The self-hosted configuration from Usertour's docs (open-source/usertourjs),
  // which goes in the head, before the snippet.
  const config = {
    WS_URI: `${local.base}/`,
    ASSETS_URI: `${local.base}/sdk`,
    USERTOURJS_ES2020_URL: `${local.base}/sdk/es2020/usertour.js`,
    USERTOURJS_LEGACY_URL: `${local.base}/sdk/legacy/usertour.iife.js`,
  };
  const head = `<script>window.USERTOURJS_ENV_VARS = ${JSON.stringify(config)};</script>`;
  return {
    name: "usertour",
    origins: [local.base],
    guides: local.guides,
    // The snippet goes just before </body>, as the installation guide says,
    // then `init` with the environment's token and `identify` with the
    // user, who carries the one guide that may start by its URL rule.
    install: (html, user, only) => {
      const attributes = only ? `, ${JSON.stringify({ [onlyGuide]: only })}` : "";
      const snippet =
        `<script>\n${loader}\nusertour.init(${JSON.stringify(local.environmentToken)});\n` +
        `usertour.identify(${JSON.stringify(user)}${attributes});\n</script>`;
      if (!html.includes("</head>") || !html.includes("</body>")) {
        throw new Error("The fixture's HTML has no </head> or </body> to install the snippet at.");
      }
      return html.replace("</head>", `${head}</head>`).replace("</body>", `${snippet}</body>`);
    },
    // `usertour.start(contentId)` resolves to true once the content has
    // started, and to false where it wasn't found or the server couldn't be
    // asked (Usertour's docs, usertourjs-reference/content/start).
    start: async (page, guide) => {
      const started = await page.evaluate(
        ([id, timeout]) =>
          Promise.race([
            (window as unknown as { usertour: UsertourJs }).usertour.start(id),
            new Promise<string>((resolve) => {
              setTimeout(() => resolve("no answer"), timeout);
            }),
          ]),
        [guide, startTimeout] as const,
      );
      if (started !== true) {
        throw new Error(
          `usertour.start("${guide}") came to ${String(started)}, not true. Is Usertour running ` +
            `at ${local.base}, and is the guide published there?`,
        );
      }
    },
    // Usertour ends a session whose tooltip never found its target, or
    // found it hidden, as `tooltip_target_missing`. Its author sees that on
    // the session, in the dashboard and through the API. The list is read
    // newest first, back to the given time.
    reported: async (since) => {
      const users = new Set<string>();
      const { projectId, environmentId, token } = local.api;
      let next: string | null =
        `/v2/projects/${projectId}/environments/${environmentId}/sessions?limit=100&orderBy=-createdAt`;
      while (next) {
        const response = await fetch(`${local.base}${next}`, {
          headers: { authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error(`Usertour's sessions came to ${response.status}.`);
        const page = (await response.json()) as {
          results: { userId: string; createdAt: string; endReason: string | null }[];
          next: string | null;
        };
        for (const { userId, createdAt, endReason } of page.results) {
          if (new Date(createdAt) < since) return users;
          if (endReason === "tooltip_target_missing") users.add(userId);
        }
        next = page.next;
      }
      return users;
    },
    // What Usertour.js 0.8.5 draws: everything inside #usertour-widget, the
    // tooltip as a surface, and its arrow as an svg in a span beside the
    // surface's shell.
    drawn: {
      root: "#usertour-widget",
      bubble: "#usertour-widget .usertour-widget-surface",
      arrow: "#usertour-widget .usertour-widget-surface > span > svg",
    },
  };
}
