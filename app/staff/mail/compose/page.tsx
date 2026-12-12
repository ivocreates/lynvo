import { redirect } from "next/navigation";

/** Old links (CRM, quick actions): compose now opens as a window over the inbox. */
export default function ComposePage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const next = new URLSearchParams({ compose: "1" });
  for (const key of ["box", "to", "subject", "body"]) {
    const value = searchParams[key];
    if (value) next.set(key, value.slice(0, 4000));
  }
  redirect(`/staff/mail?${next.toString()}`);
}
