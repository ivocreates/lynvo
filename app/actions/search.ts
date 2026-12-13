"use server";

import { getCurrentProfile, getPermissions } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { mailboxesFor } from "@/lib/mail";

export type SearchHit = { kind: "Lead" | "Client" | "Quote / invoice" | "Mail" | "WhatsApp"; title: string; detail: string; href: string };

/**
 * Ctrl+K search across the records a person may open: leads (crm), WhatsApp
 * chats (whatsapp), clients (clients.manage), quotes and invoices
 * (billing.manage), and mail in their own mailboxes. Each query is gated
 * on the same permission as the page it links to.
 */
export async function globalSearch(raw: string): Promise<SearchHit[]> {
  const profile = await getCurrentProfile();
  if (!profile || profile.role === "client") return [];
  const term = raw.replace(/[%,()*]/g, " ").trim().slice(0, 60);
  if (term.length < 2) return [];
  const like = `%${term}%`;
  const digits = term.replace(/\D/g, "");
  const permissions = await getPermissions(profile);
  const db = createAdminClient();
  const tasks: PromiseLike<SearchHit[]>[] = [];

  if (permissions.includes("crm")) {
    tasks.push(
      db
        .from("crm_leads")
        .select("id, company, contact_name, phone, city, status")
        .or(`company.ilike.${like},contact_name.ilike.${like},email.ilike.${like}${digits.length >= 4 ? `,phone.ilike.%${digits}%` : ""}`)
        .order("updated_at", { ascending: false })
        .limit(6)
        .then(({ data }) =>
          ((data ?? []) as { id: string; company: string; contact_name: string | null; phone: string | null; city: string | null; status: string }[]).map((lead) => ({
            kind: "Lead" as const,
            title: lead.company,
            detail: [lead.contact_name, lead.phone, lead.city, lead.status.replace("_", " ")].filter(Boolean).join(" · "),
            href: `/admin/crm/leads/${lead.id}`,
          }))
        )
    );
  }

  if (permissions.includes("whatsapp")) {
    tasks.push(
      db
        .from("wa_contacts")
        .select("id, name, phone, last_snippet")
        .or(`name.ilike.${like}${digits.length >= 4 ? `,phone.ilike.%${digits}%` : ""}`)
        .limit(4)
        .then(({ data }) =>
          ((data ?? []) as { id: string; name: string | null; phone: string; last_snippet: string | null }[]).map((chat) => ({
            kind: "WhatsApp" as const,
            title: chat.name || `+${chat.phone}`,
            detail: chat.last_snippet ?? "",
            href: `/admin/growth/whatsapp?chat=${chat.id}`,
          }))
        )
    );
  }

  if (permissions.includes("clients.manage")) {
    tasks.push(
      db
        .from("clients")
        .select("id, name, contact_name, email")
        .or(`name.ilike.${like},contact_name.ilike.${like},email.ilike.${like}`)
        .limit(5)
        .then(({ data }) =>
          ((data ?? []) as { id: string; name: string; contact_name: string | null; email: string | null }[]).map((client) => ({
            kind: "Client" as const,
            title: client.name,
            detail: [client.contact_name, client.email].filter(Boolean).join(" · "),
            href: `/admin/clients/${client.id}`,
          }))
        )
    );
  }

  if (permissions.includes("billing.manage")) {
    tasks.push(
      db
        .from("billing_documents")
        .select("id, doc_type, number, client_name, status")
        .or(`number.ilike.${like},client_name.ilike.${like}`)
        .order("issue_date", { ascending: false })
        .limit(5)
        .then(({ data }) =>
          ((data ?? []) as { id: string; doc_type: string; number: string | null; client_name: string | null; status: string }[]).map((doc) => ({
            kind: "Quote / invoice" as const,
            title: `${doc.number ?? doc.doc_type} · ${doc.client_name ?? ""}`,
            detail: `${doc.doc_type} · ${doc.status}`,
            href: `/admin/billing/${doc.id}`,
          }))
        )
    );
  }

  tasks.push(
    mailboxesFor(profile).then(async (boxes) => {
      if (!boxes.length) return [];
      const { data } = await db
        .from("mail_messages")
        .select("id, subject, from_name, from_address, folder")
        .in("mailbox_id", boxes.map((box) => box.id))
        .neq("folder", "trash")
        .or(`subject.ilike.${like},from_address.ilike.${like},from_name.ilike.${like}`)
        .order("received_at", { ascending: false })
        .limit(6);
      return ((data ?? []) as { id: string; subject: string; from_name: string | null; from_address: string; folder: string }[]).map((message) => ({
        kind: "Mail" as const,
        title: message.subject,
        detail: `${message.from_name || message.from_address} · ${message.folder}`,
        href: `/staff/mail/${message.id}`,
      }));
    })
  );

  const results = await Promise.all(
    tasks.map((task) =>
      Promise.resolve(task).catch((error: unknown) => {
        console.warn("[search] one source failed:", error instanceof Error ? error.message : error);
        return [] as SearchHit[];
      })
    )
  );
  return results.flat();
}
