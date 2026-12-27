import type { Plugin } from "vitest/config";

// A stand-in for odux's API on the test server, which gives every request
// the answer its test last wrote for it. The runtime's tests are of what the
// runtime does with an answer. What the API answers is its own tests'.
//
// A test's API is at `<base><id>`, and the runtime asks it at `/v1/flows`
// below that. `<base><id>/answer/<an answer>` says what it answers from then
// on, and `<base><id>/asked` what it has been asked.
//
// The answer is one the test sets, never the next of a list: a browser asks
// again, more than once, when a connection drops with nothing sent.

/** Where the stand-in is served, below the test server's own address. */
export const apiBase = "/odux-test-api/";

/**
 * One answer: a status and a body, or the connection dropped with nothing
 * sent, as a network that fails does, or held open with nothing sent, as a
 * network does that swallows a request.
 */
export type Answer =
  | {
      readonly status: number;
      readonly body: string;
      /** Headers of its own, beside `Content-Type: application/json`. */
      readonly headers?: Readonly<Record<string, string>>;
    }
  | "drop"
  | "hang";

/** One request, as the stand-in got it. */
export interface Asked {
  /** What followed the path: `?key=…&schema=…`. */
  readonly search: string;
  /** The cookies sent with it, or null where none were. */
  readonly cookie: string | null;
}

/** Serves the stand-in from the server the tests run on. */
export function testApi(): Plugin {
  const askedOf = new Map<string, Asked[]>();
  const answerOf = new Map<string, Answer>();
  return {
    name: "odux:test-api",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const url = new URL(request.url ?? "", "http://test");
        if (!url.pathname.startsWith(apiBase)) {
          next();
          return;
        }
        const [id = "", second = "", ...rest] = url.pathname.slice(apiBase.length).split("/");
        const asked = askedOf.get(id) ?? [];
        askedOf.set(id, asked);
        response.setHeader("Content-Type", "application/json");
        response.setHeader("Cache-Control", "no-store");

        const [third = ""] = rest;
        if (second === "asked" && rest.length === 0) {
          response.end(JSON.stringify(asked));
          return;
        }
        if (second === "answer" && rest.length === 1) {
          answerOf.set(id, JSON.parse(Buffer.from(third, "base64url").toString()) as Answer);
          response.end("{}");
          return;
        }
        if (`${second}/${rest.join("/")}` !== "v1/flows") {
          response.statusCode = 404;
          response.end(JSON.stringify({ error: { code: "not_found" } }));
          return;
        }

        const answer = answerOf.get(id);
        asked.push({ search: url.search, cookie: request.headers.cookie ?? null });
        if (answer === undefined || answer === "drop") {
          request.socket.destroy();
          return;
        }
        // Nothing is ever sent: the browser's side gives up, or the server closes.
        if (answer === "hang") return;
        response.statusCode = answer.status;
        response.removeHeader("Cache-Control");
        for (const [name, value] of Object.entries(answer.headers ?? {})) {
          response.setHeader(name, value);
        }
        response.end(answer.body);
      });
    },
  };
}
