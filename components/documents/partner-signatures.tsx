import type { CSSProperties, ReactNode } from "react";
import { SIGNATURE_BLOCK, signerKinds, type Mark, type PartnerSignature, type Signatories } from "@/lib/documents";

/**
 * The designated partners' signature lines with their signatures and the
 * company stamp(s) placed over them. Every image is positioned in pixels from
 * the top-left of this row, so the layout editor
 * (components/admin/doc-layout-editor.tsx) and the printed letterhead put
 * them in exactly the same place.
 */
export default function PartnerSignatures({
  partners,
  signatories,
  marks,
  stampUrl,
  companyName,
  renderMark,
  className = "",
}: {
  partners: [PartnerSignature, PartnerSignature];
  signatories: Signatories;
  marks: Mark[];
  stampUrl: string;
  /** Printed under each title; null hides it. */
  companyName: string | null;
  /** The editor swaps in draggable images. */
  renderMark?: (mark: Mark, src: string, style: CSSProperties) => ReactNode;
  className?: string;
}) {
  const kinds = signerKinds(signatories);
  const blocks = kinds.map((kind) => partners[kind === "sig1" ? 0 : 1]);
  const srcFor = (mark: Mark) =>
    mark.kind === "stamp" ? stampUrl : kinds.includes(mark.kind) ? partners[mark.kind === "sig1" ? 0 : 1].url : "";
  const placed = marks.map((mark) => ({ mark, src: srcFor(mark) })).filter((entry) => entry.src);
  if (blocks.length === 0 && placed.length === 0) return null;

  return (
    <div
      className={`relative flex ${className}`}
      style={{ gap: SIGNATURE_BLOCK.gap, minWidth: SIGNATURE_BLOCK.width, minHeight: blocks.length ? undefined : SIGNATURE_BLOCK.imageHeight + 40 }}
    >
      {blocks.map((partner) => (
        <div key={`${partner.name}-${partner.title}`} style={{ width: SIGNATURE_BLOCK.width }}>
          <div style={{ height: SIGNATURE_BLOCK.imageHeight }} />
          <p className="border-t border-ink-900/40 pt-1 font-semibold">{partner.name}</p>
          <p className="text-ink-900/70">{partner.title}</p>
          {companyName && <p className="text-ink-900/70">{companyName}</p>}
        </div>
      ))}
      {placed.map(({ mark, src }) => {
        const style: CSSProperties = {
          position: "absolute",
          left: mark.x,
          top: mark.y,
          width: mark.size,
          transform: mark.rotate ? `rotate(${mark.rotate}deg)` : undefined,
          // Stamps sit on top of signatures, like ink on paper.
          zIndex: mark.kind === "stamp" ? 20 : 10,
        };
        return renderMark ? (
          renderMark(mark, src, style)
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={mark.id}
            src={src}
            alt={mark.kind === "stamp" ? "Company stamp" : "Signature"}
            className="pointer-events-none h-auto object-contain mix-blend-multiply"
            style={style}
          />
        );
      })}
    </div>
  );
}
