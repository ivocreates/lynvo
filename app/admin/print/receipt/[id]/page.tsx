import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { printAccess } from "@/lib/print-access";
import { requirePermission } from "@/lib/auth";
import { getBillingSettings } from "@/lib/admin/billing-settings";
import { loadReceipt } from "@/lib/billing-view";
import PrintButton from "@/components/admin/print-button";
import PaymentReceipt from "@/components/documents/payment-receipt";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ReceiptPrintPage({ params, searchParams }: { params: { id: string }; searchParams: { rt?: string } }) {
  const access = await printAccess(`/admin/print/receipt/${params.id}`, searchParams.rt, () => requirePermission("billing.manage"));

  const [data, settings] = await Promise.all([loadReceipt(params.id, access.db), getBillingSettings()]);
  if (!data) notFound();

  return (
    <div className="min-h-screen bg-canvas-warm py-8 print:bg-white print:py-0">
      <style>{"@page { size: A4; margin: 14mm; }"}</style>
      <div className="mx-auto mb-6 flex max-w-[210mm] items-center justify-between gap-4 px-4 print:hidden">
        <Link href={`/admin/billing/${data.documentId}`} className="text-sm text-brand-700 underline">
          Back to invoice
        </Link>
        <PrintButton />
      </div>
      <PaymentReceipt receipt={data.receipt} settings={settings} />
    </div>
  );
}
