import { describe, expect, it } from "vitest";
import {
  extractMarkdownSections,
  parseInlineTokens,
  parseMarkdownBlocks,
  PROJECT_DOCS,
} from "../../docs/docsCatalog";

const FORBIDDEN_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;
const EXTENDED_PICTOGRAPHIC_RE = /\p{Extended_Pictographic}/u;
const FORBIDDEN_HTML_INJECTION_RE = /<\s*(script|iframe|object|embed|form)\b|on(?:error|load|click)\s*=|javascript:/i;

describe("Wave 18 Standalone Project Documentation Dossier & Pure JSX Parser", () => {
  it("loads all 4 standalone markdown dossiers as non-empty bilingual technical documents", () => {
    expect(PROJECT_DOCS).toHaveLength(4);
    expect(PROJECT_DOCS.map((d) => d.filename)).toEqual([
      "docs/01-project-overview.md",
      "docs/02-user-guide.md",
      "docs/03-tech-architecture.md",
      "docs/04-engineering-skills.md",
    ]);

    for (const doc of PROJECT_DOCS) {
      expect(doc.content.trim().length, `${doc.filename} length`).toBeGreaterThan(2000);
      expect(doc.tabLabelVi.length).toBeGreaterThan(0);
      expect(doc.tabLabelEn.length).toBeGreaterThan(0);
    }
  });

  it("verifies grounded factual sections across all 4 docs without generic filler", () => {
    const [overview, guide, arch, skills] = PROJECT_DOCS;

    // 01 Project Overview
    expect(overview.content).toContain("AS65001");
    expect(overview.content).toContain("AS64512");
    expect(overview.content).toContain("203.0.113.0/24");
    expect(overview.content).toContain("1,650 Gbps");
    expect(overview.content).toContain("82.0%");
    expect(overview.content).toContain("livingNocActors.ts");
    expect(overview.content).toContain("rpki-turret-nw");
    expect(overview.content).toContain("leo-satellite");
    expect(overview.content).toContain("interceptor-drone");

    // 02 User Guide
    expect(guide.content).toContain("Ctrl + Scroll");
    expect(guide.content).toContain("LEO Anycast Mesh");
    expect(guide.content).toContain("AS64512 Hijack");
    expect(guide.content).toContain("Laser Quarantine");
    expect(guide.content).toContain("Global RPKI Seal");
    expect(guide.content).toContain("RFC 8326");

    // Zero human actor remnants across all 4 docs
    const forbiddenHumanDocRe =
      /Hero NOC Commander|Routing Specialist|Chief Network Architect|Chuyên Viên Định Tuyến|Chỉ Huy Tác Chiến Mạng|cử chỉ con người|nhân vật NOC|nhân vật 3D/i;
    for (const doc of PROJECT_DOCS) {
      expect(forbiddenHumanDocRe.test(doc.content), `Human actor reference in ${doc.filename}`).toBe(
        false
      );
    }

    // 03 Tech Architecture
    expect(arch.content).toContain("react@^18.3.1");
    expect(arch.content).toContain("three@^0.172.0");
    expect(arch.content).toContain("net10.0");
    expect(arch.content).toContain("WarTableReliefGLSL");
    expect(arch.content).toContain("PointLight");
    expect(arch.content).toContain("fenceSync");
    expect(arch.content).toContain("tvt:pause-bg-webgl");
    expect(arch.content).toContain("default-src 'self'");

    // 04 Engineering Skills
    expect(skills.content).toContain("Rfc4271BestPathEngine.cs");
    expect(skills.content).toContain("golden_vectors.json");
    expect(skills.content).toContain("Floyd-Warshall");
    expect(skills.content).toContain("StudioStageRuntime".toLowerCase().replace("studiostageruntime", "studioStageRuntime"));
  });

  it("contains zero forbidden UI emojis, dingbats, or raw HTML injection payloads", () => {
    for (const doc of PROJECT_DOCS) {
      expect(FORBIDDEN_EMOJI_RE.test(doc.content), `Emoji in ${doc.filename}`).toBe(false);
      expect(EXTENDED_PICTOGRAPHIC_RE.test(doc.content), `Pictographic in ${doc.filename}`).toBe(false);
      expect(FORBIDDEN_HTML_INJECTION_RE.test(doc.content), `HTML injection in ${doc.filename}`).toBe(false);
      expect(FORBIDDEN_EMOJI_RE.test(doc.tabLabelVi), `Emoji in tab VI ${doc.id}`).toBe(false);
      expect(FORBIDDEN_EMOJI_RE.test(doc.tabLabelEn), `Emoji in tab EN ${doc.id}`).toBe(false);
    }
  });

  it("parses headings, tables, fenced code blocks, lists, blockquotes and quick section links cleanly", () => {
    for (const doc of PROJECT_DOCS) {
      const blocks = parseMarkdownBlocks(doc.content);
      const sections = extractMarkdownSections(blocks);
      expect(blocks.some((b) => b.kind === "heading" && b.level === 1)).toBe(true);
      expect(blocks.some((b) => b.kind === "table")).toBe(true);
      expect(sections.length).toBeGreaterThanOrEqual(4);
    }

    const archBlocks = parseMarkdownBlocks(PROJECT_DOCS[2].content);
    expect(archBlocks.some((b) => b.kind === "code")).toBe(true);
    expect(archBlocks.some((b) => b.kind === "blockquote")).toBe(true);
    expect(archBlocks.some((b) => b.kind === "list")).toBe(true);
  });

  it("parses inline formatting tokens and blocks unsafe javascript: URLs", () => {
    const tokens = parseInlineTokens(
      "Use **RPKI ROV** with `RFC 6811` and [safe](https://tvt987.github.io) or [bad](javascript:alert(1))."
    );
    expect(tokens.some((t) => t.kind === "strong" && t.text === "RPKI ROV")).toBe(true);
    expect(tokens.some((t) => t.kind === "code" && t.text === "RFC 6811")).toBe(true);
    expect(tokens.some((t) => t.kind === "link" && t.href === "https://tvt987.github.io")).toBe(true);
    expect(tokens.some((t) => t.kind === "link" && t.href.includes("javascript:"))).toBe(false);
  });
});
