// What the runtime does once the loader has loaded it: mounts the host,
// takes what the app says of its user, and plays the flows the loader was
// given, and then each list it is given after that.
import type { Answer } from "./flows/answer.ts";
import { takeCalls } from "./player/calls.ts";
import { loadedFrom, type Loaded } from "./flows/flows.ts";
import { handoffOn } from "./loader/handoff.ts";
import { mountHost, type Host } from "./ui/host.ts";
import { play, type PlayOptions, type Player } from "./player/player.ts";
import type { User } from "./player/targeting.ts";

/** The runtime, started on a page. */
export interface Started {
  /** The host the runtime mounted, where odux's UI is drawn. */
  readonly host: Host;
  /**
   * The flows it has to play, as the loader was last given them, and whether
   * the API gave them to this page or an earlier page left them in the
   * browser. Flows that hold something this runtime doesn't know are left
   * out.
   */
  readonly flows: Promise<Loaded>;
  /**
   * The guides being played, once the flows are in, or undefined where the
   * page has had none to play yet.
   */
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
 * **A page that stays open plays what the API answers now.** The loader
 * asks again every minute (loader.ts) and says each answer here, and the
 * player takes its flows in place of the ones it had (`update` in
 * player.ts): a flow published since the page loaded starts, one that was
 * changed is drawn again, and one that was taken down goes, with no page
 * load. An answer with the flows the page already has changes nothing on
 * screen.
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
  // How far the API's clock is ahead of the device's, by the last answer that said.
  let ahead = 0;
  takeCalls(view, {
    identify(next) {
      user = next;
      playing?.identify(next);
    },
  });
  /** Plays an answer's flows: the page's first, or in place of the ones it had. */
  const take = (answer: Answer): Loaded => {
    const loaded = loadedFrom(answer);
    ahead = loaded.ahead ?? ahead;
    if (playing) playing.update(loaded.flows);
    else if (loaded.flows.length > 0) {
      playing = play(host, loaded.flows, {
        ...options,
        // The API's clock, counted on by the device's.
        now: () => Date.now() + ahead,
        ...(user ? { user } : {}),
      });
    }
    return loaded;
  };
  let flows = handoff.flows.then(take);
  // Each after the one before it: the loader may say an answer twice, and never out of order.
  handoff.fresh = (answer) => {
    flows = flows.then(() => take(answer));
  };
  const started: Started = {
    host,
    get flows() {
      return flows;
    },
    get player() {
      return flows.then(() => playing);
    },
  };
  handoff.started = started;
  return started;
}
