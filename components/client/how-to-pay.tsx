import { createAdminClient } from "@/lib/db/server";
import { paymentOptions } from "@/lib/client-billing";
import { formatMoney } from "@/lib/admin/billing";

/** The ways this client may pay, as set on their account, preferred first. Server component. */
export default async function HowToPay({ clientId, amount, currency, reference }: { clientId: string; amount?: number; currency?: string; reference?: string }) {
  const { data } = await createAdminClient().from("clients").select("payment_methods, preferred_payment").eq("id", clientId).maybeSingle();
  if (!data) return null;
  const client = data as { payment_methods: unknown; preferred_payment: string | null };
  const options = await paymentOptions(client, amount !== undefined ? { value: amount, currency: currency ?? "INR", reference } : undefined);

  return (
    <section className="rounded-card border border-brand-700/30 bg-surface p-5 print:hidden">
      <h2 className="font-display text-lg font-semibold text-ink-900">How to pay{amount ? ` ${formatMoney(amount, currency ?? "INR")}` : ""}</h2>
      {reference && <p className="mt-1 text-sm text-text-primary/70">Please mention {reference} with your payment.</p>}
      <ul className="mt-4 space-y-3">
        {options.map((option, index) => (
          <li key={option.method} className="rounded-card border border-border p-3 text-sm">
            <p className="font-medium text-ink-900">
              {option.label}
              {index === 0 && client.preferred_payment === option.method && <span className="ml-2 rounded-full bg-brand-700/10 px-2 py-0.5 text-[11px] text-brand-700">Preferred</span>}
            </p>
            <p className="mt-1 whitespace-pre-line text-text-primary/75">{option.detail}</p>
            {option.link && (
              <a href={option.link} className="mt-2 inline-block rounded-card bg-ink-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 sm:hidden">
                Pay with a UPI app
              </a>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-text-primary/60">Paid already? Thank you. It can take a day for us to record it; you&apos;ll get a receipt by email.</p>
    </section>
  );
}
