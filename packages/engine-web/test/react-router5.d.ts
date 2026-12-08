// React Router 5 ships no types. This is as much of it as the route tests
// use: the app is real, and only its types are written by hand.
declare module "react-router5" {
  import type { ComponentType, ReactNode } from "react";

  export const BrowserRouter: ComponentType<{ children?: ReactNode }>;
  export const Switch: ComponentType<{ children?: ReactNode }>;
  export const Route: ComponentType<{
    path?: string;
    exact?: boolean;
    render?: (props: { match: { path: string } }) => ReactNode;
  }>;
}
