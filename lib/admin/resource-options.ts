import "server-only";

import { createClient } from "@/lib/db/server";
import type { ResourceConfig } from "./resources";

/** Fills in options for fields whose choices live in the database (e.g. work categories). */
export async function withDynamicOptions(resource: ResourceConfig): Promise<ResourceConfig> {
  if (!resource.fields.some((field) => field.optionsFrom)) return resource;
  const { data } = await createClient().from("work_categories").select("slug, label").order("order");
  const categories = ((data ?? []) as { slug: string; label: string }[]).map((row) => ({ value: row.slug, label: row.label }));
  return {
    ...resource,
    fields: resource.fields.map((field) => (field.optionsFrom === "work_categories" ? { ...field, options: categories } : field)),
  };
}
