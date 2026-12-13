import { NextResponse, type NextRequest } from "next/server";
import { can, getCurrentProfile, recordAudit } from "@/lib/auth";
import { DriveError, guard, startUpload, type DriveFile } from "@/lib/growth/drive";

/** Workers accept request bodies up to 100 MB on the free plan. */
const MAX_BYTES = 95 * 1024 * 1024;

/**
 * Upload one file into a company Drive folder. The browser sends the raw bytes
 * (not a form) with ?parent=&name=; they're streamed straight to Google.
 */
export async function POST(request: NextRequest) {
  const profile = await getCurrentProfile();
  if (!profile || !(await can(profile, "drive"))) return NextResponse.json({ error: "You don't have access to the company Drive." }, { status: 403 });
  const params = request.nextUrl.searchParams;
  const name = (params.get("name") ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 200);
  const size = Number(request.headers.get("content-length") ?? 0);
  const type = (request.headers.get("content-type") ?? "application/octet-stream").split(";")[0].slice(0, 120);
  if (!name || !request.body) return NextResponse.json({ error: "No file." }, { status: 400 });
  if (!size) return NextResponse.json({ error: "Empty file." }, { status: 400 });
  if (size > MAX_BYTES) return NextResponse.json({ error: "Files over 95 MB can't go through LYNVO OS. Upload big files in Google Drive itself, into the LYNVO OS folder." }, { status: 413 });
  try {
    const { id: parent } = await guard(params.get("parent"));
    const session = await startUpload(name, type, size, parent);
    // A fixed-length stream lets Google see the size without buffering the whole file in memory.
    const Fixed = (globalThis as unknown as { FixedLengthStream?: new (length: number) => TransformStream }).FixedLengthStream;
    let body: BodyInit;
    if (Fixed) {
      const stream = new Fixed(size);
      request.body.pipeTo(stream.writable).catch(() => undefined);
      body = stream.readable;
    } else body = await request.arrayBuffer();
    const response = await fetch(session, { method: "PUT", headers: { "content-type": type, "content-length": String(size) }, body });
    const file = (await response.json().catch(() => ({}))) as DriveFile & { error?: { message?: string } };
    if (!response.ok || !file.id) return NextResponse.json({ error: file.error?.message ?? "Google Drive didn't accept the file." }, { status: 502 });
    await recordAudit("upload", "google_drive", null, { name, size });
    return NextResponse.json({ file });
  } catch (error) {
    return NextResponse.json({ error: error instanceof DriveError ? error.message : "Upload failed. Try again." }, { status: error instanceof DriveError ? 400 : 500 });
  }
}
