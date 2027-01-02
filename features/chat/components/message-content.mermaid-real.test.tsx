// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light" }),
}));

import { MessageContent } from "./message-content";

const ARCHITECTURE_SOURCE = `flowchart TD
    USER["User"]
    API["FastAPI Backend"]
    AGENT["LangGraph Agent"]
    DB[("PostgreSQL")]
    USER --> API
    API --> AGENT
    AGENT --> DB`;

afterEach(() => {
  cleanup();
});

describe("MessageContent real Mermaid integration", () => {
  it("renders the AgentOS architecture flowchart example with the real renderer", async () => {
    const { container } = render(
      <MessageContent
        content={`AgentOS handles each message through these stages:\n\n\`\`\`mermaid\n${ARCHITECTURE_SOURCE}\n\`\`\``}
      />,
    );

    await waitFor(
      () => {
        const svg = container.querySelector(".diagram-svg svg");
        expect(svg).toBeTruthy();
        expect(svg?.innerHTML).toContain("FastAPI Backend");
        expect(svg?.innerHTML).toContain("LangGraph Agent");
      },
      { timeout: 10000 },
    );

    expect(screen.getByText("Flowchart")).toBeTruthy();
    expect(document.querySelector(".diagram-svg script")).toBeNull();
  });
});
