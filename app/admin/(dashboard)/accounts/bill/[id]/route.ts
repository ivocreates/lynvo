import { NextResponse } from "next/server";
import { getCurrentProfile, can } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { getMediaBucket } from "@/lib/db/cloudflare";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The bill kept with a ledger entry. Private: only people with Accounts access. */
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const profile = await getCurrentProfile();
  if (!profile || !(await can(profile, "accounts"))) return new NextResponse("Not allowed", { status: 403 });
  if (!UUID.test(params.id)) return new NextResponse("Not found", { status: 404 });

  const { data } = await createClient().from("ledger_entries").select("attachment_key, attachment_name").eq("id", params.id).maybeSingle();
  const entry = data as { attachment_key: string | null; attachment_name: string | null } | null;
  if (!entry?.attachment_key?.startsWith("private/bills/")) return new NextResponse("Not found", { status: 404 });

  const object = await getMediaBucket().get(entry.attachment_key);
  if (!object) return new NextResponse("Not found", { status: 404 });
  const name = (entry.attachment_name ?? "bill").replace(/[^\w.\- ]+/g, "_");
  return new NextResponse(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "Content-Disposition": `inline; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
