"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { deleteLeadsMatching, mergeLeadGroup, scanDuplicates } from "@/app/admin/(dashboard)/crm/leads/bulk-actions";
import type { DuplicateLead } from "@/lib/lead-dedupe";

const REASON: Record<string, string> = { phone: "same phone", email: "same email", domain: "same website", name: "same name and town" };

export function DuplicateGroup({ leads, reasons }: { leads: DuplicateLead[]; reasons: string[] }) {
  const router = useRouter();
  const [keep, setKeep] = useState(leads[0].id);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function merge() {
    setBusy(true);
    const result = await mergeLeadGroup(
      keep,
      leads.map((lead) => lead.id).filter((id) => id !== keep),
    );
    setBusy(false);
    setMessage(result.message);
    if (result.ok) router.refresh();
  }

  return (
    <li className="rounded-card border border-border bg-surface p-3">
      <p className="mb-2 text-xs text-text-primary/60">{reasons.map((reason) => REASON[reason] ?? reason).join(" · ")}</p>
      <ul className="space-y-1.5">
        {leads.map((lead) => (
          <li key={lead.id}>
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name={`keep-${leads[0].id}`} checked={keep === lead.id} onChange={() => setKeep(lead.id)} className="mt-1 accent-brand-700" />
              <span className="min-w-0">
                <Link href={`/admin/crm/leads/${lead.id}`} className="font-medium text-ink-900 hover:underline">
                  {lead.company}
                </Link>
                <span className="block truncate text-xs text-text-primary/60">
                  {[lead.contact_name, lead.phone, lead.email, lead.website, lead.city, lead.status, `added ${lead.created_at.slice(0, 10)}`].filter(Boolean).join(" · ")}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center gap-3">
        <button type="button" disabled={busy} onClick={merge} className="inline-flex items-center gap-1.5 rounded-card bg-ink-900 px-3 py-1.5 text-sm text-white hover:bg-brand-700 disabled:opacity-50">
          {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Merge into the ticked one
        </button>
        {message && <span role="status" className="text-sm text-text-primary/70">{message}</span>}
      </div>
      <p className="mt-1 text-[11px] text-text-primary/50">Calls, notes, WhatsApp chats and list rows move to the one you keep. Blank details are filled from the others.</p>
    </li>
  );
}

export function ScanButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const result = await scanDuplicates();
          setBusy(false);
          setMessage(result.message);
          router.refresh();
        }}
        className="inline-flex items-center gap-1.5 rounded-card border border-border px-3 py-1.5 text-sm hover:bg-canvas-warm"
      >
        {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Rebuild the duplicate index
      </button>
      {message && <span role="status" className="text-sm text-text-primary/70">{message}</span>}
    </div>
  );
}

export function DeleteMatching() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const filters = query.includes("?") ? query.slice(query.indexOf("?") + 1) : query;
        const result = await deleteLeadsMatching(filters, confirm);
        setBusy(false);
        setMessage(result.message);
        if (result.ok) {
          setConfirm("");
          router.refresh();
        }
      }}
      className="space-y-3"
    >
      <label className="block text-xs text-text-primary/70">
        Filtered Leads link (filter the Leads page, then copy its address here; leave blank for every lead)
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="/admin/crm/leads?region=intl&missing=phone" className="mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm" />
      </label>
      <label className="block text-xs text-text-primary/70">
        Type DELETE to confirm
        <input value={confirm} onChange={(event) => setConfirm(event.target.value)} className="mt-1 w-40 rounded-card border border-border bg-canvas-warm px-3 py-2 text-sm" />
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy || confirm !== "DELETE"} className="inline-flex items-center gap-1.5 rounded-card bg-error px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40">
          {busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Delete matching leads
        </button>
        {message && <span role="status" className="text-sm text-text-primary/70">{message}</span>}
      </div>
    </form>
  );
}
