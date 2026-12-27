import { apiBase, type Answer, type Asked } from "./api.ts";

// The stand-in for odux's API (api.ts), from the test's side: an API of the
// test's own, which answers what the test last told it to.

/** The API's answer with these flows, under these headers. */
export const listUnder = (
  headers: Readonly<Record<string, string>>,
  ...flows: readonly unknown[]
): Answer => ({ status: 200, body: JSON.stringify({ flows }), headers });

/** The API's answer with these flows. */
export const list = (...flows: readonly unknown[]): Answer => listUnder({}, ...flows);

/**
 * The API's answer with these flows, and what else it says with them: its
 * name for the list (`version`), how long to leave it (`again`), its time.
 */
export const listWith = (
  more: Readonly<Record<string, unknown>>,
  ...flows: readonly unknown[]
): Answer => ({ status: 200, body: JSON.stringify({ flows, ...more }) });

/** The API's answer to a page that has the list it would be sent: the list's name, and no flows. */
export const stillThe = (
  version: string,
  more: Readonly<Record<string, unknown>> = {},
): Answer => ({
  status: 200,
  body: JSON.stringify({ version, ...more }),
});

/** The connection dropped with nothing sent: what a script sees of a network that is gone. */
export const drop: Answer = "drop";

/** The request held with nothing ever sent: what a script sees of a network that swallows it. */
export const hang: Answer = "hang";

/** An API that gives this answer to every request, until it is told another. */
export async function apiThatAnswers(first: Answer) {
  const api = `${location.origin}${apiBase}${crypto.randomUUID()}`;
  /** From now on it answers this: a flow is published or taken down, or the network goes. */
  const answers = async (answer: Answer): Promise<void> => {
    const written = btoa(JSON.stringify(answer))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");
    await fetch(`${api}/answer/${written}`);
  };
  await answers(first);
  return {
    /** Its address, as an install gives it. */
    api,
    answers,
    /** What it has been asked, in order. A browser asks again when a connection drops. */
    asked: async (): Promise<Asked[]> => (await (await fetch(`${api}/asked`)).json()) as Asked[],
  };
}
