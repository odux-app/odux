// Backbone ships no types. This is as much of it as the route tests use: the
// router is real, and only its types are written by hand.
declare module "backbone" {
  const Backbone: {
    Router: {
      /** `routes` maps each route, as `search/:query`, to the name of its handler. */
      extend(options: { routes: Record<string, string> }): new () => unknown;
    };
    history: {
      start(options?: { pushState?: boolean; root?: string }): void;
      stop(): void;
      navigate(fragment: string, options?: { trigger: boolean }): void;
      /** One for each route every router declared. It is never emptied. */
      handlers: unknown[];
    };
  };
  export default Backbone;
}
