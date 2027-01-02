const DRAWIO_ROOT_RE = /^<(mxfile|mxGraphModel)(?:\s|>)/i;
const XML_DECLARATION_RE = /^\s*<\?xml[\s\S]*?\?>\s*$/;

const MERMAID_TITLE_RULES: Array<[RegExp, string]> = [
  [/^\s*(?:flowchart|graph)\b/im, "Flowchart"],
  [/^\s*sequenceDiagram\b/im, "Sequence Diagram"],
  [/^\s*architecture(?:-beta)?\b/im, "Architecture Diagram"],
  [/^\s*stateDiagram(?:-v2)?\b/im, "State Diagram"],
  [/^\s*classDiagram(?:-v2)?\b/im, "Class Diagram"],
  [/^\s*erDiagram\b/im, "Entity Relationship Diagram"],
  [/^\s*gantt\b/im, "Gantt Chart"],
  [/^\s*pie\b/im, "Pie Chart"],
  [/^\s*gitGraph\b/im, "Git Graph"],
  [/^\s*journey\b/im, "User Journey Diagram"],
  [/^\s*mindmap\b/im, "Mind Map"],
  [/^\s*timeline\b/im, "Timeline"],
  [/^\s*C4(?:Context|Container|Component|Dynamic|Deployment)\b/im, "C4 Architecture Diagram"],
  [/^\s*quadrantChart\b/im, "Quadrant Chart"],
  [/^\s*requirementDiagram\b/im, "Requirement Diagram"],
  [/^\s*sankey-beta\b/im, "Sankey Diagram"],
  [/^\s*xychart-beta\b/im, "XY Chart"],
  [/^\s*block-beta\b/im, "Block Diagram"],
  [/^\s*kanban\b/im, "Kanban Board"],
  [/^\s*packet-beta\b/im, "Packet Diagram"],
];

function stripXmlPreamble(source: string): string {
  return source
    .replace(/^\uFEFF/, "")
    .trimStart()
    .replace(/^<\?xml[\s\S]*?\?>\s*/i, "")
    .replace(/^(?:<!--[\s\S]*?-->\s*)+/, "");
}

export function isDrawioXml(source: string): boolean {
  const trimmed = stripXmlPreamble(source);
  const root = trimmed.match(DRAWIO_ROOT_RE);
  if (!root) return false;

  const tag = root[1];
  const closing = new RegExp(`</${tag}\\s*>`, "i");
  const selfClosing = new RegExp(`<${tag}\\b[^>]*/>`, "i");
  return closing.test(trimmed) || selfClosing.test(trimmed);
}

export function shouldRenderDrawio(
  language: string | null,
  source: string,
): boolean {
  if (isDrawioXml(source)) return true;

  const normalized = language?.toLowerCase() ?? "";
  return (
    normalized === "drawio" ||
    normalized === "diagrams.net" ||
    normalized === "diagramsnet"
  );
}

export function isMermaidLanguage(language: string | null): boolean {
  const normalized = language?.toLowerCase() ?? "";
  return normalized === "mermaid" || normalized === "mmd";
}

export function isCompleteFencedCodeBlock(raw: string): boolean {
  const lines = raw.replace(/\r\n/g, "\n").trimEnd().split("\n");
  if (lines.length < 2) return false;

  const opening = lines[0].match(/^\s{0,3}(`{3,}|~{3,})/);
  if (!opening) return false;

  const marker = opening[1];
  if (marker[0] === "`" && lines[0].slice(opening[0].length).includes("`")) {
    return false;
  }

  const closing = lines[lines.length - 1].match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
  return Boolean(
    closing &&
      closing[1][0] === marker[0] &&
      closing[1].length >= marker.length,
  );
}

export function getMermaidDiagramTitle(source: string): string {
  for (const [pattern, title] of MERMAID_TITLE_RULES) {
    if (pattern.test(source)) return title;
  }
  return "Mermaid Diagram";
}

function parseOpeningFence(line: string): { char: string; length: number } | null {
  const match = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
  if (!match) return null;
  if (match[1][0] === "`" && match[2].includes("`")) return null;

  return { char: match[1][0], length: match[1].length };
}

function isClosingFence(
  line: string,
  fence: { char: string; length: number },
): boolean {
  const match = line.match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
  return Boolean(
    match &&
      match[1][0] === fence.char &&
      match[1].length >= fence.length,
  );
}

function getDrawioRootTag(line: string): string | null {
  const withoutDeclaration = line
    .trim()
    .replace(/^<\?xml[\s\S]*?\?>\s*/i, "");
  const match = withoutDeclaration.match(DRAWIO_ROOT_RE);
  return match?.[1]?.toLowerCase() ?? null;
}

function maxBacktickRun(text: string): number {
  let longest = 0;
  for (const match of text.matchAll(/`+/g)) {
    longest = Math.max(longest, match[0].length);
  }
  return longest;
}

// Raw diagrams.net XML is not valid Markdown; wrap complete documents in a
// synthetic fence so the Markdown pipeline routes them to the Draw.io card.
export function normalizeDrawioDocuments(content: string): string {
  if (!/<\/?(?:mxfile|mxGraphModel)\b/i.test(content)) return content;

  const lines = content.split("\n");
  const output: string[] = [];
  let fence: { char: string; length: number } | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];

    if (fence) {
      output.push(line);
      if (isClosingFence(line, fence)) fence = null;
      continue;
    }

    const opening = parseOpeningFence(line);
    if (opening) {
      fence = opening;
      output.push(line);
      continue;
    }

    let rootIndex = index;
    let rootTag = getDrawioRootTag(line);
    if (
      !rootTag &&
      XML_DECLARATION_RE.test(line) &&
      index + 1 < lines.length
    ) {
      const nextTag = getDrawioRootTag(lines[index + 1]);
      if (nextTag) {
        rootIndex = index + 1;
        rootTag = nextTag;
      }
    }

    if (rootTag) {
      let endIndex = -1;
      const closingTag = `</${rootTag}`;
      for (let scan = rootIndex; scan < lines.length; scan += 1) {
        if (lines[scan].toLowerCase().includes(closingTag)) {
          endIndex = scan;
          break;
        }
      }

      if (endIndex !== -1) {
        const block = lines.slice(index, endIndex + 1).join("\n");
        const marker = "`".repeat(Math.max(3, maxBacktickRun(block) + 1));
        output.push(`${marker}drawio`, block, marker);
        index = endIndex;
        continue;
      }
    }

    output.push(line);
  }

  return output.join("\n");
}
