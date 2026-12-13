import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { hasRole, requirePermission } from "@/lib/auth";
import { DriveError, FOLDER, driveConfig, guard, listFolder, pathTo, searchFiles, type DriveFile } from "@/lib/growth/drive";
import PageHeader from "@/components/admin/page-header";
import DriveBrowser from "@/components/drive/drive-browser";

export const metadata = { title: "Company Drive" };

export default async function DrivePage({ searchParams }: { searchParams: { folder?: string; q?: string } }) {
  const profile = await requirePermission("drive");
  const admin = hasRole(profile, "admin");
  const config = await driveConfig();

  if (!config) {
    return (
      <div className="max-w-3xl">
        <PageHeader stamp="COMPANY DRIVE" title="Company Drive" description="Store and share company files in Google Drive, right from LYNVO OS." />
        <div className="rounded-card border border-dashed border-border bg-surface p-6 text-sm text-text-primary/80">
          Google Drive isn&apos;t connected yet.{" "}
          {admin ? (
            <>
              Follow the four steps in <Link href="/admin/growth/connections#drive" className="text-brand-700 underline">Connections → Google Drive</Link> (about 10 minutes).
            </>
          ) : (
            "Ask an admin to connect it."
          )}
        </div>
      </div>
    );
  }

  const q = (searchParams.q ?? "").trim().slice(0, 100);
  let files: DriveFile[] = [];
  let trail: { id: string; name: string }[] = [{ id: config.rootId, name: "Company Drive" }];
  let folderId = config.rootId;
  let error = "";
  try {
    const checked = await guard(searchParams.folder || null);
    folderId = checked.id;
    if (q) files = await searchFiles(q, config.rootId);
    else {
      const [list, path] = await Promise.all([listFolder(folderId), folderId === config.rootId ? Promise.resolve(trail) : pathTo(folderId, config.rootId)]);
      files = list.files;
      trail = path;
    }
  } catch (caught) {
    error = caught instanceof DriveError ? caught.message : "Google Drive didn't respond. Refresh to try again.";
  }

  return (
    <div className="max-w-5xl">
      <PageHeader
        stamp="COMPANY DRIVE"
        title="Company Drive"
        description={`Files live in the “LYNVO OS” folder of ${config.email ?? "the company Google account"}. Upload, download, organise in folders. Deleted files go to Google Drive's bin for 30 days.`}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <nav aria-label="Folder path" className="flex min-w-0 flex-1 flex-wrap items-center gap-1 text-sm">
          {q ? (
            <>
              <Link href="/admin/drive" className="text-brand-700 hover:underline">Company Drive</Link>
              <ChevronRight aria-hidden className="h-4 w-4 text-text-primary/40" />
              <span className="text-ink-900">Search: “{q}”</span>
            </>
          ) : (
            trail.map((crumb, index) => (
              <span key={crumb.id} className="flex items-center gap-1">
                {index > 0 && <ChevronRight aria-hidden className="h-4 w-4 text-text-primary/40" />}
                {index === trail.length - 1 ? (
                  <span className="font-medium text-ink-900">{crumb.name}</span>
                ) : (
                  <Link href={index === 0 ? "/admin/drive" : `/admin/drive?folder=${crumb.id}`} className="text-brand-700 hover:underline">{crumb.name}</Link>
                )}
              </span>
            ))
          )}
        </nav>
        <form action="/admin/drive" className="w-full sm:w-64">
          <input name="q" defaultValue={q} placeholder="Search files and text" className="w-full rounded-card border border-border bg-canvas-warm px-3 py-1.5 text-sm" />
        </form>
      </div>

      {error ? (
        <p className="rounded-card bg-warning/10 p-4 text-sm text-warning">
          {error}
          {admin && (
            <>
              {" "}
              <Link href="/admin/growth/connections#drive" className="underline">Open Connections</Link>
            </>
          )}
        </p>
      ) : (
        <DriveBrowser
          folderId={folderId}
          searching={Boolean(q)}
          files={files.map((file) => ({
            id: file.id,
            name: file.name,
            folder: file.mimeType === FOLDER,
            mimeType: file.mimeType,
            size: file.size ? Number(file.size) : null,
            modified: file.modifiedTime,
            link: file.webViewLink ?? null,
          }))}
        />
      )}
    </div>
  );
}
