// What a served test page loads, as one classic script in its `<head>`: the
// runtime, bundled as a customer's page would get it, mounted at once. It
// leaves what the test reads on the page's window.
import type {
  BannerStep,
  BeaconStep,
  ChecklistStep,
  ModalStep,
  ResourceCentreStep,
  TooltipStep,
} from "@odux/flow-schema";
import {
  mountHost,
  play,
  showBanner,
  showBeacon,
  showChecklist,
  showModal,
  showResources,
  showTooltip,
  type Banner,
  type BannerOptions,
  type Beacon,
  type Checklist,
  type ChecklistOptions,
  type Host,
  type Modal,
  type ModalOptions,
  type PlayOptions,
  type Player,
  type Resources,
  type ResourcesOptions,
  type Tooltip,
} from "../../src/index.ts";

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
  /** Shows a tooltip step with the page's own copy of the runtime, the one its policy applies to. */
  show(step: TooltipStep): Tooltip;
  /** Shows a modal step with the page's own copy of the runtime. */
  showModal(step: ModalStep, options?: ModalOptions): Modal;
  /** Shows a beacon step with the page's own copy of the runtime. */
  showBeacon(step: BeaconStep): Beacon;
  /** Shows a banner step with the page's own copy of the runtime. */
  showBanner(step: BannerStep, options?: BannerOptions): Banner;
  /** Shows a checklist step with the page's own copy of the runtime. */
  showChecklist(step: ChecklistStep, options?: ChecklistOptions): Checklist;
  /** Shows a resource centre step with the page's own copy of the runtime. */
  showResources(step: ResourceCentreStep, options?: ResourcesOptions): Resources;
  /** Plays flows with the page's own copy of the runtime. */
  play(flows: readonly unknown[], options?: PlayOptions): Player;
  /**
   * The modal asked for from the `<head>`, before the page had a `<body>`,
   * on a page whose address ends `?welcome`.
   */
  early?: Modal;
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
const host = mountHost(document);
window.oduxTest = {
  refused,
  bodyAtMount: body !== null,
  host,
  show: (step) => showTooltip(host, step),
  showModal: (step, options) => showModal(host, step, options),
  showBeacon: (step) => showBeacon(host, step),
  showBanner: (step, options) => showBanner(host, step, options),
  showChecklist: (step, options) => showChecklist(host, step, options),
  showResources: (step, options) => showResources(host, step, options),
  play: (flows, options) => play(host, flows, options),
};
if (location.search === "?welcome") {
  window.oduxTest.early = showModal(host, {
    type: "modal",
    id: "welcome",
    title: "Welcome",
    body: "Asked for before the page had a body.",
  });
}
