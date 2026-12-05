import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { printAccess } from "@/lib/print-access";
import { requirePermission } from "@/lib/auth";
import { getBillingSettings } from "@/lib/admin/billing-settings";
import { loadBillingView } from "@/lib/billing-view";
import PrintButton from "@/components/admin/print-button";
import BillingDocument from "@/components/documents/billing-document";


// Per-user pages: always rendered on request.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function BillingPrintPage({ params, searchParams }: { params: { id: string }; searchParams: { rt?: string } }) {
  const access = await printAccess(`/admin/print/billing/${params.id}`, searchParams.rt, () => requirePermission("billing.manage"));

  const [view, settings] = await Promise.all([loadBillingView(params.id, {}, access.db), getBillingSettings()]);
  if (!view) notFound();

  return (
    <div className="min-h-screen bg-canvas-warm py-8 print:bg-white print:py-0">
      <style>{"@page { size: A4; margin: 14mm; }"}</style>

      <div className="mx-auto mb-6 flex max-w-[210mm] items-center justify-between gap-4 px-4 print:hidden">
        <Link href={`/admin/billing/${params.id}`} className="text-sm text-brand-700 underline">
          Back to document
        </Link>
        <PrintButton />
      </div>

      <BillingDocument doc={view.doc} items={view.items} settings={settings} payments={view.payments} project={view.project} />
    </div>
  );
}
