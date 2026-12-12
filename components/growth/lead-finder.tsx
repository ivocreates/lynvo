"use client";

import { useEffect, useState, useTransition } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { Globe, Loader2, MapPin, Phone, Search, ShieldAlert, Star } from "lucide-react";
import { checkWebsites, findBusinesses, saveFoundLeads, type FinderResult } from "@/app/admin/(dashboard)/growth/actions";
import type { SiteAudit } from "@/lib/growth/lead-finder";

const FIELD = "w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";

function SearchButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="inline-flex w-full items-center justify-center gap-2 rounded-card bg-brand-700 px-4 py-2.5 text-sm font-semibold text-text-inverse hover:bg-ink-900 disabled:opacity-60 sm:w-auto">
      {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Search aria-hidden className="h-4 w-4" />}
      {pending ? "Searching the map…" : "Find businesses"}
    </button>
  );
}

type Filter = "all" | "no_website" | "with_phone";

export default function LeadFinder({ categories, googleConnected }: { categories: { key: string; label: string }[]; googleConnected: boolean }) {
  const [state, action] = useFormState<FinderResult, FormData>(findBusinesses, { ok: false, message: "", centre: "", businesses: [] });
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [audits, setAudits] = useState<Record<string, SiteAudit>>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [site, setSite] = useState<"studio" | "tech">("studio");
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [checking, startCheck] = useTransition();
  const [saving, startSave] = useTransition();

  useEffect(() => {
    // Pre-select callable businesses that aren't already in the CRM.
    setSelected(Object.fromEntries(state.businesses.map((business) => [business.key, Boolean(business.phone) && !business.duplicate])));
    setAudits({});
    setResult(null);
  }, [state]);

  const visible = state.businesses.filter((business) => (filter === "no_website" ? !business.website : filter === "with_phone" ? Boolean(business.phone) : true));
  const chosen = state.businesses.filter((business) => selected[business.key]);
  const unchecked = chosen.filter((business) => business.website && !audits[business.website]);

  function runChecks() {
    const batch = unchecked.slice(0, 8).map((business) => business.website);
    if (!batch.length) return;
    startCheck(async () => {
      const found = await checkWebsites(batch);
      setAudits((current) => ({ ...current, ...found }));
    });
  }

  function save() {
    startSave(async () => {
      const payload = chosen.map((business) => ({
        company: business.company,
        phone: business.phone,
        email: business.email,
        website: business.website,
        social: business.social,
        address: business.address,
        city: business.city,
        category: business.category,
        mapsUrl: business.mapsUrl,
        rating: business.rating,
        reviews: business.reviews,
        source: business.source,
        audit: business.website ? audits[business.website] : undefined,
      }));
      const response = await saveFoundLeads(JSON.stringify(payload), { site });
      setResult(response);
      if (response.ok) setSelected({});
    });
  }

  return (
    <div>
      <form action={action} className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6">
        <label className="text-xs text-text-primary/70 lg:col-span-2">
          City or area
          <input name="area" required maxLength={120} placeholder="Panjim, Goa" className={`${FIELD} mt-1`} />
        </label>
        <label className="text-xs text-text-primary/70 lg:col-span-2">
          Type of business
          <select name="category" className={`${FIELD} mt-1`} defaultValue="restaurants">
            {categories.map((category) => (
              <option key={category.key} value={category.key}>
                {category.label}
              </option>
            ))}
            <option value="">Any business</option>
          </select>
        </label>
        <label className="text-xs text-text-primary/70">
          Name contains (optional)
          <input name="keyword" maxLength={60} placeholder="e.g. dental" className={`${FIELD} mt-1`} />
        </label>
        <label className="text-xs text-text-primary/70">
          Radius
          <select name="radius" defaultValue="5" className={`${FIELD} mt-1`}>
            {[1, 2, 5, 10, 20].map((km) => (
              <option key={km} value={km}>
                {km} km
              </option>
            ))}
          </select>
        </label>
        <fieldset className="text-xs text-text-primary/70 sm:col-span-2 lg:col-span-4">
          <legend>Source</legend>
          <div className="mt-1 flex flex-wrap gap-4 text-sm text-text-primary">
            <label className="inline-flex items-center gap-2">
              <input type="radio" name="source" value="osm" defaultChecked /> OpenStreetMap (free)
            </label>
            <label className={`inline-flex items-center gap-2 ${googleConnected ? "" : "opacity-50"}`}>
              <input type="radio" name="source" value="google" disabled={!googleConnected} /> Google Places {googleConnected ? "" : "(not connected)"}
            </label>
          </div>
        </fieldset>
        <div className="flex items-end sm:col-span-2">
          <SearchButton />
        </div>
      </form>
      <p className="mt-2 text-xs text-text-primary/60">
        OpenStreetMap is free but some small Indian businesses aren&apos;t on it, or have no phone listed. For full coverage, search Google Maps yourself and paste the list into the{" "}
        <a href="/admin/crm/assistant" className="text-brand-700 underline">AI assistant</a>.
      </p>

      {state.message && <p role="status" className={`mt-4 rounded-card px-3 py-2 text-sm ${state.ok ? "bg-success/10 text-success" : "bg-error/10 text-error"}`}>{state.message}</p>}

      {state.businesses.length > 0 && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            {(
              [
                ["all", `All (${state.businesses.length})`],
                ["no_website", `No website (${state.businesses.filter((business) => !business.website).length})`],
                ["with_phone", `Has phone (${state.businesses.filter((business) => business.phone).length})`],
              ] as [Filter, string][]
            ).map(([key, label]) => (
              <button key={key} type="button" onClick={() => setFilter(key)} className={`rounded-full border px-3 py-1 ${filter === key ? "border-brand-700 bg-brand-700 text-text-inverse" : "border-border bg-surface"}`}>
                {label}
              </button>
            ))}
            <button type="button" onClick={() => setSelected(Object.fromEntries(visible.map((business) => [business.key, !business.duplicate])))} className="ml-auto text-xs text-brand-700 underline">
              Select all shown
            </button>
            <button type="button" onClick={() => setSelected({})} className="text-xs text-text-primary/60 underline">
              Clear
            </button>
          </div>

          <ul className="mt-3 space-y-2">
            {visible.map((business) => {
              const audit = business.website ? audits[business.website] : undefined;
              return (
                <li key={business.key} className={`rounded-card border p-3 ${selected[business.key] ? "border-brand-700/40 bg-surface" : "border-border bg-canvas-warm"}`}>
                  <label className="flex items-start gap-3">
                    <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={Boolean(selected[business.key])} onChange={(event) => setSelected((current) => ({ ...current, [business.key]: event.target.checked }))} />
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-ink-900">{business.company}</span>
                        <span className="text-xs capitalize text-text-primary/60">{business.category}</span>
                        {!business.website && <span className="rounded-card bg-success/10 px-1.5 text-[11px] text-success">no website</span>}
                        {business.duplicate && <span className="rounded-card bg-warning/10 px-1.5 text-[11px] text-warning">{business.duplicate}</span>}
                        {business.rating !== null && (
                          <span className="inline-flex items-center gap-0.5 text-xs text-text-primary/70">
                            <Star aria-hidden className="h-3 w-3" /> {business.rating} ({business.reviews ?? 0})
                          </span>
                        )}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-primary/70">
                        {business.phone ? (
                          <span className="inline-flex items-center gap-1"><Phone aria-hidden className="h-3 w-3" /> {business.phone}</span>
                        ) : (
                          <span className="text-text-primary/40">no phone listed</span>
                        )}
                        {business.website && (
                          <a href={/^https?:/.test(business.website) ? business.website : `https://${business.website}`} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                            <Globe aria-hidden className="h-3 w-3" /> {business.website.replace(/^https?:\/\/(www\.)?/, "").slice(0, 40)}
                          </a>
                        )}
                        {business.email && <span>{business.email}</span>}
                        {business.address && <span className="inline-flex items-center gap-1"><MapPin aria-hidden className="h-3 w-3" /> {business.address}</span>}
                        {business.mapsUrl && (
                          <a href={business.mapsUrl} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">
                            Open in Maps
                          </a>
                        )}
                      </span>
                      {audit && (
                        <span className="mt-2 block rounded-card bg-canvas-warm p-2 text-xs">
                          <span className="inline-flex items-center gap-1 font-medium text-ink-900">
                            <ShieldAlert aria-hidden className="h-3 w-3" /> Website check: {audit.opportunity >= 40 ? "good opportunity" : audit.issues.length ? "a few things to improve" : "looks fine"}
                            {audit.builder && <span className="font-normal text-text-primary/60"> · {audit.builder}</span>}
                          </span>
                          {audit.issues.length > 0 && <span className="mt-1 block text-text-primary/70">{audit.issues.join(" · ")}</span>}
                          {audit.emails.length > 0 && <span className="mt-1 block text-text-primary/70">Emails on the site: {audit.emails.join(", ")}</span>}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>

          <div className="sticky bottom-0 mt-4 flex flex-wrap items-center gap-3 border-t border-border bg-canvas-warm/95 py-3 backdrop-blur">
            <span className="text-sm text-text-primary/70">{chosen.length} selected</span>
            <button type="button" onClick={runChecks} disabled={checking || unchecked.length === 0} className="inline-flex items-center gap-2 rounded-card border border-border bg-surface px-3 py-2 text-sm disabled:opacity-50">
              {checking ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <ShieldAlert aria-hidden className="h-4 w-4" />}
              {checking ? "Checking websites…" : `Check websites${unchecked.length ? ` (${Math.min(unchecked.length, 8)} at a time)` : ""}`}
            </button>
            <select value={site} onChange={(event) => setSite(event.target.value as "studio" | "tech")} className="rounded-card border border-border bg-surface px-2 py-2 text-sm">
              <option value="studio">For LYNVO Studio</option>
              <option value="tech">For LYNVO Tech</option>
            </select>
            <button type="button" onClick={save} disabled={saving || chosen.length === 0} className="inline-flex items-center gap-2 rounded-card bg-success px-4 py-2 text-sm font-semibold text-text-inverse disabled:opacity-50">
              {saving && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
              Add {chosen.length || ""} to the call list
            </button>
            {result && <span role="status" className={`text-sm ${result.ok ? "text-success" : "text-error"}`}>{result.message}</span>}
          </div>
        </>
      )}
    </div>
  );
}
