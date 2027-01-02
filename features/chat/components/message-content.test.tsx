// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn(),
  theme: "light",
  writeText: vi.fn(),
}));

vi.mock("mermaid", () => ({
  __esModule: true,
  default: {
    initialize: mocks.initialize,
    render: mocks.render,
  },
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: mocks.theme }),
}));

import { MessageContent } from "./message-content";

const FLOWCHART_SOURCE = "flowchart TD\n  USER[User] --> API[API]";
const SEQUENCE_SOURCE =
  "sequenceDiagram\n  Alice->>Bob: Hi\n  Bob-->>Alice: Hello";

function diagramResult(kind: "flowchart" | "sequence") {
  const label = kind === "flowchart" ? "flowchart" : "sequence";
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 160" width="100%" style="max-width:240px"><rect width="240" height="160" fill="none"/><text x="10" y="20">${label} diagram</text><script>window.__xss = 1</script><rect onclick="alert(1)" width="10" height="10"/></svg>`,
    width: 240,
    height: 160,
    diagramType: kind === "flowchart" ? "flowchart-v2" : "sequence",
    warnings: [],
  };
}

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.theme = "light";
  mocks.writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: mocks.writeText },
  });
  URL.createObjectURL = vi.fn(() => "blob:diagram");
  URL.revokeObjectURL = vi.fn();
  mocks.render.mockImplementation(
    async (_id: string, source: string) => {
      if (source.includes("INVALID")) {
        throw new Error("Parse error on line 1");
      }
      return source.trimStart().startsWith("sequenceDiagram")
        ? diagramResult("sequence")
        : diagramResult("flowchart");
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
});

describe("MessageContent Mermaid rendering", () => {
  it("renders a valid flowchart with a sanitized SVG and safe container", async () => {
    const { container } = render(
      <MessageContent content={`Flow:\n\n\`\`\`mermaid\n${FLOWCHART_SOURCE}\n\`\`\``} />,
    );

    await waitFor(() =>
      expect(container.querySelector(".diagram-svg svg")).toBeTruthy(),
    );

    expect(screen.getByText("Flowchart")).toBeTruthy();
    expect(mocks.render).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".diagram-svg script")).toBeNull();
    expect(container.querySelector(".diagram-svg [onclick]")).toBeNull();
    expect(screen.queryByText(/USER\[User\]/)).toBeNull();

    const figure = container.querySelector("figure");
    expect(figure?.className).toContain("max-w-full");
    const viewport = screen.getByLabelText("Flowchart viewport");
    expect(viewport.className).toContain("overflow-auto");
    expect(viewport.className).toContain("max-h-");
  });

  it("renders a sequence diagram with a descriptive header", async () => {
    const { container } = render(
      <MessageContent content={`\`\`\`mermaid\n${SEQUENCE_SOURCE}\n\`\`\``} />,
    );

    await waitFor(() =>
      expect(container.querySelector(".diagram-svg svg")).toBeTruthy(),
    );

    expect(screen.getByText("Sequence Diagram")).toBeTruthy();
    expect(mocks.render).toHaveBeenCalledTimes(1);
  });

  it("renders a friendly error state for invalid Mermaid syntax", async () => {
    render(<MessageContent content={"```mermaid\nINVALID\n```"} />);

    expect(
      await screen.findByText("Could not render this diagram"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "View source" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy source" })).toBeTruthy();
    expect(screen.queryByText("INVALID")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "View source" }));
    expect(screen.getByText("INVALID")).toBeTruthy();
  });

  it("does not attempt to parse an incomplete streaming Mermaid block", async () => {
    const { container, rerender } = render(
      <MessageContent
        content={"Intro\n\n```mermaid\nflowchart TD\n  A --> B"}
      />,
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mocks.render).not.toHaveBeenCalled();
    expect(container.querySelector(".diagram-svg")).toBeNull();
    expect(container.querySelector("pre")?.textContent).toContain(
      "flowchart TD",
    );

    rerender(
      <MessageContent
        content={"Intro\n\n```mermaid\nflowchart TD\n  A --> B\n```"}
      />,
    );

    await waitFor(() =>
      expect(container.querySelector(".diagram-svg svg")).toBeTruthy(),
    );
    expect(mocks.render).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Flowchart")).toBeTruthy();
  });

  it("supports multiple diagrams, mixed content and stable completed diagrams", async () => {
    const content = `Explanation.\n\n\`\`\`mermaid\n${FLOWCHART_SOURCE}\n\`\`\`\n\nMiddle text.\n\n\`\`\`python\nprint("hi")\n\`\`\`\n\n\`\`\`mermaid\n${SEQUENCE_SOURCE}\n\`\`\``;
    const { container, rerender } = render(
      <MessageContent content={content} />,
    );

    await waitFor(() =>
      expect(container.querySelectorAll(".diagram-svg svg")).toHaveLength(2),
    );
    expect(screen.getByText("Explanation.")).toBeTruthy();
    expect(screen.getByText("Middle text.")).toBeTruthy();
    expect(screen.getByText("Flowchart")).toBeTruthy();
    expect(screen.getByText("Sequence Diagram")).toBeTruthy();
    const pythonBlock = container.querySelector("pre code.language-python");
    expect(pythonBlock?.textContent).toContain('print("hi")');
    expect(mocks.render).toHaveBeenCalledTimes(2);

    rerender(<MessageContent content={`${content}\n\nLater text.`} />);
    expect(screen.getByText("Later text.")).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mocks.render).toHaveBeenCalledTimes(2);
  });

  it("leaves normal code blocks and inline code untouched", () => {
    const { container } = render(
      <MessageContent
        content={"Use `mermaid` inline.\n\n```js\nconst value = 1;\n```"}
      />,
    );

    expect(mocks.render).not.toHaveBeenCalled();
    expect(screen.getByText("mermaid")).toBeTruthy();
    const code = container.querySelector("pre code.language-js");
    expect(code?.textContent).toContain("const value = 1;");
    expect(container.querySelector(".diagram-svg")).toBeNull();
  });

  it("uses light and dark Mermaid themes", async () => {
    const { container, unmount } = render(
      <MessageContent content={`\`\`\`mermaid\n${FLOWCHART_SOURCE}\n\`\`\``} />,
    );
    await waitFor(() =>
      expect(container.querySelector(".diagram-svg svg")).toBeTruthy(),
    );
    expect(mocks.render.mock.calls[0][2].config).toMatchObject({
      theme: "default",
      securityLevel: "strict",
    });
    expect(mocks.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ securityLevel: "strict" }),
    );
    unmount();

    mocks.theme = "dark";
    const dark = render(
      <MessageContent content={`\`\`\`mermaid\n${FLOWCHART_SOURCE}\n\`\`\``} />,
    );
    await waitFor(() =>
      expect(dark.container.querySelector(".diagram-svg svg")).toBeTruthy(),
    );
    expect(mocks.render.mock.calls[1][2].config).toMatchObject({
      theme: "dark",
      securityLevel: "strict",
    });
  });

  it("copies the Mermaid source and downloads sanitized SVG", async () => {
    let downloadedFilename = "";
    vi.spyOn(HTMLElement.prototype, "click").mockImplementation(function (
      this: HTMLElement,
    ) {
      downloadedFilename = (this as HTMLAnchorElement).download;
    });
    const { container } = render(
      <MessageContent content={`\`\`\`mermaid\n${FLOWCHART_SOURCE}\n\`\`\``} />,
    );
    await waitFor(() =>
      expect(container.querySelector(".diagram-svg svg")).toBeTruthy(),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Copy Mermaid source" }),
    );
    await waitFor(() =>
      expect(mocks.writeText).toHaveBeenCalledWith(FLOWCHART_SOURCE),
    );
    expect(
      await screen.findByRole("button", { name: "Mermaid source copied" }),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Download diagram as SVG" }),
    );
    expect(downloadedFilename).toBe("agentos-diagram.svg");
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
    expect(blob.type).toBe("image/svg+xml;charset=utf-8");
  });

  it("supports zoom, fit and fullscreen viewing", async () => {
    const { container } = render(
      <MessageContent content={`\`\`\`mermaid\n${FLOWCHART_SOURCE}\n\`\`\``} />,
    );
    await waitFor(() =>
      expect(container.querySelector(".diagram-svg svg")).toBeTruthy(),
    );

    expect(screen.getByText("100%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByText("120%")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Fit diagram to screen" }),
    );
    expect(screen.getByText("100%")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "View diagram fullscreen" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Flowchart")).toBeTruthy();
    expect(within(dialog).getByLabelText("Flowchart viewport")).toBeTruthy();
  });
});

describe("MessageContent Draw.io rendering", () => {
  const DRAWIO_XML =
    '<mxfile host="app.diagrams.net"><diagram id="d1" name="Page-1"><mxGraphModel><root><mxCell id="0"/></root></mxGraphModel></diagram></mxfile>';

  function mockDownload() {
    let downloadedFilename = "";
    vi.spyOn(HTMLElement.prototype, "click").mockImplementation(function (
      this: HTMLElement,
    ) {
      downloadedFilename = (this as HTMLAnchorElement).download;
    });
    return () => downloadedFilename;
  }

  it("detects fenced Draw.io XML, preserves source and downloads .drawio", () => {
    const getFilename = mockDownload();
    const { container } = render(
      <MessageContent
        content={`Diagram file:\n\n\`\`\`xml\n${DRAWIO_XML}\n\`\`\``}
      />,
    );

    expect(screen.getByText("Draw.io Diagram")).toBeTruthy();
    expect(screen.getByText("Editable diagrams.net XML")).toBeTruthy();
    expect(mocks.render).not.toHaveBeenCalled();
    expect(container.querySelector("details pre code")?.textContent).toBe(
      DRAWIO_XML,
    );
    expect(
      screen.getByLabelText("Open diagrams.net").getAttribute("href"),
    ).toBe("https://app.diagrams.net/");

    fireEvent.click(
      screen.getByRole("button", { name: "Download .drawio file" }),
    );
    expect(getFilename()).toBe("agentos-diagram.drawio");
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it("does not pass Draw.io XML inside a mermaid fence to Mermaid", () => {
    render(<MessageContent content={`\`\`\`mermaid\n${DRAWIO_XML}\n\`\`\``} />);

    expect(screen.getByText("Draw.io Diagram")).toBeTruthy();
    expect(mocks.render).not.toHaveBeenCalled();
  });

  it("detects raw Draw.io XML outside code fences", () => {
    render(<MessageContent content={`Here is the file:\n\n${DRAWIO_XML}`} />);

    expect(screen.getByText("Draw.io Diagram")).toBeTruthy();
    expect(mocks.render).not.toHaveBeenCalled();
  });

  it("copies Draw.io XML", async () => {
    render(
      <MessageContent
        content={`\`\`\`drawio\n${DRAWIO_XML}\n\`\`\``}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Copy Draw.io XML" }),
    );
    await waitFor(() =>
      expect(mocks.writeText).toHaveBeenCalledWith(DRAWIO_XML),
    );
  });
});
