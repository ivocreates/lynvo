"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ImagePlus, Loader2, X } from "lucide-react";
import { uploadImageAction } from "@/app/admin/(dashboard)/media/actions";

/**
 * Several images for a case study or product (brand identity boards,
 * stationery mock-ups, app screens). Upload many at once, reorder, remove.
 * Stored as a JSON array of URLs.
 */
export default function GalleryField({ name, label, defaultValue, help }: { name: string; label: string; defaultValue: string; help?: string }) {
  const [urls, setUrls] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(defaultValue || "[]");
      return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : [];
    } catch {
      return [];
    }
  });
  const [busy, setBusy] = useState(0);
  const [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setMessage("");
    const list = Array.from(files).slice(0, 30 - urls.length);
    setBusy(list.length);
    for (const file of list) {
      if (file.size > 5 * 1024 * 1024) {
        setMessage(`${file.name} is larger than 5 MB and was skipped.`);
        setBusy((count) => count - 1);
        continue;
      }
      const data = new FormData();
      data.append("file", file);
      data.append("folder", "projects");
      data.append("alt_text", label);
      try {
        const result = await uploadImageAction(data);
        if (result.ok && result.url) setUrls((current) => [...current, result.url as string]);
        else setMessage(result.message);
      } catch {
        setMessage("An upload failed. Check your connection and try again.");
      }
      setBusy((count) => count - 1);
    }
    if (input.current) input.current.value = "";
  }

  const move = (index: number, delta: number) =>
    setUrls((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  return (
    <div>
      <span className="block text-sm font-medium text-ink-900">{label}</span>
      <input type="hidden" name={name} value={JSON.stringify(urls)} />
      <div
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          void upload(event.dataTransfer.files);
        }}
        className="mt-1 rounded-card border border-dashed border-border bg-surface p-3"
      >
        {urls.length > 0 && (
          <ul className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
            {urls.map((url, index) => (
              <li key={`${url}-${index}`} className="group relative overflow-hidden rounded-card border border-border bg-canvas-warm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" className="aspect-[4/3] w-full object-cover" />
                <div className="absolute inset-x-0 bottom-0 flex justify-between bg-ink-900/60 p-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                  <button type="button" onClick={() => move(index, -1)} aria-label="Move left" className="rounded p-1 text-text-inverse hover:bg-white/20">
                    <ArrowLeft aria-hidden className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" onClick={() => setUrls((current) => current.filter((_, i) => i !== index))} aria-label="Remove image" className="rounded p-1 text-text-inverse hover:bg-white/20">
                    <X aria-hidden className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" onClick={() => move(index, 1)} aria-label="Move right" className="rounded p-1 text-text-inverse hover:bg-white/20">
                    <ArrowRight aria-hidden className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy > 0 || urls.length >= 30}
          className="inline-flex items-center gap-2 rounded-card border border-border px-3 py-2 text-sm hover:bg-canvas-warm disabled:opacity-60"
        >
          {busy > 0 ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <ImagePlus aria-hidden className="h-4 w-4" />}
          {busy > 0 ? `Uploading ${busy}…` : "Add images"}
        </button>
        <span className="ml-2 text-xs text-text-primary/60">or drop several here · up to 30</span>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif" multiple className="hidden" onChange={(event) => void upload(event.target.files)} />
      </div>
      {help && <p className="mt-1 text-xs text-text-primary/60">{help}</p>}
      {message && <p className="mt-1 text-xs text-error">{message}</p>}
    </div>
  );
}
