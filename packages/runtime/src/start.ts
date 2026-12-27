// What the runtime does once the loader has loaded it: mounts the host,
// takes what the app says of its user, and plays the flows the loader was
// given.
import { takeCalls } from "./calls.ts";
import { loadedFrom, type Loaded } from "./flows.ts";
import { handoffOn } from "./handoff.ts";
import { mountHost, type Host } from "./host.ts";
import { play, type PlayOptions, type Player } from "./player.ts";
import type { User } from "./targeting.ts";

/** The runtime, started on a page. */
export interface Started {
  /** The host the runtime mounted, where odux's UI is drawn. */
  readonly host: Host;
  /**
   * The flows it has to play, and whether the API gave them to this page or
   * an earlier page left them in the browser. Flows that hold something this
   * runtime doesn't know are left out.
   */
  readonly flows: Promise<Loaded>;
  /** The guide being played, once the flows are in, or undefined where there are none to play. */
  readonly player: Promise<Player | undefined>;
}

/**
 * What `start` takes: what the player takes, but for the user, who is the
 * app's to name, and the time, which is the API's.
 */
export type StartOptions = Omit<PlayOptions, "user" | "now">;

/**
 * Starts the runtime on a page the loader has run on (loader.ts), or does
 * nothing where none has: the flows are the ones the loader was given, and
 * nothing is asked again.
 *
 * The app says who its user is with one line of its own, before this has
 * loaded or after (calls.ts). What it has said by the time the flows are in
 * is who the guide starts for, and what it says later the player is told.
 *
 * The time a flow's start and stop dates are held to is the API's, as far
 * as it gave it with the flows: the device's clock, put right by how far the
 * API's was ahead of it then (answer.ts). A laptop whose clock is a day
 * ahead doesn't start a launch's guide a day early.
 *
 * A second copy of the runtime on the page starts nothing: it is handed
 * what the first one started.
 */
export function start(view: Window, options: StartOptions = {}): Started | undefined {
  const handoff = handoffOn(view);
  if (!handoff) return undefined;
  if (handoff.started) return handoff.started as Started;

  const host = mountHost(view.document);
  let user: User | undefined;
  let playing: Player | undefined;
  takeCalls(view, {
    identify(next) {
      user = next;
      playing?.identify(next);
    },
  });
  const flows = handoff.flows.then(loadedFrom);
  const player = flows.then((loaded) => {
    if (loaded.flows.length === 0) return undefined;
    playing = play(host, loaded.flows, {
      ...options,
      // The API's clock, counted on by the device's.
      now: () => Date.now() + (loaded.ahead ?? 0),
      ...(user ? { user } : {}),
    });
    return playing;
  });
  const started: Started = { host, flows, player };
  handoff.started = started;
  return started;
}
