"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { recordAudit, requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { isTopic, sendUpdate, upsertSubscriber, type Topic } from "@/lib/subscribers";

const back = (query: string): never => redirect(`/admin/subscribers?${query}`);

function readUpdate(formData: FormData) {
  const topic = String(formData.get("topic") ?? "updates");
  const link = String(formData.get("link") ?? "").trim();
  return {
    topic: (isTopic(topic) ? topic : "updates") as Topic,
    subject: String(formData.get("subject") ?? "").trim().slice(0, 200),
    body: String(formData.get("body") ?? "").trim().slice(0, 6000),
    link: /^https?:\/\/\S+$/i.test(link) ? link : null,
    linkLabel: String(formData.get("link_label") ?? "").trim().slice(0, 40) || null,
    sourceRef: String(formData.get("source_ref") ?? "").trim() || null,
  };
}

/** Sends an update (or a test to yourself first). */
export async function sendSubscriberUpdate(formData: FormData) {
  const profile = await requirePermission("website");
  const update = readUpdate(formData);
  const keep = `&draft=${encodeURIComponent(JSON.stringify({ ...update, body: update.body.slice(0, 2000) }))}`;
  if (update.subject.length < 3 || update.body.length < 10) back(`error=${encodeURIComponent("Add a subject and a short message.")}${keep}`);

  if (formData.get("test") === "1") {
    const result = await sendUpdate({ ...update, testTo: profile.email });
    back(result.ok ? `tested=${encodeURIComponent(profile.email)}${keep}` : `error=${encodeURIComponent(result.message)}${keep}`);
  }

  const result = await sendUpdate(update);
  if (!result.ok) back(`error=${encodeURIComponent(result.message)}${keep}`);
  await createAdminClient().from("subscriber_sends").insert({
    id: crypto.randomUUID(),
    topic: update.topic,
    subject: update.subject,
    body: update.body,
    link_url: update.link,
    source_ref: update.sourceRef,
    recipients: result.recipients,
    delivered: result.delivered,
    sent_by: profile.id,
  });
  await recordAudit("subscribers.update_sent", "subscriber_sends", null, { topic: update.topic, delivered: result.delivered });
  revalidatePath("/admin/subscribers");
  back(`sent=${result.delivered}&tab=history`);
}

/** "Don't announce": a blog post or product that shouldn't go out by email. */
export async function skipAnnouncement(formData: FormData) {
  const profile = await requirePermission("website");
  const key = String(formData.get("key") ?? "");
  if (!/^(blog|product):[\w-]+$/.test(key)) back("error=missing");
  await createAdminClient().from("subscriber_sends").insert({
    id: crypto.randomUUID(),
    topic: key.startsWith("blog:") ? "blog" : "products",
    subject: "(not announced)",
    body: "",
    source_ref: key,
    recipients: 0,
    delivered: 0,
    sent_by: profile.id,
  });
  revalidatePath("/admin/subscribers");
  back("skipped=1");
}

export async function addSubscriber(formData: FormData) {
  await requirePermission("website");
  const topics = formData.getAll("topics").map(String).filter(isTopic) as Topic[];
  const result = await upsertSubscriber({
    email: String(formData.get("email") ?? ""),
    name: String(formData.get("name") ?? "").trim() || null,
    topics,
    source: "manual",
  });
  if (!result.ok) back(`tab=people&error=${encodeURIComponent(result.reason === "invalid" ? "That email address isn't valid." : "Could not save.")}`);
  if ("skipped" in result && result.skipped) back(`tab=people&error=${encodeURIComponent("That person unsubscribed earlier, so they were not added back. They can subscribe again themselves.")}`);
  revalidatePath("/admin/subscribers");
  back("tab=people&saved=1");
}

/** Subscribes every client's contact email and client-portal login. People who unsubscribed stay unsubscribed. */
export async function importClients() {
  await requirePermission("website");
  const db = createAdminClient();
  const [{ data: clients }, { data: logins }] = await Promise.all([
    db.from("clients").select("id, name, contact_name, email").neq("status", "archived"),
    db.from("profiles").select("email, display_name, client_id").not("client_id", "is", null).eq("is_active", true),
  ]);
  let added = 0;
  const people = [
    ...((clients ?? []) as { id: string; name: string; contact_name: string | null; email: string | null }[]).map((client) => ({ email: client.email, name: client.contact_name || client.name, clientId: client.id })),
    ...((logins ?? []) as { email: string; display_name: string | null; client_id: string }[]).map((login) => ({ email: login.email, name: login.display_name, clientId: login.client_id })),
  ];
  for (const person of people) {
    if (!person.email) continue;
    const result = await upsertSubscriber({ email: person.email, name: person.name, clientId: person.clientId, source: "client" });
    if (result.ok && result.created) added += 1;
  }
  await recordAudit("subscribers.import_clients", "subscribers", null, { added });
  revalidatePath("/admin/subscribers");
  back(`tab=people&imported=${added}`);
}

export async function setSubscriberStatus(formData: FormData) {
  await requirePermission("website");
  const id = String(formData.get("id") ?? "");
  const action = String(formData.get("action") ?? "");
  const db = createAdminClient();
  if (action === "delete") await db.from("subscribers").delete().eq("id", id);
  else await db.from("subscribers").update({ status: action === "unsubscribe" ? "unsubscribed" : "active", updated_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/admin/subscribers");
  back("tab=people&saved=1");
}
