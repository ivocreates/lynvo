import { Fragment, type ReactNode } from "react";
import { parseBlocks, parseInline, safeUrl, type Align, type Block, type Inline } from "@/lib/markdown";

/**
 * React renderers for the shared Markdown parser in lib/markdown.ts.
 *
 * Everything is built as React elements (never raw HTML), so text is escaped by
 * React and documents cannot inject markup or scripts; URLs go through safeUrl.
 *
 * - <Markdown>        blog posts and the blog editor preview
 * - <LetterMarkdown>  letters (editor preview and print / PDF share LetterSheet)
 * - <InlineMarkdown>  one line of inline formatting, used by DocumentBody for
 *                     offer letters, agreements and client reports
 */


export function renderInline(nodes: Inline[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case "text":
        return <Fragment key={key}>{node.value}</Fragment>;
      case "strong":
        return <strong key={key}>{renderInline(node.children, key)}</strong>;
      case "em":
        return <em key={key}>{renderInline(node.children, key)}</em>;
      case "del":
        return <del key={key}>{renderInline(node.children, key)}</del>;
      case "code":
        return (
          <code key={key} className="rounded bg-canvas-warm px-1 py-0.5 font-mono text-[0.9em]">
            {node.value}
          </code>
        );
      case "link":
        return (
          <a
            key={key}
            href={node.href}
            className="text-brand-700 underline underline-offset-2"
            {...(/^https?:/i.test(node.href) ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {renderInline(node.children, key)}
          </a>
        );
      case "image":
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={key} src={node.src} alt={node.alt} title={node.title} loading="lazy" className="inline-block max-h-[1.5em] align-middle" />
        );
    }
  });
}

const inline = (text: string, key: string) => renderInline(parseInline(text), key);

/** Inline formatting only (bold, italic, code, links) for a single line of text. */
export function InlineMarkdown({ text }: { text: string }) {
  return <>{inline(text, "im")}</>;
}

function MarkdownList({
  block,
  keyPrefix,
  itemClassName = "",
  listClassName,
}: {
  block: Extract<Block, { kind: "list" }>;
  keyPrefix: string;
  itemClassName?: string;
  listClassName: string;
}) {
  const List = block.ordered ? "ol" : "ul";
  return (
    <List
      className={`${listClassName} ${block.ordered ? "list-decimal" : "list-disc"}`}
      {...(block.ordered && block.start !== 1 ? { start: block.start } : {})}
    >
      {block.items.map((item, itemIndex) => {
        const key = `${keyPrefix}-${itemIndex}`;
        return (
          <li key={itemIndex} className={itemClassName || undefined}>
            {inline(item.text, key)}
            {item.children.map((child, childIndex) =>
              child.kind === "list" ? (
                <MarkdownList
                  key={childIndex}
                  block={child}
                  keyPrefix={`${key}-${childIndex}`}
                 
                  itemClassName={itemClassName}
                  listClassName={`${listClassName} mt-1 [&_ul]:list-[circle]`}
                />
              ) : null
            )}
          </li>
        );
      })}
    </List>
  );
}

const alignClass = (align: Align | undefined) => (align === "center" ? "text-center" : align === "right" ? "text-right" : "text-left");

function MarkdownTable({
  rows,
  align,
  keyPrefix,
  className = "",
}: {
  rows: string[][];
  align: Align[];
  keyPrefix: string;
  className?: string;
}) {
  const [head, ...body] = rows;
  return (
    <table className={`w-full border-collapse ${className}`}>
      <thead>
        <tr className="border-y border-black/25 bg-black/[0.04]">
          {head.map((cell, index) => (
            <th key={index} className={`px-2 py-1.5 font-semibold ${alignClass(align[index])}`}>
              {inline(cell, `${keyPrefix}-h${index}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {body.map((row, rowIndex) => (
          <tr key={rowIndex} className="border-b border-black/10">
            {head.map((_, cellIndex) => (
              <td key={cellIndex} className={`px-2 py-1.5 align-top ${alignClass(align[cellIndex])}`}>
                {inline(row[cellIndex] ?? "", `${keyPrefix}-${rowIndex}-${cellIndex}`)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Markdown({ source, className = "" }: { source: string; className?: string }) {
  const blocks = parseBlocks(source);

  return (
    <div className={`space-y-5 text-[1.0625rem] leading-8 text-text-primary/90 ${className}`}>
      {blocks.map((block, index) => {
        const key = `b-${index}`;
        switch (block.kind) {
          case "h":
            return block.level === 1 ? (
              <h2 key={key} className="pt-4 font-display text-3xl font-semibold text-ink-900">{inline(block.text, key)}</h2>
            ) : block.level === 2 ? (
              <h2 key={key} className="pt-4 font-display text-2xl font-semibold text-ink-900">{inline(block.text, key)}</h2>
            ) : block.level === 3 ? (
              <h3 key={key} className="pt-2 font-display text-xl font-semibold text-ink-900">{inline(block.text, key)}</h3>
            ) : (
              <h4 key={key} className="pt-2 font-display text-lg font-semibold text-ink-900">{inline(block.text, key)}</h4>
            );
          case "list":
            return <MarkdownList key={key} block={block} keyPrefix={key} listClassName="space-y-2 pl-6" />;
          case "quote":
            return (
              <blockquote key={key} className="border-l-4 border-brand-700 bg-canvas-warm/60 py-2 pl-5 pr-3 font-display text-xl leading-8 text-ink-900">
                {inline(block.text, key)}
              </blockquote>
            );
          case "code":
            return (
              <pre key={key} className="overflow-x-auto rounded-card bg-ink-900 p-4 font-mono text-sm leading-6 text-text-inverse">
                <code>{block.text}</code>
              </pre>
            );
          case "img": {
            const src = safeUrl(block.src);
            if (!src) return <Fragment key={key} />;
            return (
              <figure key={key} className="my-8">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={block.alt} loading="lazy" className="w-full rounded-card border border-border object-cover" />
                {(block.caption || block.alt) && (
                  <figcaption className="mt-2 text-center text-sm text-text-primary/60">{block.caption || block.alt}</figcaption>
                )}
              </figure>
            );
          }
          case "hr":
          case "pagebreak":
            return <hr key={key} className="my-8 border-border" />;
          case "table":
            return (
              <div key={key} className="overflow-x-auto">
                <MarkdownTable rows={block.rows} align={block.align} keyPrefix={key} className="text-base" />
              </div>
            );
          default:
            return <p key={key}>{inline(block.text, key)}</p>;
        }
      })}
    </div>
  );
}

/**
 * Compact rendering for printed letters: 11pt type, single newlines kept,
 * tables and [[page]] breaks. Same safe parser as blog posts and documents.
 */
export function LetterMarkdown({ source }: { source: string }) {
  const blocks = parseBlocks(source, true);

  return (
    <div className="space-y-3 text-[11pt] leading-[1.55] text-ink-900">
      {blocks.map((block, index) => {
        const key = `l-${index}`;
        switch (block.kind) {
          case "h":
            return block.level === 1 ? (
              <h2 key={key} className="break-after-avoid pt-2 text-center font-display text-[14pt] font-semibold uppercase tracking-wide">
                {inline(block.text, key)}
              </h2>
            ) : block.level === 2 ? (
              <h3 key={key} className="break-after-avoid pt-2 font-display text-[12pt] font-semibold">{inline(block.text, key)}</h3>
            ) : (
              <h4 key={key} className="break-after-avoid pt-1 text-[10pt] font-semibold uppercase tracking-wide">{inline(block.text, key)}</h4>
            );
          case "list":
            return (
              <MarkdownList key={key} block={block} keyPrefix={key} listClassName="space-y-1 pl-6" itemClassName="break-inside-avoid" />
            );
          case "quote":
            return (
              <blockquote key={key} className="whitespace-pre-line border-l-2 border-ink-900/40 pl-4 italic">
                {inline(block.text, key)}
              </blockquote>
            );
          case "code":
            return (
              <pre key={key} className="whitespace-pre-wrap font-mono text-[10pt]">
                {block.text}
              </pre>
            );
          case "img": {
            const src = safeUrl(block.src);
            if (!src) return <Fragment key={key} />;
            // eslint-disable-next-line @next/next/no-img-element
            return <img key={key} src={src} alt={block.alt} className="max-h-[60mm] max-w-full object-contain" />;
          }
          case "table":
            return (
              <MarkdownTable key={key} rows={block.rows} align={block.align} keyPrefix={key} className="break-inside-avoid text-[10pt]" />
            );
          case "pagebreak":
            return <div key={key} aria-hidden className="break-after-page" data-pagebreak="" />;
          case "hr":
            return <hr key={key} className="border-ink-900/25" />;
          default:
            return (
              <p key={key} className="whitespace-pre-line text-justify">
                {inline(block.text, key)}
              </p>
            );
        }
      })}
    </div>
  );
}
