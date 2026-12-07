import Link from "next/link";
import { requireManager } from "@/lib/auth";
import { getBillingSettings } from "@/lib/admin/billing-settings";
import { HR_DOCUMENT_SETTING_GROUPS } from "@/lib/admin/billing";
import { layoutContext } from "@/lib/documents";
import PageHeader from "@/components/admin/page-header";
import BillingSettingsForm from "@/components/admin/billing-settings-form";
import DocLayoutEditor from "@/components/admin/doc-layout-editor";
import { saveDocumentSettings } from "../actions";

export const metadata = { title: "Letterhead & signatures" };

export default async function DocumentSettingsPage() {
  await requireManager();

  const settings = await getBillingSettings();
  const context = layoutContext(settings);

  return (
    <div>
      <PageHeader
        stamp="DOCUMENTS"
        title="Letterhead & signatures"
        description="The designated partners, the company stamp and the default layout for HR documents, letters and certificates."
      />

      <div className="mb-6 flex flex-wrap gap-4 text-sm">
        <Link href="/admin/documents" className="text-brand-700 underline">
          HR documents
        </Link>
        <Link href="/admin/letters" className="text-brand-700 underline">
          Company letters
        </Link>
        <Link href="/admin/certificates" className="text-brand-700 underline">
          Certificates
        </Link>
        <Link href="/admin/billing/settings" className="text-brand-700 underline">
          Company details &amp; logo (billing settings)
        </Link>
      </div>

      <BillingSettingsForm values={settings} groups={HR_DOCUMENT_SETTING_GROUPS} action={saveDocumentSettings} submitLabel="Save">
        <section className="rounded-card border border-border bg-surface p-5">
          <h2 className="font-display text-lg font-semibold text-ink-900">Default layout</h2>
          <p className="mt-1 text-sm text-text-primary/70">
            Used by every HR document unless the document sets its own. Upload or change a signature or stamp above, save, then position the stamp here.
          </p>
          <div className="mt-4">
            <DocLayoutEditor mode="default" {...context} />
          </div>
        </section>
      </BillingSettingsForm>
    </div>
  );
}
