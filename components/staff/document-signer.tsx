"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Dancing_Script } from "next/font/google";
import { Eraser, PenLine, Type, Upload } from "lucide-react";
import { signDocument } from "@/app/staff/documents/actions";
import { removeSignatureBackground } from "@/lib/signature-image";
import type { SignatureMethod, SignatureMode } from "@/lib/documents";

const script = Dancing_Script({ subsets: ["latin"], weight: ["600"] });

const PAD_WIDTH = 520;
const PAD_HEIGHT = 170;
const MAX_BYTES = 2 * 1024 * 1024;

const TABS: { method: SignatureMethod; label: string; icon: typeof PenLine }[] = [
  { method: "draw", label: "Draw", icon: PenLine },
  { method: "type", label: "Type", icon: Type },
  { method: "upload", label: "Upload image", icon: Upload },
];

/**
 * Signature step for an HR document. The admin's signature_mode decides which
 * methods are offered: e-sign (draw / type), upload, or either.
 */
export default function DocumentSigner({
  documentId,
  mode,
  signerName,
  action = signDocument,
  beforeSubmit,
  onSigned,
  title = "Sign this document",
  submitLabel = "Sign document",
  consentText = "I agree that this electronic signature is my legal signature on this document. The date, time and my IP address are recorded.",
  consentAlways = false,
}: {
  documentId: string;
  mode: SignatureMode;
  signerName: string;
  /** Server action that stores the signature; defaults to the HR document action. */
  action?: (formData: FormData) => Promise<{ ok: boolean; message: string }>;
  /** Adds fields (e.g. location, a one-time code) before submitting; return false to stop. */
  beforeSubmit?: (formData: FormData) => Promise<boolean>;
  onSigned?: () => void;
  title?: string;
  submitLabel?: string;
  consentText?: string;
  /** Ask for name + consent for uploads too (external signers). */
  consentAlways?: boolean;
}) {
  const router = useRouter();
  const tabs = TABS.filter((tab) => (mode === "upload" ? tab.method === "upload" : mode === "esign" ? tab.method !== "upload" : true));
  const [method, setMethod] = useState<SignatureMethod>(tabs[0].method);
  const [name, setName] = useState(signerName);
  const [consent, setConsent] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [upload, setUpload] = useState<{ file: File; original: File; preview: string; cleaned: boolean } | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);

  const esign = method !== "upload" || consentAlways;

  // Sharp strokes on high-DPI screens: scale the backing store, draw in CSS pixels.
  useEffect(() => {
    if (method !== "draw") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = PAD_WIDTH * ratio;
    canvas.height = PAD_HEIGHT * ratio;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.lineWidth = 2.4;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#13212b";
    setHasDrawn(false);
  }, [method]);

  useEffect(() => () => {
    if (upload) URL.revokeObjectURL(upload.preview);
  }, [upload]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * PAD_WIDTH, y: ((event.clientY - rect.top) / rect.height) * PAD_HEIGHT };
  };

  function onPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    last.current = point(event);
  }

  function onPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !last.current) return;
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    const next = point(event);
    context.beginPath();
    context.moveTo(last.current.x, last.current.y);
    context.lineTo(next.x, next.y);
    context.stroke();
    last.current = next;
    if (!hasDrawn) setHasDrawn(true);
  }

  function stopDrawing() {
    drawing.current = false;
    last.current = null;
  }

  function clearPad() {
    const canvas = canvasRef.current;
    canvas?.getContext("2d")?.clearRect(0, 0, PAD_WIDTH, PAD_HEIGHT);
    setHasDrawn(false);
  }

  function chooseFile(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setMessage({ ok: false, text: "Use a PNG, JPG or WebP image." });
      return;
    }
    if (file.size > MAX_BYTES) {
      setMessage({ ok: false, text: "The image must be smaller than 2 MB." });
      return;
    }
    setMessage(null);
    void prepareUpload(file, true);
  }

  /** Clears the paper behind the ink so only the signature lands on the page. */
  async function prepareUpload(original: File, clean: boolean) {
    setCleaning(clean);
    let file = original;
    if (clean) {
      try {
        file = await removeSignatureBackground(original, { strength: 0.5 });
      } catch (error) {
        setMessage({ ok: false, text: error instanceof Error ? `${error.message} Using the original image.` : "Using the original image." });
        clean = false;
      }
    }
    setCleaning(false);
    setUpload((current) => {
      if (current) URL.revokeObjectURL(current.preview);
      return { file, original, preview: URL.createObjectURL(file), cleaned: clean };
    });
  }

  const toBlob = (canvas: HTMLCanvasElement) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png"));

  /** Renders the typed name in the handwriting font onto a transparent PNG. */
  async function typedSignature() {
    await document.fonts.load(`600 64px ${script.style.fontFamily}`);
    const canvas = document.createElement("canvas");
    const ratio = 2;
    canvas.width = PAD_WIDTH * ratio;
    canvas.height = PAD_HEIGHT * ratio;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.scale(ratio, ratio);
    let size = 64;
    context.font = `600 ${size}px ${script.style.fontFamily}`;
    while (context.measureText(name).width > PAD_WIDTH - 40 && size > 24) {
      size -= 2;
      context.font = `600 ${size}px ${script.style.fontFamily}`;
    }
    context.fillStyle = "#13212b";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(name, PAD_WIDTH / 2, PAD_HEIGHT / 2 + 6);
    return toBlob(canvas);
  }

  const ready =
    (method === "draw" && hasDrawn) || (method === "type" && name.trim().length >= 2) || (method === "upload" && upload !== null);

  function submit() {
    setMessage(null);
    startTransition(async () => {
      let blob: Blob | null = null;
      if (method === "draw" && canvasRef.current) blob = await toBlob(canvasRef.current);
      if (method === "type") blob = await typedSignature();
      const file = method === "upload" ? upload?.file : blob ? new File([blob], "signature.png", { type: "image/png" }) : undefined;
      if (!file) {
        setMessage({ ok: false, text: "Add your signature first." });
        return;
      }

      const formData = new FormData();
      if (beforeSubmit && !(await beforeSubmit(formData))) return;
      formData.append("id", documentId);
      formData.append("method", method);
      formData.append("file", file);
      if (esign) {
        formData.append("name", name);
        if (consent) formData.append("consent", "on");
      }
      const result = await action(formData);
      setMessage({ ok: result.ok, text: result.message });
      if (result.ok) {
        onSigned?.();
        router.refresh();
      }
    });
  }

  return (
    <div className="rounded-card border border-brand-700/25 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-ink-900">{title}</p>
          <p className="mt-0.5 text-xs leading-5 text-text-primary/60">
            {mode === "upload"
              ? "Upload a clear photo or scan of your handwritten signature on white paper."
              : mode === "esign"
                ? "Sign on screen by drawing or typing your name."
                : "Sign on screen, or upload an image of your handwritten signature."}
          </p>
        </div>
        {tabs.length > 1 && (
          <div role="tablist" aria-label="Signing method" className="inline-flex rounded-card border border-border bg-canvas-warm p-0.5">
            {tabs.map(({ method: value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={method === value}
                onClick={() => {
                  setMethod(value);
                  setMessage(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors ${
                  method === value ? "bg-white text-ink-900 shadow-sm" : "text-text-primary/65 hover:text-ink-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4">
        {method === "draw" && (
          <div>
            <div className="relative overflow-hidden rounded-card border border-dashed border-border bg-canvas-warm/40">
              <canvas
                ref={canvasRef}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={stopDrawing}
                onPointerLeave={stopDrawing}
                aria-label="Signature pad: draw your signature"
                className="block aspect-[52/17] w-full cursor-crosshair touch-none"
              />
              <div aria-hidden className="pointer-events-none absolute inset-x-6 bottom-[26%] border-b border-ink-900/20" />
              <span aria-hidden className="pointer-events-none absolute bottom-[27%] left-6 text-lg leading-none text-ink-900/30">
                ×
              </span>
              {!hasDrawn && (
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-text-primary/40">
                  Draw your signature here
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={clearPad}
              disabled={pending || !hasDrawn}
              className="mt-2 inline-flex items-center gap-1.5 text-xs text-text-primary/65 hover:text-ink-900 disabled:opacity-40"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden /> Clear
            </button>
          </div>
        )}

        {method === "type" && (
          <div className="flex aspect-[52/17] w-full items-center justify-center overflow-hidden rounded-card border border-dashed border-border bg-canvas-warm/40 px-6">
            <span className={`${script.className} truncate text-[clamp(1.75rem,6vw,3.25rem)] text-[#13212b]`}>
              {name.trim() || "Your name"}
            </span>
          </div>
        )}

        {method === "upload" && (
          <div
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              chooseFile(event.dataTransfer.files?.[0]);
            }}
            className="flex aspect-[52/17] w-full flex-col items-center justify-center gap-2 rounded-card border border-dashed border-border bg-canvas-warm/40 p-4 text-center"
          >
            {cleaning ? (
              <p className="text-xs text-text-primary/60">Removing the background…</p>
            ) : upload ? (
              // Checkerboard shows that the background is now transparent.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={upload.preview}
                alt="Signature preview"
                className="max-h-[70%] max-w-full object-contain"
                style={upload.cleaned ? { backgroundImage: "repeating-conic-gradient(#e7e2d8 0% 25%, transparent 0% 50%)", backgroundSize: "12px 12px" } : undefined}
              />
            ) : (
              <Upload className="h-6 w-6 text-text-primary/40" aria-hidden />
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-text-primary/60">
              <button type="button" onClick={() => fileRef.current?.click()} className="font-medium text-brand-700 underline underline-offset-2">
                {upload ? "Choose another image" : "Choose an image"}
              </button>
              <span>or drop it here · PNG, JPG or WebP, up to 2 MB</span>
            </div>
            {upload && (
              <label className="flex items-center gap-2 text-xs text-text-primary/70">
                <input type="checkbox" checked={upload.cleaned} onChange={(event) => void prepareUpload(upload.original, event.target.checked)} className="h-4 w-4 accent-brand-700" />
                Remove the paper background (only the ink is placed on the page)
              </label>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => {
                chooseFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>
        )}
      </div>

      {esign && (
        <div className="mt-4 grid gap-3">
          <label className="block">
            <span className="block text-xs uppercase tracking-[0.18em] text-text-primary/60">Full legal name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              maxLength={120}
              className="mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm focus:border-brand-700 focus:outline-none"
            />
          </label>
          <label className="flex items-start gap-2 text-xs leading-5 text-text-primary/75">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-700" />
            {consentText}
          </label>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={submit}
          disabled={pending || cleaning || !ready || (esign && (!consent || name.trim().length < 2))}
          className="rounded-card bg-brand-700 px-5 py-2.5 text-sm font-medium text-text-inverse transition-colors hover:bg-ink-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? "Signing…" : submitLabel}
        </button>
        {message && (
          <p role="status" className={`text-xs ${message.ok ? "text-success" : "text-error"}`}>
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}
