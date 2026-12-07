"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { recordAudit, requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { AiUnavailable, draftPortfolioEntry } from "@/lib/ai";
import { classify, draftProjectFrom, isIgnoreReason, loadWorkSources } from "@/lib/work-sources";

const back = (tab: string, flag: string) => redirect(`/admin/work?tab=${tab}&${flag}`);

/**
 * Creates a draft portfolio entry from a quote / invoice / engagement / deal
 * and opens it for editing. With use_ai, the card text, case-study paragraph,
 * tags and SEO are written by the AI from the same facts; if the AI is not
 * available the plain draft is saved instead.
 */
export async function addToWork(formData: FormData) {
  const profile = await requirePermission("website");
  const ref = String(formData.get("ref") ?? "");
  const useAi = formData.get("use_ai") === "1";
  const source = (await loadWorkSources()).find((entry) => entry.ref === ref);
  if (!source) back("add", "error=missing");
  if (source!.projectId) redirect(`/admin/projects/${source!.projectId}`);

  const db = createAdminClient();
  const draft: Record<string, unknown> = await draftProjectFrom(source!);
  let aiNote = "";
  if (useAi) {
    const rule = classify([source!.title, ...source!.items]);
    try {
      const ai = await draftPortfolioEntry({
        client: source!.clientName,
        kind: rule.kind,
        category: rule.category,
        items: source!.items,
        industry: source!.industry,
        city: source!.city,
        website: source!.website,
      });
      if (ai.title.trim()) draft.title = ai.title.trim().slice(0, 120);
      if (ai.excerpt.trim()) draft.excerpt = ai.excerpt.trim().slice(0, 400);
      if (ai.tags.length) draft.tags = ai.tags.map((tag) => tag.trim()).filter(Boolean).slice(0, 8);
      draft.seo_title = ai.seo_title.trim().slice(0, 70) || null;
      draft.seo_description = ai.seo_description.trim().slice(0, 170) || null;
      const scope = (draft.content as { scope?: string[] } | undefined)?.scope ?? [];
      draft.content = { ...(ai.summary.trim() ? { overview: ai.summary.trim() } : {}), ...(scope.length ? { scope } : {}) };
      aiNote = "&ai=1";
    } catch (error) {
      aiNote = `&ai=${encodeURIComponent(error instanceof AiUnavailable ? error.message : "The AI could not help this time.")}`;
    }
  }

  const { data, error } = await db.from("projects").insert(draft).select("id").single();
  if (error || !data) back("add", "error=save");
  const id = (data as { id: string }).id;

  if (ref.startsWith("engagement:")) {
    await db.from("client_engagements").update({ project_id: id }).eq("id", ref.slice("engagement:".length));
  }
  await recordAudit("project.drafted_from_source", "projects", id, { ref, ai: useAi, by: profile.id });
  revalidatePath("/admin/work");
  redirect(`/admin/projects/${id}?saved=1${aiNote}`);
}

/** "Don't add": hides a job from the to-add list (part payment, renewal, confidential...). */
export async function ignoreSource(formData: FormData) {
  const profile = await requirePermission("website");
  const ref = String(formData.get("ref") ?? "");
  const reason = String(formData.get("reason") ?? "irrelevant");
  const note = String(formData.get("note") ?? "").trim().slice(0, 300) || null;
  if (!/^(billing|engagement|lead):[\w-]+$/.test(ref)) back("add", "error=missing");

  const db = createAdminClient();
  await db.from("work_source_ignores").delete().eq("source_ref", ref);
  const { error } = await db
    .from("work_source_ignores")
    .insert({ source_ref: ref, reason: isIgnoreReason(reason) ? reason : "other", note, ignored_by: profile.id });
  if (error) back("add", "error=save");
  await recordAudit("work_source.ignored", "work_source_ignores", null, { ref, reason });
  revalidatePath("/admin/work");
  back("add", "ignored=1");
}

export async function restoreSource(formData: FormData) {
  await requirePermission("website");
  const ref = String(formData.get("ref") ?? "");
  await createAdminClient().from("work_source_ignores").delete().eq("source_ref", ref);
  await recordAudit("work_source.restored", "work_source_ignores", null, { ref });
  revalidatePath("/admin/work");
  back("ignored", "restored=1");
}

/** Publish / unpublish / feature straight from the portfolio list. */
export async function setProjectFlags(formData: FormData) {
  await requirePermission("website");
  const id = String(formData.get("id") ?? "");
  const updates: Record<string, unknown> = {};
  const status = formData.get("status");
  if (status === "draft" || status === "published") updates.status = status;
  const featured = formData.get("featured");
  if (featured === "1" || featured === "0") updates.featured = featured === "1";
  if (!id || Object.keys(updates).length === 0) back("portfolio", "error=missing");

  const { error } = await createAdminClient().from("projects").update(updates).eq("id", id);
  if (error) back("portfolio", "error=save");
  await recordAudit("update", "projects", id, updates);
  revalidatePath("/admin/work");
  revalidatePath("/archive");
  revalidatePath("/tech/work");
  revalidatePath("/");
  back("portfolio", "saved=1");
}
