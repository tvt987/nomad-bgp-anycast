import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { StageLightingMode } from "./BgpWarTable3D";
import {
  extractMarkdownSections,
  parseInlineTokens,
  parseMarkdownBlocks,
  PROJECT_DOCS,
  type MarkdownBlock,
} from "../docs/docsCatalog";
import type { Lang } from "../i18n/translations";

export interface ProjectDocsDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly lang: Lang;
  readonly lightingMode: StageLightingMode;
}

function renderInline(text: string, keyPrefix: string) {
  const tokens = parseInlineTokens(text);
  return tokens.map((tok, idx) => {
    const k = `${keyPrefix}-${idx}`;
    switch (tok.kind) {
      case "code":
        return (
          <code key={k} className="pdocs-inline-code">
            {tok.text}
          </code>
        );
      case "strong":
        return (
          <strong key={k} className="pdocs-strong">
            {renderInline(tok.text, `${k}-b`)}
          </strong>
        );
      case "em":
        return (
          <em key={k} className="pdocs-em">
            {tok.text}
          </em>
        );
      case "link":
        return (
          <a
            key={k}
            className="pdocs-link"
            href={tok.href}
            target={tok.href.startsWith("#") ? undefined : "_blank"}
            rel={tok.href.startsWith("#") ? undefined : "noopener noreferrer"}
          >
            {tok.label}
          </a>
        );
      default:
        return <Fragment key={k}>{tok.text}</Fragment>;
    }
  });
}

function renderMarkdownBlock(block: MarkdownBlock, idx: number) {
  const key = `blk-${idx}`;
  switch (block.kind) {
    case "heading": {
      if (block.level === 1) {
        return (
          <h1 key={key} id={block.id} className="pdocs-h1">
            {renderInline(block.text, key)}
          </h1>
        );
      }
      if (block.level === 2) {
        return (
          <h2 key={key} id={block.id} className="pdocs-h2">
            {renderInline(block.text, key)}
          </h2>
        );
      }
      if (block.level === 3) {
        return (
          <h3 key={key} id={block.id} className="pdocs-h3">
            {renderInline(block.text, key)}
          </h3>
        );
      }
      return (
        <h4 key={key} id={block.id} className="pdocs-h4">
          {renderInline(block.text, key)}
        </h4>
      );
    }
    case "paragraph":
      return (
        <p key={key} className="pdocs-p">
          {renderInline(block.text, key)}
        </p>
      );
    case "blockquote":
      return (
        <blockquote key={key} className="pdocs-quote">
          {block.lines.map((line, lIdx) =>
            line.trim() ? (
              <p key={`${key}-q-${lIdx}`} className="pdocs-quote-line">
                {renderInline(line, `${key}-q-${lIdx}`)}
              </p>
            ) : null
          )}
        </blockquote>
      );
    case "code":
      return (
        <div key={key} className="pdocs-code-wrap">
          <div className="pdocs-code-bar">
            <span>{block.language.toUpperCase()}</span>
          </div>
          <pre className="pdocs-pre">
            <code>{block.code}</code>
          </pre>
        </div>
      );
    case "list":
      if (block.ordered) {
        return (
          <ol key={key} className="pdocs-list pdocs-ol">
            {block.items.map((item, iIdx) => (
              <li key={`${key}-li-${iIdx}`} className="pdocs-li">
                {renderInline(item, `${key}-li-${iIdx}`)}
              </li>
            ))}
          </ol>
        );
      }
      return (
        <ul key={key} className="pdocs-list pdocs-ul">
          {block.items.map((item, iIdx) => (
            <li key={`${key}-li-${iIdx}`} className="pdocs-li">
              {renderInline(item, `${key}-li-${iIdx}`)}
            </li>
          ))}
        </ul>
      );
    case "table":
      return (
        <div key={key} className="pdocs-table-scroll">
          <table className="pdocs-table">
            <thead>
              <tr>
                {block.headers.map((head, hIdx) => (
                  <th key={`${key}-th-${hIdx}`}>{renderInline(head, `${key}-th-${hIdx}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr key={`${key}-tr-${rIdx}`}>
                  {block.headers.map((_, cIdx) => (
                    <td key={`${key}-td-${rIdx}-${cIdx}`}>
                      {renderInline(row[cIdx] ?? "", `${key}-td-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "hr":
      return <hr key={key} className="pdocs-hr" />;
  }
}

export default function ProjectDocsDrawer({
  open,
  onClose,
  lang,
  lightingMode,
}: ProjectDocsDrawerProps) {
  const [activeTabIdx, setActiveTabIdx] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  const activeDoc = PROJECT_DOCS[activeTabIdx] ?? PROJECT_DOCS[0];

  const blocks = useMemo(() => parseMarkdownBlocks(activeDoc.content), [activeDoc.content]);
  const sections = useMemo(() => extractMarkdownSections(blocks), [blocks]);

  // Pause background WebGL2 runtime cleanly while reading (0% GPU) and restore on close/unmount
  useEffect(() => {
    if (!open) return;
    window.dispatchEvent(new CustomEvent("tvt:pause-bg-webgl", { detail: { paused: true } }));
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      window.dispatchEvent(new CustomEvent("tvt:pause-bg-webgl", { detail: { paused: false } }));
    };
  }, [open, onClose]);

  useEffect(() => {
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [activeTabIdx]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(activeDoc.content);
      setCopiedId(activeDoc.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  const handleJumpToSection = (sectionId: string) => {
    const container = bodyScrollRef.current;
    if (!container) return;
    const heading = document.getElementById(sectionId);
    if (heading && container.contains(heading)) {
      const topOffset = Math.max(0, heading.offsetTop - 16);
      container.scrollTo({ top: topOffset, behavior: "smooth" });
    }
  };

  const isVi = lang === "vi";

  return createPortal(
    <div
      className="pdocs-backdrop"
      data-lighting={lightingMode}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="pdocs-drawer"
        data-testid="project-docs-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={isVi ? "Tài liệu kỹ thuật Nomad BGP Anycast" : "Nomad BGP Anycast Engineering Dossier"}
      >
        <header className="pdocs-header">
          <div className="pdocs-header-title-wrap">
            <span className="pdocs-kicker">
              {isVi ? "HỒ SƠ KỸ THUẬT // WAVE 18 DOSSIER" : "ENGINEERING DOSSIER // WAVE 18"}
            </span>
            <h2 className="pdocs-title">
              Nomad BGP Anycast v3.0 — {isVi ? activeDoc.titleVi : activeDoc.titleEn}
            </h2>
          </div>

          <div className="pdocs-header-actions">
            <span className="pdocs-file-pill">{activeDoc.filename}</span>
            <button
              type="button"
              className={`pdocs-action-btn ${copiedId === activeDoc.id ? "pdocs-action-copied" : ""}`}
              onClick={handleCopyMarkdown}
            >
              {copiedId === activeDoc.id
                ? isVi
                  ? "Đã sao chép"
                  : "Copied"
                : isVi
                ? "Sao chép Markdown"
                : "Copy Markdown"}
            </button>
            <button
              type="button"
              className="pdocs-close-btn"
              onClick={onClose}
              aria-label={isVi ? "Đóng tài liệu" : "Close documentation drawer"}
            >
              {isVi ? "Đóng (ESC)" : "Close (ESC)"}
            </button>
          </div>
        </header>

        <nav className="pdocs-tabs" role="tablist" aria-label="Project Documentation Files">
          {PROJECT_DOCS.map((doc, idx) => {
            const isSelected = idx === activeTabIdx;
            return (
              <button
                key={doc.id}
                type="button"
                role="tab"
                data-testid={`project-docs-tab-${idx}`}
                aria-selected={isSelected}
                className={`pdocs-tab-btn ${isSelected ? "pdocs-tab-active" : ""}`}
                onClick={() => setActiveTabIdx(idx)}
              >
                <span className="pdocs-tab-code">{doc.code}</span>
                <span>{isVi ? doc.tabLabelVi.slice(3) : doc.tabLabelEn.slice(3)}</span>
              </button>
            );
          })}
        </nav>

        <div className="pdocs-workspace">
          <aside className="pdocs-outline" aria-label={isVi ? "Mục lục nhanh" : "Quick Section Jump"}>
            <div className="pdocs-outline-label">
              {isVi ? "CHUYỂN NHANH MỤC" : "QUICK SECTION JUMP"}
            </div>
            <div className="pdocs-outline-list">
              {sections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  className={`pdocs-outline-btn ${sec.level === 3 ? "pdocs-outline-sub" : ""}`}
                  onClick={() => handleJumpToSection(sec.id)}
                >
                  {sec.text}
                </button>
              ))}
            </div>
          </aside>

          <article ref={bodyScrollRef} className="pdocs-body">
            {blocks.map((block, idx) => renderMarkdownBlock(block, idx))}
          </article>
        </div>

        <footer className="pdocs-footer">
          <span>
            {isVi
              ? "WebGL 3D nền đang tạm dừng (0% GPU) trong khi đọc · 100% Pure React JSX · 0 Raw HTML"
              : "Background 3D WebGL paused (0% GPU) while reading · Pure React JSX Renderer · Zero Raw HTML"}
          </span>
          <span className="pdocs-footer-meta">
            {activeTabIdx + 1} / {PROJECT_DOCS.length} · ESC
          </span>
        </footer>
      </div>
    </div>,
    document.body
  );
}
