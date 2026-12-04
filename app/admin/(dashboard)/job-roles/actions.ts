"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/db/server";
import { recordAudit, requireRole } from "@/lib/auth";
import { WORKSPACES, type Workspace } from "@/lib/company";

const WORKSPACE_VALUES = WORKSPACES.map((workspace) => workspace.value) as string[];

function fields(formData: FormData) {
  const workspace = String(formData.get("workspace") ?? "general");
  return {
    label: String(formData.get("label") ?? "").trim().slice(0, 80),
    description: String(formData.get("description") ?? "").trim().slice(0, 300) || null,
    workspace: (WORKSPACE_VALUES.includes(workspace) ? workspace : "general") as Workspace,
    order: Math.max(0, Math.min(999, Number(formData.get("order") ?? 0) || 0)),
    active: formData.get("active") !== "0",
  };
}

export async function saveJobRole(formData: FormData) {
  await requireRole("admin");
  const key = String(formData.get("key") ?? "").trim();
  const values = fields(formData);
  if (values.label.length < 2) redirect("/admin/job-roles?error=label");

  const db = createClient();
  if (key) {
    await db.from("job_roles").update(values).eq("key", key);
    await recordAudit("update", "job_roles", key, { label: values.label });
  } else {
    const newKey = values.label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || `role_${Date.now()}`;
    const { data: existing } = await db.from("job_roles").select("key").eq("key", newKey).maybeSingle();
    if (existing) redirect("/admin/job-roles?error=exists");
    await db.from("job_roles").insert({ key: newKey, ...values });
    await recordAudit("create", "job_roles", newKey, { label: values.label });
  }
  revalidatePath("/admin/job-roles");
  redirect("/admin/job-roles?saved=1");
}
