// What a served test page loads, as one classic script in its `<head>`: the
// runtime, bundled as a customer's page would get it, mounted at once. It
// leaves what the test reads on the page's window.
import { mountHost, type Host } from "../../src/index.ts";

/** Something the page's policy refused. */
export interface Refused {
  /** What was refused, as "directive blocked": "style-src-elem inline". */
  what: string;
  /** The element it was refused on, or the document where the browser names none. */
  on: EventTarget | null;
}

/** What a served test page leaves on its window, as `oduxTest`. */
export interface TestPage {
  /** Everything the page's policy has refused so far. */
  refused: Refused[];
  /** Whether the page had a `<body>` when the runtime mounted. */
  bodyAtMount: boolean;
  host: Host;
}

declare global {
  interface Window {
    oduxTest?: TestPage;
  }
}

// Before the mount, so that what the mount is refused is heard.
const refused: Refused[] = [];
document.addEventListener("securitypolicyviolation", (event) => {
  refused.push({ what: `${event.effectiveDirective} ${event.blockedURI}`, on: event.target });
});

const body: HTMLElement | null = document.body;
window.oduxTest = { refused, bodyAtMount: body !== null, host: mountHost(document) };
