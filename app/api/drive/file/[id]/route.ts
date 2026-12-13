import { NextResponse, type NextRequest } from "next/server";
import { can, getCurrentProfile } from "@/lib/auth";
import { DriveError, EXPORTS, FOLDER, getFile, google, guard } from "@/lib/growth/drive";

/** Download (or open in the browser with ?inline=1) a file from the company Drive. */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const profile = await getCurrentProfile();
  if (!profile || !(await can(profile, "drive"))) return new NextResponse("Not found", { status: 404 });
  try {
    await guard(params.id);
    const file = await getFile(params.id);
    if (file.mimeType === FOLDER) return new NextResponse("That's a folder.", { status: 400 });
    const exported = EXPORTS[file.mimeType];
    if (file.mimeType.startsWith("application/vnd.google-apps.") && !exported) return new NextResponse("This kind of Google file can only be opened in Google Drive.", { status: 415 });
    const upstream = (await google(
      exported ? `/files/${encodeURIComponent(file.id)}/export?mimeType=${encodeURIComponent(exported.mime)}` : `/files/${encodeURIComponent(file.id)}?alt=media`,
      { raw: true },
    )) as Response;
    if (!upstream.ok || !upstream.body) return new NextResponse("Google Drive couldn't send that file.", { status: 502 });
    const name = exported ? `${file.name}.${exported.ext}` : file.name;
    const type = exported?.mime ?? file.mimeType ?? "application/octet-stream";
    // Inline only for types that can't run script in our origin.
    const safeInline = /^(image\/(png|jpe?g|gif|webp)|application\/pdf|video\/mp4|audio\/mpeg|text\/plain)$/.test(type);
    const inline = request.nextUrl.searchParams.get("inline") === "1" && safeInline;
    const headers = new Headers({
      "content-type": type,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'",
    });
    const length = upstream.headers.get("content-length");
    if (length) headers.set("content-length", length);
    return new NextResponse(upstream.body, { headers });
  } catch (error) {
    return new NextResponse(error instanceof DriveError ? error.message : "Something went wrong.", { status: error instanceof DriveError ? 404 : 500 });
  }
}
