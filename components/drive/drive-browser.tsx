"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, ExternalLink, File, FileImage, FileSpreadsheet, FileText, FileVideo, Folder, FolderPlus, Loader2, Pencil, Trash2, Upload } from "lucide-react";
import { newFolder, renameItem, trashItem } from "@/app/admin/(dashboard)/drive/actions";

export type DriveItem = { id: string; name: string; folder: boolean; mimeType: string; size: number | null; modified: string; link: string | null };

const MAX_BYTES = 95 * 1024 * 1024;

function size(bytes: number | null) {
  if (bytes === null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

function Icon({ item }: { item: DriveItem }) {
  const className = "h-5 w-5 shrink-0";
  if (item.folder) return <Folder aria-hidden className={`${className} text-sand-400`} fill="currentColor" />;
  if (item.mimeType.startsWith("image/")) return <FileImage aria-hidden className={`${className} text-brand-700`} />;
  if (item.mimeType.startsWith("video/")) return <FileVideo aria-hidden className={`${className} text-brand-700`} />;
  if (/spreadsheet|excel|csv/.test(item.mimeType)) return <FileSpreadsheet aria-hidden className={`${className} text-success`} />;
  if (/document|word|pdf|text/.test(item.mimeType)) return <FileText aria-hidden className={`${className} text-brand-700`} />;
  return <File aria-hidden className={`${className} text-text-primary/60`} />;
}

const canPreview = (mime: string) => /^(image\/(png|jpe?g|gif|webp)|application\/pdf|video\/mp4|audio\/mpeg|text\/plain)$/.test(mime);

export default function DriveBrowser({ folderId, files, searching }: { folderId: string; files: DriveItem[]; searching: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [uploads, setUploads] = useState<{ name: string; state: "uploading" | "done" | "error"; message?: string }[]>([]);
  const [message, setMessage] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  async function upload(list: FileList | File[]) {
    const chosen = Array.from(list).slice(0, 20);
    if (!chosen.length) return;
    setUploads(chosen.map((file) => ({ name: file.name, state: "uploading" })));
    for (const [index, file] of chosen.entries()) {
      const update = (patch: { state: "done" | "error"; message?: string }) => setUploads((current) => current.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)));
      if (file.size > MAX_BYTES) {
        update({ state: "error", message: "Over 95 MB: upload it in Google Drive itself." });
        continue;
      }
      try {
        const response = await fetch(`/api/drive/upload?parent=${encodeURIComponent(folderId)}&name=${encodeURIComponent(file.name)}`, {
          method: "POST",
          headers: { "content-type": file.type || "application/octet-stream" },
          body: file,
        });
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        update(response.ok ? { state: "done" } : { state: "error", message: body.error ?? "Upload failed." });
      } catch {
        update({ state: "error", message: "Connection lost. Try again." });
      }
    }
    router.refresh();
  }

  async function act(key: string, task: () => Promise<{ ok: boolean; message: string }>) {
    setBusy(key);
    const result = await task();
    setBusy(null);
    setMessage(result.message);
    if (result.ok) {
      setRenaming(null);
      router.refresh();
    }
  }

  return (
    <div
      onDragOver={(event) => {
        if (searching) return;
        event.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(event) => {
        if (searching) return;
        event.preventDefault();
        setDrag(false);
        upload(event.dataTransfer.files);
      }}
      className={`rounded-card border bg-surface ${drag ? "border-2 border-dashed border-brand-700" : "border-border"}`}
    >
      {!searching && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <input ref={input} type="file" multiple className="hidden" onChange={(event) => event.target.files && upload(event.target.files)} />
          <button type="button" onClick={() => input.current?.click()} className="inline-flex items-center gap-1.5 rounded-card bg-ink-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">
            <Upload aria-hidden className="h-4 w-4" /> Upload
          </button>
          <button
            type="button"
            onClick={() => {
              const name = window.prompt("Folder name");
              if (name) act("folder", () => newFolder(folderId, name));
            }}
            className="inline-flex items-center gap-1.5 rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm"
          >
            {busy === "folder" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <FolderPlus aria-hidden className="h-4 w-4" />} New folder
          </button>
          <span className="text-xs text-text-primary/60">or drop files here</span>
        </div>
      )}

      {(uploads.length > 0 || message) && (
        <div className="space-y-1 border-b border-border bg-canvas-warm p-3 text-xs" role="status">
          {uploads.map((entry, index) => (
            <p key={index} className={entry.state === "error" ? "text-error" : entry.state === "done" ? "text-success" : "text-text-primary/70"}>
              {entry.state === "uploading" && <Loader2 aria-hidden className="mr-1 inline h-3 w-3 animate-spin" />}
              {entry.name}: {entry.state === "uploading" ? "uploading…" : entry.state === "done" ? "uploaded" : entry.message}
            </p>
          ))}
          {message && <p className="text-text-primary/80">{message}</p>}
        </div>
      )}

      {files.length === 0 ? (
        <p className="p-8 text-center text-sm text-text-primary/60">{searching ? "Nothing found." : "This folder is empty. Upload files or make a folder."}</p>
      ) : (
        <ul className="divide-y divide-border">
          {files.map((item) => (
            <li key={item.id} className="group flex items-center gap-3 px-3 py-2.5 hover:bg-canvas-warm/60">
              <Icon item={item} />
              <div className="min-w-0 flex-1">
                {renaming?.id === item.id ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      act(item.id, () => renameItem(item.id, renaming.name));
                    }}
                    className="flex gap-2"
                  >
                    <input autoFocus value={renaming.name} onChange={(event) => setRenaming({ id: item.id, name: event.target.value })} className="min-w-0 flex-1 rounded-card border border-border bg-surface px-2 py-1 text-sm" />
                    <button type="submit" className="rounded-card bg-ink-900 px-2 py-1 text-xs text-white">Save</button>
                    <button type="button" onClick={() => setRenaming(null)} className="text-xs text-text-primary/60">Cancel</button>
                  </form>
                ) : item.folder ? (
                  <Link href={`/admin/drive?folder=${item.id}`} className="block truncate text-sm font-medium text-ink-900 hover:underline">{item.name}</Link>
                ) : (
                  <a
                    href={`/api/drive/file/${item.id}${canPreview(item.mimeType) ? "?inline=1" : ""}`}
                    target={canPreview(item.mimeType) ? "_blank" : undefined}
                    rel="noreferrer"
                    className="block truncate text-sm text-ink-900 hover:underline"
                  >
                    {item.name}
                  </a>
                )}
                <p className="text-xs text-text-primary/50">
                  {new Date(item.modified).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                  {item.size !== null && ` · ${size(item.size)}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                {!item.folder && (
                  <a href={`/api/drive/file/${item.id}`} className="rounded p-1.5 hover:bg-surface" title="Download" aria-label={`Download ${item.name}`}>
                    <Download aria-hidden className="h-4 w-4" />
                  </a>
                )}
                {item.link && (
                  <a href={item.link} target="_blank" rel="noreferrer" className="rounded p-1.5 hover:bg-surface" title="Open in Google Drive (needs access to the company Google account)" aria-label={`Open ${item.name} in Google Drive`}>
                    <ExternalLink aria-hidden className="h-4 w-4" />
                  </a>
                )}
                <button type="button" onClick={() => setRenaming({ id: item.id, name: item.name })} className="rounded p-1.5 hover:bg-surface" title="Rename" aria-label={`Rename ${item.name}`}>
                  <Pencil aria-hidden className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => window.confirm(`Move “${item.name}” to the bin?${item.folder ? " Everything inside goes too." : ""}`) && act(item.id, () => trashItem(item.id, item.name))}
                  className="rounded p-1.5 text-error hover:bg-surface"
                  title="Delete"
                  aria-label={`Delete ${item.name}`}
                >
                  {busy === item.id ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Trash2 aria-hidden className="h-4 w-4" />}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
