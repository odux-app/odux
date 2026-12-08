import { cdp } from "vitest/browser";

// Asks Chromium's own accessibility tree, over the DevTools protocol, what
// role and name it gives an element. The tests check every fixture against
// it, so a fixture can't encode a wrong belief about what a screen reader
// hears: if the extractors and Chromium disagree, one of them is wrong, and
// the fixture has to say why it isn't ours.

/** The parts of a DevTools DOM node the lookup reads. */
interface DomNode {
  readonly backendNodeId: number;
  readonly attributes?: string[];
  readonly children?: DomNode[];
  readonly shadowRoots?: DomNode[];
  readonly contentDocument?: DomNode;
}

/** What Chromium says, in the terms computeRole and computeAccessibleName use. */
export interface ChromiumView {
  readonly role: string | undefined;
  readonly name: string | undefined;
}

const marker = "data-chromium-lookup";

export async function chromiumView(element: Element): Promise<ChromiumView> {
  const session = cdp();
  // Unique, so a fixture in another test file running alongside can't match.
  const id = crypto.randomUUID();
  element.setAttribute(marker, id);
  try {
    const { root } = await session.send("DOM.getDocument", { depth: -1, pierce: true });
    const node = find(root, id);
    if (!node) throw new Error("Chromium's DOM doesn't have the element");
    const { nodes } = await session.send("Accessibility.getPartialAXTree", {
      backendNodeId: node.backendNodeId,
      fetchRelatives: false,
    });
    const ax = nodes.find((n) => n.backendDOMNodeId === node.backendNodeId);
    if (!ax || ax.ignored) return { role: undefined, name: undefined };
    const name = String(ax.name?.value ?? "")
      .replace(/\s+/g, " ")
      .trim();
    return { role: ariaTerms(String(ax.role?.value ?? "")), name: name || undefined };
  } finally {
    element.removeAttribute(marker);
  }
}

function find(node: DomNode, id: string): DomNode | undefined {
  const attributes = node.attributes ?? [];
  for (let i = 0; i < attributes.length; i += 2) {
    if (attributes[i] === marker && attributes[i + 1] === id) return node;
  }
  const inner = [...(node.children ?? []), ...(node.shadowRoots ?? [])];
  if (node.contentDocument) inner.push(node.contentDocument);
  for (const child of inner) {
    const found = find(child, id);
    if (found) return found;
  }
  return undefined;
}

/** Chromium's role names where ARIA's differ, and no role where ARIA has none. */
function ariaTerms(role: string): string | undefined {
  if (role === "image") return "img";
  if (role === "" || role === "generic" || role === "none") return undefined;
  // Capitalized roles are Chromium's own, for elements ARIA has no role for:
  // LabelText for <label>, Date for <input type=date>.
  return /^[A-Z]/.test(role) ? undefined : role;
}
