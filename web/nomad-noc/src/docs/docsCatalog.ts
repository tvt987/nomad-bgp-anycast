import overviewRaw from "../../docs/01-project-overview.md?raw";
import userGuideRaw from "../../docs/02-user-guide.md?raw";
import techArchRaw from "../../docs/03-tech-architecture.md?raw";
import skillsRaw from "../../docs/04-engineering-skills.md?raw";

export interface ProjectDocEntry {
  readonly id: "overview" | "user-guide" | "tech-architecture" | "engineering-skills";
  readonly code: "01" | "02" | "03" | "04";
  readonly filename: string;
  readonly tabLabelVi: string;
  readonly tabLabelEn: string;
  readonly titleVi: string;
  readonly titleEn: string;
  readonly content: string;
}

export interface MarkdownSectionLink {
  readonly id: string;
  readonly level: 2 | 3;
  readonly text: string;
}

export type InlineToken =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "strong"; readonly text: string }
  | { readonly kind: "em"; readonly text: string }
  | { readonly kind: "code"; readonly text: string }
  | { readonly kind: "link"; readonly label: string; readonly href: string };

export type MarkdownBlock =
  | { readonly kind: "heading"; readonly level: 1 | 2 | 3 | 4; readonly id: string; readonly text: string }
  | { readonly kind: "paragraph"; readonly text: string }
  | { readonly kind: "blockquote"; readonly lines: readonly string[] }
  | { readonly kind: "code"; readonly language: string; readonly code: string }
  | { readonly kind: "list"; readonly ordered: boolean; readonly items: readonly string[] }
  | { readonly kind: "table"; readonly headers: readonly string[]; readonly rows: readonly (readonly string[])[] }
  | { readonly kind: "hr" };

function stripBom(raw: string): string {
  return raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
}

export const PROJECT_DOCS: readonly ProjectDocEntry[] = [
  {
    id: "overview",
    code: "01",
    filename: "docs/01-project-overview.md",
    tabLabelVi: "01 Tổng Quan",
    tabLabelEn: "01 Overview",
    titleVi: "Tổng Quan Dự Án & Kiến Trúc Miền",
    titleEn: "Project Overview & Domain Scope",
    content: stripBom(overviewRaw),
  },
  {
    id: "user-guide",
    code: "02",
    filename: "docs/02-user-guide.md",
    tabLabelVi: "02 Hướng Dẫn",
    tabLabelEn: "02 User Guide",
    titleVi: "Hướng Dẫn Sử Dụng Tương Tác",
    titleEn: "Interactive NOC User Guide",
    content: stripBom(userGuideRaw),
  },
  {
    id: "tech-architecture",
    code: "03",
    filename: "docs/03-tech-architecture.md",
    tabLabelVi: "03 Công Nghệ",
    tabLabelEn: "03 Architecture",
    titleVi: "Công Nghệ Bên Trong & 60 FPS WebGL2",
    titleEn: "Tech Stack, Engines & 60 FPS WebGL2",
    content: stripBom(techArchRaw),
  },
  {
    id: "engineering-skills",
    code: "04",
    filename: "docs/04-engineering-skills.md",
    tabLabelVi: "04 Kỹ Năng",
    tabLabelEn: "04 Skills",
    titleVi: "Ma Trận Kỹ Năng Kỹ Thuật",
    titleEn: "Engineering Skills Matrix",
    content: stripBom(skillsRaw),
  },
];

export function slugifyHeading(text: string, index: number): string {
  const base = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base ? `sec-${index}-${base}` : `sec-${index}`;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function isBlockStart(line: string, nextLine: string | undefined): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^#{1,4}\s+/.test(trimmed)) return true;
  if (/^```/.test(trimmed)) return true;
  if (/^>\s?/.test(trimmed)) return true;
  if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) return true;
  if (/^[-*+]\s+/.test(trimmed)) return true;
  if (/^\d+\.\s+/.test(trimmed)) return true;
  if (trimmed.includes("|") && nextLine !== undefined && isTableSeparatorLine(nextLine)) return true;
  return false;
}

export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = stripBom(markdown).split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;
  let headingCounter = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = /^```([a-zA-Z0-9_-]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const language = fenceMatch[1] || "text";
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ kind: "code", language, code: codeLines.join("\n") });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ kind: "hr" });
      i += 1;
      continue;
    }

    // Headings h1..h4
    const headingMatch = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const text = headingMatch[2].trim();
      headingCounter += 1;
      blocks.push({
        kind: "heading",
        level,
        id: slugifyHeading(text, headingCounter),
        text,
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ kind: "blockquote", lines: quoteLines });
      continue;
    }

    // Markdown table
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length) {
        const rowTrimmed = lines[i].trim();
        if (!rowTrimmed || !rowTrimmed.includes("|")) break;
        rows.push(splitTableRow(rowTrimmed));
        i += 1;
      }
      blocks.push({ kind: "table", headers, rows });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const lt = lines[i].trim();
        if (/^[-*+]\s+/.test(lt)) {
          items.push(lt.replace(/^[-*+]\s+/, ""));
          i += 1;
        } else if (lt && /^\s{2,}\S/.test(lines[i]) && items.length > 0) {
          items[items.length - 1] = `${items[items.length - 1]} ${lt}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ kind: "list", ordered: false, items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const lt = lines[i].trim();
        if (/^\d+\.\s+/.test(lt)) {
          items.push(lt.replace(/^\d+\.\s+/, ""));
          i += 1;
        } else if (lt && /^\s{2,}\S/.test(lines[i]) && items.length > 0) {
          items[items.length - 1] = `${items[items.length - 1]} ${lt}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ kind: "list", ordered: true, items });
      continue;
    }

    // Paragraph (join contiguous non-block lines)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length && !isBlockStart(lines[i], lines[i + 1])) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ kind: "paragraph", text: paraLines.join(" ") });
  }

  return blocks;
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1");
}

export function extractMarkdownSections(blocks: readonly MarkdownBlock[]): MarkdownSectionLink[] {
  const sections: MarkdownSectionLink[] = [];
  for (const block of blocks) {
    if (block.kind === "heading" && (block.level === 2 || block.level === 3)) {
      sections.push({
        id: block.id,
        level: block.level,
        text: stripInlineMarkdown(block.text),
      });
    }
  }
  return sections;
}

function isSafeHref(href: string): boolean {
  const clean = href.trim().toLowerCase();
  return clean.startsWith("https://") || clean.startsWith("http://") || clean.startsWith("#");
}

export function parseInlineTokens(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\([^)]+\))/g;
  let cursor = 0;

  for (const match of text.matchAll(pattern)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      tokens.push({ kind: "text", text: text.slice(cursor, idx) });
    }
    const raw = match[0];
    if (raw.startsWith("`") && raw.endsWith("`")) {
      tokens.push({ kind: "code", text: raw.slice(1, -1) });
    } else if (raw.startsWith("**") && raw.endsWith("**")) {
      tokens.push({ kind: "strong", text: raw.slice(2, -2) });
    } else if (raw.startsWith("*") && raw.endsWith("*")) {
      tokens.push({ kind: "em", text: raw.slice(1, -1) });
    } else if (raw.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(raw);
      if (linkMatch && isSafeHref(linkMatch[2])) {
        tokens.push({ kind: "link", label: linkMatch[1], href: linkMatch[2] });
      } else {
        tokens.push({ kind: "text", text: raw });
      }
    }
    cursor = idx + raw.length;
  }

  if (cursor < text.length) {
    tokens.push({ kind: "text", text: text.slice(cursor) });
  }
  return tokens;
}
