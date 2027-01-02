type MermaidRenderer = Pick<
  (typeof import("mermaid"))["default"],
  "initialize" | "render"
>;
type DomPurify = (typeof import("dompurify"))["default"];

let rendererPromise: Promise<{
  mermaid: MermaidRenderer;
  DOMPurify: DomPurify;
}> | null = null;

export function loadMermaidRenderer() {
  if (!rendererPromise) {
    rendererPromise = Promise.all([import("mermaid"), import("dompurify")])
      .then(([mermaidModule, purifyModule]) => ({
        mermaid: mermaidModule.default,
        DOMPurify: purifyModule.default,
      }))
      .catch((error: unknown) => {
        rendererPromise = null;
        throw error;
      });
  }
  return rendererPromise;
}
