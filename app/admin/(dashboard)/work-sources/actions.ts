"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { recordAudit, requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { draftProjectFrom, loadWorkSources } from "@/lib/work-sources";

/** Creates a draft portfolio entry from a quote / invoice / engagement / deal and opens it for editing. */
export async function addToWork(formData: FormData) {
  await requirePermission("website");
  const ref = String(formData.get("ref") ?? "");
  const source = (await loadWorkSources()).find((entry) => entry.ref === ref);
  if (!source) redirect("/admin/work-sources?error=missing");
  if (source.projectId) redirect(`/admin/projects/${source.projectId}`);

  const db = createAdminClient();
  const draft = await draftProjectFrom(source);
  const { data, error } = await db.from("projects").insert(draft).select("id").single();
  if (error || !data) redirect("/admin/work-sources?error=save");
  const id = (data as { id: string }).id;

  if (ref.startsWith("engagement:")) {
    await db.from("client_engagements").update({ project_id: id }).eq("id", ref.slice("engagement:".length));
  }
  await recordAudit("project.drafted_from_source", "projects", id, { ref });
  revalidatePath("/admin/work-sources");
  redirect(`/admin/projects/${id}?saved=1`);
}
