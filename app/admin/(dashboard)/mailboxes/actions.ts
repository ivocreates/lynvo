"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { recordAudit, requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { MAIL_DOMAINS, isEmail } from "@/lib/mail";
import { isRole } from "@/lib/roles";
import { suppress } from "@/lib/compliance";

const back = (query: string) => redirect(`/admin/mailboxes?${query}`);

function fields(formData: FormData) {
  const local = String(formData.get("local") ?? "").trim().toLowerCase();
  const domain = String(formData.get("domain") ?? "");
  const kind = formData.get("kind") === "personal" ? "personal" : "shared";
  const minRole = String(formData.get("min_role") ?? "");
  const forward = String(formData.get("forward_to") ?? "").trim().toLowerCase();
  return {
    address: `${local}@${domain}`,
    valid: /^[a-z0-9][a-z0-9._-]{0,40}$/.test(local) && (MAIL_DOMAINS as readonly string[]).includes(domain),
    display_name: String(formData.get("display_name") ?? "").trim().slice(0, 80) || "LYNVO",
    purpose: String(formData.get("purpose") ?? "").trim().slice(0, 300) || null,
    kind,
    owner_id: kind === "personal" ? String(formData.get("owner_id") ?? "") || null : null,
    min_role: kind === "shared" && isRole(minRole) ? minRole : null,
    job_roles: kind === "shared" ? formData.getAll("job_roles").map(String).slice(0, 20) : [],
    forward_to: forward && isEmail(forward) ? forward : null,
    signature: String(formData.get("signature") ?? "").trim().slice(0, 1000) || null,
    catch_all: formData.get("catch_all") === "on",
    branded: formData.get("branded") === "on",
    outreach: formData.get("outreach") === "on",
  };
}

export async function saveMailbox(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const { valid, ...row } = fields(formData);
  if (!valid) back("error=address");
  const db = createAdminClient();
  if (row.catch_all) await db.from("mailboxes").update({ catch_all: false }).eq("catch_all", true);
  const { error } = id
    ? await db.from("mailboxes").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id)
    : await db.from("mailboxes").insert({ id: crypto.randomUUID(), ...row });
  if (error) back("error=taken");
  await recordAudit(id ? "mailbox.updated" : "mailbox.created", "mailboxes", id || null, { address: row.address });
  revalidatePath("/admin/mailboxes");
  back("saved=1");
}

/** One switch for every mailbox: the LYNVO design, or the outreach rules. */
export async function setAllMailboxes(formData: FormData) {
  await requireAdmin();
  const field = formData.get("field") === "outreach" ? "outreach" : "branded";
  const value = String(formData.get("value") ?? "");
  const db = createAdminClient();
  if (field === "outreach" && value === "sales") {
    const { data } = await db.from("mailboxes").select("id, address");
    for (const box of (data ?? []) as { id: string; address: string }[]) {
      await db.from("mailboxes").update({ outreach: /^(sales|marketing|hello)@/i.test(box.address) }).eq("id", box.id);
    }
  } else {
    await db.from("mailboxes").update({ [field]: value === "1", updated_at: new Date().toISOString() }).neq("id", "");
  }
  await recordAudit("mailbox.bulk_update", "mailboxes", null, { field, value });
  revalidatePath("/admin/mailboxes");
  back("saved=1");
}

export async function addSuppression(formData: FormData) {
  const profile = await requireAdmin();
  const email = String(formData.get("email") ?? "");
  const ok = await suppress(email, "manual", { note: String(formData.get("note") ?? "").trim() || undefined, by: profile.id, source: "added by the team" });
  if (ok) await recordAudit("email.suppressed", "email_suppressions", null, { email });
  revalidatePath("/admin/mailboxes");
  redirect(`/admin/mailboxes?dnc=${ok ? "added" : "error"}#do-not-contact`);
}

export async function removeSuppression(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const db = createAdminClient();
  const { data } = await db.from("email_suppressions").select("email").eq("id", id).maybeSingle();
  await db.from("email_suppressions").delete().eq("id", id);
  await recordAudit("email.unsuppressed", "email_suppressions", id, { email: (data as { email?: string } | null)?.email ?? null });
  revalidatePath("/admin/mailboxes");
  redirect("/admin/mailboxes?dnc=removed#do-not-contact");
}

export async function setMailboxActive(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const active = formData.get("active") === "1";
  await createAdminClient().from("mailboxes").update({ active }).eq("id", id);
  await recordAudit(active ? "mailbox.enabled" : "mailbox.disabled", "mailboxes", id);
  revalidatePath("/admin/mailboxes");
  back("saved=1");
}

export async function addMember(formData: FormData) {
  await requireAdmin();
  const mailboxId = String(formData.get("mailbox_id") ?? "");
  const profileId = String(formData.get("profile_id") ?? "");
  if (mailboxId && profileId) {
    await createAdminClient().from("mailbox_members").upsert({ id: crypto.randomUUID(), mailbox_id: mailboxId, profile_id: profileId }, { onConflict: "mailbox_id,profile_id" });
    await recordAudit("mailbox.member_added", "mailboxes", mailboxId, { profileId });
  }
  revalidatePath("/admin/mailboxes");
  back("saved=1");
}

export async function removeMember(formData: FormData) {
  await requireAdmin();
  const mailboxId = String(formData.get("mailbox_id") ?? "");
  const profileId = String(formData.get("profile_id") ?? "");
  await createAdminClient().from("mailbox_members").delete().eq("mailbox_id", mailboxId).eq("profile_id", profileId);
  await recordAudit("mailbox.member_removed", "mailboxes", mailboxId, { profileId });
  revalidatePath("/admin/mailboxes");
  back("saved=1");
}
