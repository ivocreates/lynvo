import { NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/auth";
import { messageFor, readAttachment } from "@/lib/mail";

/** Downloads an attachment from a message the signed-in person's mailbox holds. */
export async function GET(_request: Request, { params }: { params: { id: string; index: string } }) {
  const profile = await getCurrentProfile();
  if (!profile || profile.role === "client") return new NextResponse("Not found", { status: 404 });
  const found = await messageFor(profile, params.id);
  const file = found?.message.attachments[Number(params.index)];
  if (!file) return new NextResponse("Not found", { status: 404 });
  const object = await readAttachment(file.key);
  if (!object) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(object.body, {
    headers: {
      "Content-Type": file.mimeType || "application/octet-stream",
      // Always a download: an attached .html or .svg must never render on the app's origin.
      "Content-Disposition": `attachment; filename="${file.filename.replace(/"/g, "")}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
