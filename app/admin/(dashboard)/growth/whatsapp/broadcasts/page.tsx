import { requirePermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { LEAD_STATUSES } from "@/lib/crm";
import { isConnected } from "@/lib/growth/config";
import { approvedTemplates } from "@/lib/growth/broadcasts";
import { GrowthHeader } from "@/components/growth/growth-nav";
import WhatsAppTabs from "@/components/growth/whatsapp-tabs";
import BroadcastForm, { CancelBroadcast } from "@/components/growth/broadcast-form";

export const metadata = { title: "WhatsApp broadcasts" };

type Broadcast = { id: string; name: string; template_name: string; status: string; total: number; created_at: string };

export default async function BroadcastsPage({ searchParams }: { searchParams: { list?: string } }) {
  await requirePermission("whatsapp");
  const db = createAdminClient();
  const connected = await isConnected("whatsapp");
  const [{ data: broadcastRows }, { data: tagRows }, { data: listRows }, templates] = await Promise.all([
    db.from("wa_broadcasts").select("id, name, template_name, status, total, created_at").order("created_at", { ascending: false }).limit(30),
    db.from("wa_contacts").select("tags").neq("tags", "[]").limit(500),
    db.from("call_lists").select("id, name").eq("archived", false).order("created_at", { ascending: false }).limit(50),
    connected ? approvedTemplates() : Promise.resolve({ ok: false as const, error: "Connect WhatsApp first (Connections → WhatsApp)." }),
  ]);
  const broadcasts = (broadcastRows ?? []) as Broadcast[];
  const stats = new Map<string, Record<string, number>>();
  if (broadcasts.length) {
    const { data } = await db.from("wa_broadcast_recipients").select("broadcast_id, status").in("broadcast_id", broadcasts.map((entry) => entry.id)).limit(20_000);
    for (const row of (data ?? []) as { broadcast_id: string; status: string }[]) {
      const counts = stats.get(row.broadcast_id) ?? {};
      counts[row.status] = (counts[row.status] ?? 0) + 1;
      stats.set(row.broadcast_id, counts);
    }
  }
  const tags = [...new Set(((tagRows ?? []) as { tags: string[] }[]).flatMap((row) => row.tags))].sort();

  return (
    <div className="mx-auto max-w-5xl">
      <GrowthHeader
        active="whatsapp"
        title="Broadcasts"
        description="Send an approved template to many people at once: a tag, a call list, a lead stage or everyone who has chatted with us. Anyone who replied STOP is skipped. Meta charges per message and limits new numbers to 250 new people a day."
      />
      <WhatsAppTabs active="broadcasts" />
      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <section>
          <h2 className="font-display text-lg font-semibold text-ink-900">Sent and sending</h2>
          {broadcasts.length === 0 ? (
            <p className="mt-3 rounded-card border border-dashed border-border p-6 text-sm text-text-primary/60">No broadcasts yet.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {broadcasts.map((broadcast) => {
                const counts = stats.get(broadcast.id) ?? {};
                const delivered = (counts.delivered ?? 0) + (counts.read ?? 0);
                const sent = delivered + (counts.sent ?? 0);
                return (
                  <li key={broadcast.id} className="rounded-card border border-border bg-surface p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium text-ink-900">{broadcast.name}</p>
                      <span className="rounded-full bg-canvas-warm px-2 py-0.5 text-xs">{broadcast.status}</span>
                    </div>
                    <p className="mt-1 text-xs text-text-primary/60">
                      Template {broadcast.template_name} · {new Date(broadcast.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}
                    </p>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-canvas-warm">
                      <div className="h-full bg-success" style={{ width: `${broadcast.total ? Math.round((sent / broadcast.total) * 100) : 0}%` }} />
                    </div>
                    <p className="mt-2 text-xs text-text-primary/70">
                      {sent}/{broadcast.total} sent · {delivered} delivered · {counts.read ?? 0} read · {counts.failed ?? 0} failed · {counts.skipped ?? 0} skipped · {(counts.queued ?? 0) + (counts.sending ?? 0)} waiting
                    </p>
                    {(broadcast.status === "queued" || broadcast.status === "sending") && <CancelBroadcast id={broadcast.id} />}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <BroadcastForm
          templates={templates.ok ? templates.data.map(({ name, language, body, variables }) => ({ name, language, body, variables })) : []}
          templatesError={templates.ok ? null : templates.error}
          tags={tags}
          lists={(listRows ?? []) as { id: string; name: string }[]}
          statuses={LEAD_STATUSES.map(({ value, label }) => ({ value, label }))}
          initialList={searchParams.list ?? null}
        />
      </div>
    </div>
  );
}
