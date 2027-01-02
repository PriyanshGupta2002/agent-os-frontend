"use client";

import {
  createContext,
  useContext,
  useMemo,
  type ComponentPropsWithoutRef,
} from "react";
import type { Element as HastElement } from "hast";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";

import {
  isCompleteFencedCodeBlock,
  isMermaidLanguage,
  normalizeDrawioDocuments,
  shouldRenderDrawio,
} from "../lib/diagram-utils";
import { DrawioDiagramCard } from "./diagrams/drawio-diagram-card";
import { MermaidDiagram } from "./diagrams/mermaid-diagram";

const MarkdownSourceContext = createContext("");

interface HastLikeNode {
  type?: string;
  value?: string;
  children?: HastLikeNode[];
}

function getHastText(node: HastLikeNode): string {
  if (node.type === "text") return node.value ?? "";
  if (!node.children) return "";
  return node.children.map(getHastText).join("");
}

function getCodeBlockInfo(node: HastElement | undefined, source: string) {
  if (!node?.children) return null;

  const codeNode = node.children.find(
    (child): child is HastElement =>
      child.type === "element" && child.tagName === "code",
  );
  if (!codeNode) return null;

  const code = getHastText(codeNode as HastLikeNode).replace(/\n$/, "");
  const className: unknown = codeNode.properties?.className;
  const classes: string[] = Array.isArray(className)
    ? className.map(String)
    : typeof className === "string"
      ? className.split(/\s+/)
      : [];
  const language =
    classes
      .find((name) => name.startsWith("language-"))
      ?.slice("language-".length)
      .toLowerCase() ?? null;

  const start = node.position?.start?.offset;
  const end = node.position?.end?.offset;
  const raw =
    typeof start === "number" && typeof end === "number"
      ? source.slice(start, end)
      : "";
  const complete = raw ? isCompleteFencedCodeBlock(raw) : true;

  return { code, language, complete };
}

type MarkdownPreProps = ComponentPropsWithoutRef<"pre"> & ExtraProps;

function MarkdownPre({ children, node }: MarkdownPreProps) {
  const source = useContext(MarkdownSourceContext);
  const block = getCodeBlockInfo(node, source);

  if (block?.complete && block.code.trim()) {
    if (shouldRenderDrawio(block.language, block.code)) {
      return <DrawioDiagramCard source={block.code} />;
    }
    if (isMermaidLanguage(block.language)) {
      return <MermaidDiagram source={block.code} />;
    }
  }

  return (
    <pre className="my-3 overflow-x-auto rounded-lg bg-muted p-4 font-mono text-xs leading-6">
      {children}
    </pre>
  );
}

const markdownComponents: Components = {
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="text-primary underline underline-offset-4"
    >
      {children}
    </a>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-3 border-l-2 border-border pl-4 text-muted-foreground">
      {children}
    </blockquote>
  ),
  code: ({ children, className }) => (
    <code
      className={`rounded bg-muted px-1.5 py-0.5 font-mono text-[0.9em] ${className ?? ""}`}
    >
      {children}
    </code>
  ),
  h1: ({ children }) => (
    <h1 className="mb-3 mt-5 text-xl font-semibold tracking-tight first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mb-2 mt-4 text-lg font-semibold tracking-tight first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="mb-2 mt-4 text-base font-semibold first:mt-0">{children}</h3>
  ),
  h4: ({ children }) => (
    <h4 className="mb-2 mt-3 text-sm font-semibold first:mt-0">{children}</h4>
  ),
  h5: ({ children }) => (
    <h5 className="mb-2 mt-3 text-sm font-medium first:mt-0">{children}</h5>
  ),
  li: ({ children }) => <li className="my-1 pl-1">{children}</li>,
  ol: ({ children }) => (
    <ol className="my-3 list-decimal space-y-1 pl-6">{children}</ol>
  ),
  p: ({ children }) => <p className="my-2 last:mb-0">{children}</p>,
  pre: MarkdownPre,
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">{children}</table>
    </div>
  ),
  td: ({ children }) => (
    <td className="border border-border px-3 py-2 align-top">{children}</td>
  ),
  th: ({ children }) => (
    <th className="border border-border bg-muted px-3 py-2 font-medium">
      {children}
    </th>
  ),
  ul: ({ children }) => (
    <ul className="my-3 list-disc space-y-1 pl-6">{children}</ul>
  ),
};

export function MessageContent({ content }: { content: string }) {
  const markdown = useMemo(() => normalizeDrawioDocuments(content), [content]);

  return (
    <MarkdownSourceContext.Provider value={markdown}>
      <div className="text-sm leading-7 [&_pre_code]:bg-transparent [&_pre_code]:p-0">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={markdownComponents}
        >
          {markdown}
        </ReactMarkdown>
      </div>
    </MarkdownSourceContext.Provider>
  );
}
