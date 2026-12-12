import { NextResponse, type NextRequest } from "next/server";
import { can, getCurrentProfile, recordAudit } from "@/lib/auth";
import { getMediaBucket } from "@/lib/db/cloudflare";

/**
 * PUT /admin/growth/upload  (body: the raw file, Content-Type set)
 * Reels made in the browser and images for social posts. Stored under
 * social/ in R2 and served publicly at /media/social/… so Instagram and
 * Facebook can fetch them.
 */

const TYPES: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_BYTES = 100 * 1024 * 1024;

export async function PUT(request: NextRequest) {
  const profile = await getCurrentProfile();
  if (!profile || !((await can(profile, "website")) || (await can(profile, "crm")))) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const extension = TYPES[type];
  const size = Number(request.headers.get("content-length") ?? 0);
  if (!extension) return NextResponse.json({ error: "Use an MP4 video or a JPG, PNG or WebP image." }, { status: 415 });
  if (!size || !request.body) return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  if (size > MAX_BYTES) return NextResponse.json({ error: "Files can be up to 100 MB." }, { status: 413 });

  const key = `social/${crypto.randomUUID()}.${extension}`;
  try {
    const Fixed = (globalThis as { FixedLengthStream?: new (length: number) => TransformStream }).FixedLengthStream;
    if (Fixed) {
      const { readable, writable } = new Fixed(size);
      await Promise.all([request.body.pipeTo(writable), getMediaBucket().put(key, readable, { httpMetadata: { contentType: type } })]);
    } else {
      await getMediaBucket().put(key, await request.arrayBuffer(), { httpMetadata: { contentType: type } });
    }
  } catch (error) {
    console.error("[growth upload] R2 put failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Upload failed. Please try again." }, { status: 500 });
  }
  await recordAudit("upload", "social_posts", null, { key, size });
  return NextResponse.json({ ok: true, url: `/media/${key}`, kind: type.startsWith("video/") ? "video" : "image" });
}
