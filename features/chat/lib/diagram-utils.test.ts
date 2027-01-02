import { describe, expect, it } from "vitest";

import {
  getMermaidDiagramTitle,
  isCompleteFencedCodeBlock,
  isDrawioXml,
  normalizeDrawioDocuments,
  shouldRenderDrawio,
} from "./diagram-utils";

const DRAWIO_XML =
  '<mxfile host="app.diagrams.net"><diagram id="d1" name="Page-1"><mxGraphModel><root><mxCell id="0"/></root></mxGraphModel></diagram></mxfile>';

describe("getMermaidDiagramTitle", () => {
  it.each([
    ["flowchart TD\n  A --> B", "Flowchart"],
    ["graph LR\n  A --> B", "Flowchart"],
    ["sequenceDiagram\n  Alice->>Bob: Hi", "Sequence Diagram"],
    ["architecture-beta\n  service api", "Architecture Diagram"],
    ["stateDiagram-v2\n  [*] --> Idle", "State Diagram"],
    ["classDiagram\n  class User", "Class Diagram"],
    ["erDiagram\n  USER ||--o{ ORDER : places", "Entity Relationship Diagram"],
    ["gantt\n  title Plan", "Gantt Chart"],
    ["pie title Pets\n  \"Dogs\": 3", "Pie Chart"],
    ["gitGraph\n  commit", "Git Graph"],
  ])("labels %s", (source, expected) => {
    expect(getMermaidDiagramTitle(source)).toBe(expected);
  });

  it("falls back for unknown diagram types", () => {
    expect(getMermaidDiagramTitle("somethingElse\n  a --> b")).toBe(
      "Mermaid Diagram",
    );
  });
});

describe("isCompleteFencedCodeBlock", () => {
  it("recognizes completed backtick and tilde fences", () => {
    expect(isCompleteFencedCodeBlock("```mermaid\nflowchart TD\n```")).toBe(
      true,
    );
    expect(isCompleteFencedCodeBlock("~~~mermaid\nflowchart TD\n~~~\n")).toBe(
      true,
    );
    expect(isCompleteFencedCodeBlock("````mermaid\nflowchart TD\n````")).toBe(
      true,
    );
  });

  it("rejects incomplete and mismatched fences", () => {
    expect(
      isCompleteFencedCodeBlock("```mermaid\nflowchart TD\n  A --> B"),
    ).toBe(false);
    expect(isCompleteFencedCodeBlock("```mermaid\nflowchart TD\n``")).toBe(
      false,
    );
    expect(isCompleteFencedCodeBlock("```mermaid\nflowchart TD\n~~~")).toBe(
      false,
    );
  });
});

describe("Draw.io detection and normalization", () => {
  it("recognizes complete diagrams.net XML", () => {
    expect(isDrawioXml(DRAWIO_XML)).toBe(true);
    expect(isDrawioXml(`<?xml version="1.0"?>\n${DRAWIO_XML}`)).toBe(true);
    expect(
      isDrawioXml(
        '<mxGraphModel><root><mxCell id="0"/></root></mxGraphModel>',
      ),
    ).toBe(true);
    expect(isDrawioXml("<svg><text>not drawio</text></svg>")).toBe(false);
    expect(
      isDrawioXml('<mxfile host="app.diagrams.net"><diagram>'),
    ).toBe(false);
  });

  it("routes XML in mermaid fences to the Draw.io card", () => {
    expect(shouldRenderDrawio("mermaid", DRAWIO_XML)).toBe(true);
    expect(shouldRenderDrawio("xml", DRAWIO_XML)).toBe(true);
    expect(shouldRenderDrawio("drawio", "any xml")).toBe(true);
    expect(shouldRenderDrawio("xml", "<root />")).toBe(false);
  });

  it("wraps raw Draw.io XML in a synthetic fence", () => {
    const normalized = normalizeDrawioDocuments(
      `Here is the file:\n\n${DRAWIO_XML}\n\nDone.`,
    );
    expect(normalized).toContain(`\`\`\`drawio\n${DRAWIO_XML}\n\`\`\``);
    expect(normalized).toContain("Here is the file:");
    expect(normalized).toContain("Done.");
  });

  it("does not rewrite XML already inside a code fence", () => {
    const original = `\`\`\`xml\n${DRAWIO_XML}\n\`\`\``;
    expect(normalizeDrawioDocuments(original)).toBe(original);
  });
});
