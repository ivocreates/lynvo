import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/db/server";
import { requireResourceAccess } from "@/lib/admin/resource-guard";
import { getResource } from "@/lib/admin/resources";
import { withDynamicOptions } from "@/lib/admin/resource-options";
import { toFieldValue } from "@/lib/admin/form";
import PageHeader from "@/components/admin/page-header";
import ResourceForm from "@/components/admin/resource-form";

export default async function EditResourcePage({
  params,
  searchParams = {},
}: {
  params: { resource: string; id: string };
  searchParams?: { saved?: string; ai?: string };
}) {
  const resource = getResource(params.resource);
  if (!resource) notFound();

  await requireResourceAccess(params.resource);

  const db = createClient();
  const { data: row } = await db
    .from(resource.table)
    .select("*")
    .eq("id", params.id)
    .maybeSingle();

  if (!row) notFound();

  const values: Record<string, string> = {};
  for (const field of resource.fields) {
    const raw = (row as Record<string, unknown>)[field.name];
    values[field.name] =
      field.type === "boolean" ? String(Boolean(raw)) : toFieldValue(field, raw);
  }

  return (
    <div>
      <PageHeader
        stamp={`${resource.label.toUpperCase()} / EDIT`}
        title={String((row as Record<string, unknown>)[resource.titleField] ?? resource.labelSingular)}
      />
      {params.resource === "projects" && (
        <p className="mb-6 text-sm">
          <Link href="/admin/work" className="text-brand-700 underline">
            Back to Our work
          </Link>
        </p>
      )}
      {searchParams.ai === "1" && (
        <p role="status" className="mb-6 rounded-card border border-success/40 bg-success/10 px-4 py-2 text-sm text-success">
          Draft written with AI from the quote / invoice details. Read it through, add a cover and gallery, then publish.
        </p>
      )}
      {searchParams.ai && searchParams.ai !== "1" && (
        <p role="alert" className="mb-6 rounded-card border border-warning/40 bg-warning/10 px-4 py-2 text-sm text-warning">
          Saved as a plain draft. {searchParams.ai}
        </p>
      )}
      <ResourceForm resource={await withDynamicOptions(resource)} values={values} id={params.id} />
    </div>
  );
}
