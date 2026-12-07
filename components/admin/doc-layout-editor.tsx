"use client";

import { useRef, useState } from "react";
import PartnerSignatures from "@/components/documents/partner-signatures";
import {
  DEFAULT_STAMP,
  LAYOUT_PARTS,
  SIGNATURE_BLOCK,
  marksFor,
  signerKinds,
  type DocLayout,
  type LayoutPart,
  type Mark,
  type PartnerSignature,
  type Signatories,
} from "@/lib/documents";

type Defaults = { signatories: Signatories; marks: Mark[]; hide: LayoutPart[] };

const AREAS = ["Header", "Body", "Signatures", "Footer"] as const;

/**
 * Drag-and-drop layout of the signature area: each partner's signature and
 * as many company stamps as needed (one, two...). Click an image to select
 * it, drag to move, arrow keys to nudge, sliders to resize or tilt.
 *  - mode "default": Settings → Letterhead & signatures. Posts
 *    doc_default_signatories, doc_marks and doc_hidden_parts.
 *  - mode "document": one HR document. Posts `layout` (JSON) with only what
 *    differs from the defaults.
 */
export default function DocLayoutEditor({
  mode,
  partners,
  stampUrl,
  companyName,
  defaults,
  initial,
}: {
  mode: "default" | "document";
  partners: [PartnerSignature, PartnerSignature];
  stampUrl: string;
  companyName: string;
  defaults: Defaults;
  /** Document mode: the document's own overrides (already resolved marks if it has its own). */
  initial?: DocLayout;
}) {
  const startSignatories = initial?.signatories ?? defaults.signatories;
  const startMarks =
    initial?.marks ?? (startSignatories === defaults.signatories ? defaults.marks : marksFor(startSignatories, defaults.marks));
  const [signatories, setSignatories] = useState<Signatories>(startSignatories);
  const [ownMarks, setOwnMarks] = useState(mode === "default" || Boolean(initial?.marks));
  const [marks, setMarks] = useState<Mark[]>(startMarks);
  const [selected, setSelected] = useState<string | null>(null);
  const [ownParts, setOwnParts] = useState(mode === "default" || Boolean(initial?.hide));
  const [hidden, setHidden] = useState<Set<LayoutPart>>(new Set(initial?.hide ?? defaults.hide));
  const drag = useRef<{ id: string; x: number; y: number; startX: number; startY: number } | null>(null);

  const effectiveHidden = ownParts ? hidden : new Set(defaults.hide);
  const stamps = marks.filter((mark) => mark.kind === "stamp");
  const current = marks.find((mark) => mark.id === selected) ?? null;

  const change = (next: Mark[]) => {
    setOwnMarks(true);
    setMarks(next);
  };
  const patch = (id: string, values: Partial<Mark>) => change(marks.map((mark) => (mark.id === id ? { ...mark, ...values } : mark)));

  function chooseSignatories(value: Signatories) {
    setSignatories(value);
    // Signatures jump to the new signature lines; stamps stay where they are.
    setMarks((list) => marksFor(value, list));
    setSelected(null);
  }

  function addStamp() {
    const index = stamps.length;
    const blocks = Math.max(signerKinds(signatories).length, 1);
    const id = `stamp${Date.now().toString(36)}`;
    const x = index === 0 ? DEFAULT_STAMP.x : Math.min(index, blocks - 1) * (SIGNATURE_BLOCK.width + SIGNATURE_BLOCK.gap) + DEFAULT_STAMP.x + (index >= blocks ? 40 : 0);
    change([...marks, { id, kind: "stamp", x, y: DEFAULT_STAMP.y, size: DEFAULT_STAMP.size, rotate: index % 2 ? 6 : DEFAULT_STAMP.rotate }]);
    setSelected(id);
  }

  function resetPositions() {
    change(marksFor(signatories, stamps.length ? stamps.map((stamp, index) => ({ ...stamp, x: DEFAULT_STAMP.x + index * (SIGNATURE_BLOCK.width + SIGNATURE_BLOCK.gap), y: DEFAULT_STAMP.y, size: DEFAULT_STAMP.size, rotate: DEFAULT_STAMP.rotate })) : []));
  }

  const layoutValue: DocLayout = {
    ...(initial?.signatories || signatories !== defaults.signatories ? { signatories } : {}),
    ...(ownMarks ? { marks } : {}),
    ...(ownParts ? { hide: [...hidden] } : {}),
  };

  function togglePart(key: LayoutPart) {
    setOwnParts(true);
    setHidden((list) => {
      const next = new Set(ownParts ? list : defaults.hide);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const label = (mark: Mark) =>
    mark.kind === "stamp" ? `Stamp ${stamps.findIndex((stamp) => stamp.id === mark.id) + 1}` : `${partners[mark.kind === "sig1" ? 0 : 1].name}'s signature`;

  const radio = (value: Signatories, title: string, hint: string) => (
    <label
      key={value}
      className="flex cursor-pointer items-start gap-2 rounded-card border border-border bg-canvas-warm/60 px-3 py-2 text-sm transition-colors hover:border-brand-500 has-[:checked]:border-brand-700 has-[:checked]:bg-brand-700/5"
    >
      <input type="radio" checked={signatories === value} onChange={() => chooseSignatories(value)} className="mt-0.5 h-4 w-4 accent-brand-700" />
      <span>
        <span className="block font-medium text-ink-900">{title}</span>
        <span className="block text-xs text-text-primary/60">{hint}</span>
      </span>
    </label>
  );

  const missing = [
    signerKinds(signatories).includes("sig1") && !partners[0].url && partners[0].name,
    signerKinds(signatories).includes("sig2") && !partners[1].url && partners[1].name,
  ].filter(Boolean);

  return (
    <div className="space-y-5">
      {mode === "default" ? (
        <>
          <input type="hidden" name="doc_default_signatories" value={signatories} />
          <input type="hidden" name="doc_marks" value={JSON.stringify(marks)} />
          <input type="hidden" name="doc_hidden_parts" value={JSON.stringify([...hidden])} />
        </>
      ) : (
        <input type="hidden" name="layout" value={JSON.stringify(layoutValue)} />
      )}

      <fieldset>
        <legend className="text-xs uppercase tracking-[0.18em] text-text-primary/60">Who signs for LYNVO</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {radio("both", "Both partners", `${partners[0].name} and ${partners[1].name}`)}
          {radio("first", `${partners[0].name} only`, partners[0].title)}
          {radio("second", `${partners[1].name} only`, partners[1].title)}
          {radio("none", "No partner signature", "e.g. policies and notices")}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-xs uppercase tracking-[0.18em] text-text-primary/60">Signatures &amp; stamps</legend>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            onClick={addStamp}
            disabled={!stampUrl || stamps.length >= 6}
            className="rounded-card border border-border px-3 py-1.5 hover:border-brand-700 hover:text-brand-700 disabled:opacity-50"
          >
            + Add stamp
          </button>
          <span className="text-xs text-text-primary/60">
            {stamps.length === 0 ? "No stamp" : stamps.length === 1 ? "1 stamp" : `${stamps.length} stamps`}
          </span>
          <button type="button" onClick={resetPositions} className="ml-auto text-xs text-text-primary/60 underline">
            Reset positions
          </button>
          {mode === "document" && (
            <label className="inline-flex w-full items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={!ownMarks}
                onChange={(event) => {
                  setOwnMarks(!event.target.checked);
                  if (event.target.checked) setMarks(signatories === defaults.signatories ? defaults.marks : marksFor(signatories, defaults.marks));
                }}
                className="h-4 w-4 accent-brand-700"
              />
              Use the default positions
            </label>
          )}
        </div>
        {!stampUrl && <p className="mt-2 text-xs text-warning">No stamp image uploaded yet. Add one under Settings → Letterhead &amp; signatures.</p>}
        {missing.length > 0 && <p className="mt-2 text-xs text-warning">No signature image uploaded for {missing.join(" and ")}.</p>}

        <div
          className="mt-3 overflow-x-auto rounded-card border border-dashed border-border bg-white px-8 pb-8 pt-16 text-[12px] text-ink-900"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setSelected(null);
          }}
        >
          <PartnerSignatures
            partners={partners}
            signatories={signatories}
            marks={marks}
            stampUrl={stampUrl}
            companyName={effectiveHidden.has("signer_company") ? null : companyName}
            renderMark={(mark, src, style) => (
              <div
                key={mark.id}
                role="button"
                tabIndex={0}
                aria-label={`${label(mark)}. Drag to move, or select and use the arrow keys.`}
                aria-pressed={selected === mark.id}
                style={{ ...style, touchAction: "none" }}
                className={`cursor-move rounded outline-none ${selected === mark.id ? "ring-2 ring-brand-700" : "hover:ring-2 hover:ring-brand-700/40"}`}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setSelected(mark.id);
                  drag.current = { id: mark.id, x: event.clientX, y: event.clientY, startX: mark.x, startY: mark.y };
                }}
                onPointerMove={(event) => {
                  const active = drag.current;
                  if (!active || active.id !== mark.id) return;
                  patch(mark.id, { x: Math.round(active.startX + event.clientX - active.x), y: Math.round(active.startY + event.clientY - active.y) });
                }}
                onPointerUp={() => (drag.current = null)}
                onPointerCancel={() => (drag.current = null)}
                onFocus={() => setSelected(mark.id)}
                onKeyDown={(event) => {
                  const step = event.shiftKey ? 10 : 2;
                  const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
                  const move = moves[event.key];
                  if (move) {
                    event.preventDefault();
                    patch(mark.id, { x: mark.x + move[0], y: mark.y + move[1] });
                  } else if ((event.key === "Delete" || event.key === "Backspace") && mark.kind === "stamp") {
                    event.preventDefault();
                    change(marks.filter((other) => other.id !== mark.id));
                    setSelected(null);
                  }
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={label(mark)} draggable={false} className="pointer-events-none h-auto w-full select-none mix-blend-multiply" />
              </div>
            )}
          />
        </div>

        {current ? (
          <div className="mt-3 rounded-card border border-border bg-canvas-warm/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-ink-900">{label(current)}</p>
              {current.kind === "stamp" ? (
                <button
                  type="button"
                  onClick={() => {
                    change(marks.filter((mark) => mark.id !== current.id));
                    setSelected(null);
                  }}
                  className="text-xs text-error underline"
                >
                  Remove this stamp
                </button>
              ) : (
                <span className="text-xs text-text-primary/55">To leave a signature out, change &ldquo;Who signs&rdquo;.</span>
              )}
            </div>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-text-primary/70">
                Size · {current.size}px
                <input type="range" min={30} max={320} value={current.size} onChange={(event) => patch(current.id, { size: Number(event.target.value) })} className="mt-1 w-full accent-brand-700" />
              </label>
              <label className="text-xs text-text-primary/70">
                Tilt · {current.rotate}°
                <input type="range" min={-45} max={45} value={current.rotate} onChange={(event) => patch(current.id, { rotate: Number(event.target.value) })} className="mt-1 w-full accent-brand-700" />
              </label>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-xs text-text-primary/55">
            Drag a signature or stamp to move it. Click one to resize or tilt it; arrow keys nudge (Shift for bigger steps), Delete removes a stamp.
          </p>
        )}
      </fieldset>

      <fieldset>
        <legend className="text-xs uppercase tracking-[0.18em] text-text-primary/60">Show on the page</legend>
        {mode === "document" && (
          <label className="mt-2 inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!ownParts}
              onChange={(event) => {
                setOwnParts(!event.target.checked);
                if (!event.target.checked) setHidden(new Set(defaults.hide));
              }}
              className="h-4 w-4 accent-brand-700"
            />
            Same as the default layout
          </label>
        )}
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          {AREAS.map((area) => (
            <div key={area}>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-text-primary/45">{area}</p>
              <div className="mt-1 space-y-1">
                {LAYOUT_PARTS.filter((part) => part.area === area).map((part) => (
                  <label key={part.key} className={`flex items-center gap-2 text-sm ${ownParts ? "" : "opacity-60"}`}>
                    <input type="checkbox" checked={!effectiveHidden.has(part.key)} onChange={() => togglePart(part.key)} className="h-4 w-4 accent-brand-700" />
                    {part.label}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
