import Link from "next/link";
import { Bot, BotOff, Check, CheckCheck, Clock, UserRound } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/db/server";
import { getAppUrl } from "@/lib/env";
import { getGrowthConfig, isConnected } from "@/lib/growth/config";
import { windowOpen } from "@/lib/growth/whatsapp";
import { GrowthHeader } from "@/components/growth/growth-nav";
import WhatsAppComposer from "@/components/growth/whatsapp-composer";
import ChatPanel from "@/components/growth/chat-panel";
import WhatsAppTabs from "@/components/growth/whatsapp-tabs";
import { approvedTemplates } from "@/lib/growth/broadcasts";
import CopyButton from "@/components/admin/copy-button";

export const metadata = { title: "WhatsApp" };

type Contact = {
  id: string;
  phone: string;
  name: string | null;
  lead_id: string | null;
  last_inbound_at: string | null;
  last_message_at: string | null;
  last_snippet: string | null;
  unread: number;
  bot_paused: boolean;
  opted_out: boolean;
  assigned_to: string | null;
  tags: string[];
  note: string | null;
  status: string;
};

const VIEWS = [
  { key: "open", label: "Open" },
  { key: "mine", label: "Mine" },
  { key: "unassigned", label: "Unassigned" },
  { key: "done", label: "Done" },
  { key: "all", label: "All" },
] as const;
type Message = { id: string; direction: "in" | "out"; kind: string; body: string | null; status: string | null; error: string | null; automated: boolean; created_at: string };

const time = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";

export default async function WhatsAppPage({ searchParams }: { searchParams: { chat?: string; q?: string; view?: string; tag?: string } }) {
  const profile = await requirePermission("whatsapp");
  const db = createClient();
  const [connected, config] = await Promise.all([isConnected("whatsapp"), getGrowthConfig()]);
  const view = VIEWS.find((entry) => entry.key === searchParams.view)?.key ?? "open";
  const tag = (searchParams.tag ?? "").replace(/[^a-z0-9 _-]/gi, "").slice(0, 24);
  let query = db.from("wa_contacts").select("*").order("last_message_at", { ascending: false }).limit(150);
  if (view === "open") query = query.neq("status", "done");
  if (view === "done") query = query.eq("status", "done");
  if (view === "mine") query = query.eq("assigned_to", profile.id).neq("status", "done");
  if (view === "unassigned") query = query.is("assigned_to", null).neq("status", "done");
  if (tag) query = query.ilike("tags", `%"${tag}"%`);
  const term = (searchParams.q ?? "").trim().replace(/[%,()]/g, "");
  if (term) query = query.or(`name.ilike.%${term}%,phone.ilike.%${term.replace(/\D/g, "") || term}%`);
  const [{ data }, { data: allTags }, { data: teamRows }, { data: replyRows }, templates] = await Promise.all([
    query,
    createAdminClient().from("wa_contacts").select("tags").neq("tags", "[]").limit(500),
    createAdminClient().from("profiles").select("id, display_name, email").neq("role", "client").eq("is_active", true).order("display_name"),
    createAdminClient().from("wa_quick_replies").select("shortcut, title, body").order("shortcut"),
    connected ? approvedTemplates() : Promise.resolve({ ok: false as const, error: "WhatsApp isn't connected." }),
  ]);
  const contacts = (data ?? []) as Contact[];
  const knownTags = [...new Set(((allTags ?? []) as { tags: string[] }[]).flatMap((row) => row.tags))].sort();
  const team = ((teamRows ?? []) as { id: string; display_name: string | null; email: string }[]).map((person) => ({ id: person.id, name: person.display_name ?? person.email }));
  const nameOf = new Map(team.map((person) => [person.id, person.name]));
  const filterHref = (changes: Record<string, string>) => {
    const next = new URLSearchParams({ ...(view !== "open" ? { view } : {}), ...(tag ? { tag } : {}), ...(term ? { q: term } : {}), ...changes });
    for (const [key, value] of [...next.entries()]) if (!value) next.delete(key);
    const query = next.toString();
    return `/admin/growth/whatsapp${query ? `?${query}` : ""}`;
  };
  let active = contacts.find((contact) => contact.id === searchParams.chat) ?? null;
  if (!active && searchParams.chat && /^[0-9a-f-]{36}$/i.test(searchParams.chat)) {
    const { data: direct } = await db.from("wa_contacts").select("*").eq("id", searchParams.chat).maybeSingle();
    active = (direct as Contact | null) ?? null;
  }
  const { data: rows } = active ? await db.from("wa_messages").select("*").eq("contact_id", active.id).order("created_at", { ascending: true }).limit(300) : { data: [] };
  const messages = (rows ?? []) as Message[];

  return (
    <div className="mx-auto max-w-6xl">
      <GrowthHeader
        active="whatsapp"
        title="WhatsApp inbox"
        description={`One WhatsApp Business number for the whole team. ${config.whatsapp.autoReply ? "The AI assistant answers new messages from our services and FAQs, and hands over to you when someone asks for a person, a price, or it isn't sure." : "Auto-reply is off: every message waits for a person."} Replying within 24 hours of their last message is free.`}
      />

      {!connected && (
        <div className="mb-4 rounded-card border border-warning/40 bg-warning/10 p-4 text-sm">
          <p className="font-medium text-ink-900">WhatsApp isn&apos;t connected yet.</p>
          <p className="mt-1 text-text-primary/80">
            An admin can connect it step by step in{" "}
            <Link href="/admin/growth/connections#whatsapp" className="font-medium text-brand-700 underline">
              Connections → WhatsApp
            </Link>{" "}
            (about 30 minutes, no terminal needed).
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            Webhook URL: <code className="rounded bg-surface px-1">{`${getAppUrl()}/api/whatsapp`}</code>
            <CopyButton value={`${getAppUrl()}/api/whatsapp`} />
          </p>
        </div>
      )}

      <WhatsAppTabs active="inbox" />

      <div className="grid gap-4 md:grid-cols-[300px_1fr]">
        <aside className={`${active ? "hidden md:block" : ""}`}>
          <form className="mb-2">
            {view !== "open" && <input type="hidden" name="view" value={view} />}
            {tag && <input type="hidden" name="tag" value={tag} />}
            <input name="q" defaultValue={searchParams.q ?? ""} placeholder="Search name or number" className="w-full rounded-card border border-border bg-surface px-3 py-2 text-sm" />
          </form>
          <nav aria-label="Chat filters" className="mb-2 flex flex-wrap gap-1">
            {VIEWS.map((entry) => (
              <Link
                key={entry.key}
                href={filterHref({ view: entry.key === "open" ? "" : entry.key })}
                className={`rounded-full border px-2.5 py-1 text-xs ${view === entry.key ? "border-ink-900 bg-ink-900 text-text-inverse" : "border-border bg-surface hover:border-ink-900"}`}
              >
                {entry.label}
              </Link>
            ))}
          </nav>
          {knownTags.length > 0 && (
            <nav aria-label="Tags" className="mb-2 flex flex-wrap gap-1">
              {knownTags.map((entry) => (
                <Link
                  key={entry}
                  href={filterHref({ tag: tag === entry ? "" : entry })}
                  className={`rounded-full px-2 py-0.5 text-[11px] ${tag === entry ? "bg-brand-700 text-text-inverse" : "bg-brand-700/10 text-brand-700"}`}
                >
                  #{entry}
                </Link>
              ))}
            </nav>
          )}
          <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
            {contacts.length === 0 && <li className="p-4 text-sm text-text-primary/60">No chats yet. When someone messages the business number, it appears here.</li>}
            {contacts.map((contact) => (
              <li key={contact.id}>
                <Link href={filterHref({ chat: contact.id })} className={`block p-3 text-sm hover:bg-canvas-warm ${contact.id === active?.id ? "bg-canvas-warm" : ""}`}>
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium text-ink-900">{contact.name || `+${contact.phone}`}</span>
                    {contact.unread > 0 && <span className="rounded-full bg-success px-1.5 text-[11px] text-text-inverse">{contact.unread}</span>}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-text-primary/60">{contact.last_snippet}</span>
                  <span className="mt-0.5 flex items-center gap-2 text-[11px] text-text-primary/50">
                    {time(contact.last_message_at)}
                    {contact.opted_out ? <span className="text-error">opted out</span> : contact.bot_paused ? <span>person replying</span> : <span className="text-brand-700">AI on</span>}
                    {contact.assigned_to && <span className="ml-auto truncate">→ {nameOf.get(contact.assigned_to)?.split(" ")[0]}</span>}
                  </span>
                  {contact.tags.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1">
                      {contact.tags.slice(0, 3).map((entry) => (
                        <span key={entry} className="rounded-full bg-brand-700/10 px-1.5 text-[10px] text-brand-700">
                          {entry}
                        </span>
                      ))}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </aside>

        <section className="min-w-0">
          {!active ? (
            <div className="hidden rounded-card border border-dashed border-border p-10 text-center text-sm text-text-primary/60 md:block">Pick a chat on the left.</div>
          ) : (
            <div className="flex min-h-[60vh] flex-col rounded-card border border-border bg-surface">
              <header className="flex flex-wrap items-center gap-2 border-b border-border p-3">
                <Link href={filterHref({})} className="text-sm text-brand-700 md:hidden">
                  ← Chats
                </Link>
                <UserRound aria-hidden className="h-4 w-4 text-text-primary/60" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink-900">{active.name || `+${active.phone}`}</p>
                  <p className="text-xs text-text-primary/60">
                    +{active.phone}
                    {active.lead_id && (
                      <>
                        {" · "}
                        <Link href={`/admin/crm/leads/${active.lead_id}`} className="text-brand-700 hover:underline">
                          Open lead
                        </Link>
                      </>
                    )}
                  </p>
                </div>
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${windowOpen(active.last_inbound_at) ? "bg-success/10 text-success" : "bg-warning/10 text-warning"}`}>
                  <Clock aria-hidden className="h-3 w-3" /> {windowOpen(active.last_inbound_at) ? "Free reply window open" : "Window closed: template only"}
                </span>
              </header>
              <ChatPanel contactId={active.id} assignedTo={active.assigned_to} status={active.status} tags={active.tags} note={active.note} team={team} knownTags={knownTags} />

              <ol className="flex-1 space-y-2 overflow-y-auto p-3">
                {messages.map((message) => (
                  <li key={message.id} className={`flex ${message.direction === "out" ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[80%] rounded-card px-3 py-2 text-sm ${message.direction === "out" ? "bg-brand-700/10 text-ink-900" : "bg-canvas-warm text-ink-900"}`}>
                      <p className="whitespace-pre-wrap break-words">{message.body}</p>
                      <p className="mt-1 flex items-center justify-end gap-1 text-[10px] text-text-primary/50">
                        {message.automated && (
                          <span className="inline-flex items-center gap-0.5">
                            <Bot aria-hidden className="h-3 w-3" /> AI
                          </span>
                        )}
                        {time(message.created_at)}
                        {message.direction === "out" && (message.status === "read" ? <CheckCheck aria-label="Read" className="h-3 w-3 text-brand-700" /> : message.status === "delivered" ? <CheckCheck aria-label="Delivered" className="h-3 w-3" /> : message.status === "sent" ? <Check aria-label="Sent" className="h-3 w-3" /> : null)}
                      </p>
                      {message.status === "failed" && <p className="mt-1 text-[11px] text-error">Not delivered: {message.error}</p>}
                    </div>
                  </li>
                ))}
              </ol>

              <WhatsAppComposer
                contactId={active.id}
                windowOpen={windowOpen(active.last_inbound_at)}
                botPaused={active.bot_paused}
                optedOut={active.opted_out}
                hasLead={Boolean(active.lead_id)}
                unread={active.unread}
                quickReplies={(replyRows ?? []) as { shortcut: string; title: string; body: string }[]}
                templates={templates.ok ? templates.data.map(({ name, language, body, variables }) => ({ name, language, body, variables })) : []}
                templatesError={templates.ok ? null : templates.error}
                contactName={active.name}
              />
              <p className="flex items-center gap-1 border-t border-border px-3 py-2 text-[11px] text-text-primary/50">
                {active.bot_paused ? <BotOff aria-hidden className="h-3 w-3" /> : <Bot aria-hidden className="h-3 w-3" />}
                {active.bot_paused ? "The AI is paused for this chat because a person is handling it." : "The AI answers this chat until someone on the team replies."}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
