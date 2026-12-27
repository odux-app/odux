/**
 * Whether an address is one a flow's link may open: in full, over https,
 * with a host, and no space in it anywhere. The schema says the same
 * (`ResourceLink` in `@odux/flow-schema`, whose pattern this is), and the
 * API holds a flow to it when it is published. It is held when a flow is
 * read and again where the link is drawn: `javascript:` in a link would run
 * in the customer's page.
 */
export function overHttps(address: string): boolean {
  return /^https:\/\/[^\s/?#]+[^\s]*$/.test(address);
}
