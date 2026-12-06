"use client";

import { useFormState } from "react-dom";
import { sendMail, type SendState } from "@/app/staff/mail/actions";
import SubmitButton from "@/components/admin/submit-button";

const FIELD = "mt-1 w-full rounded-card border border-border bg-canvas-warm px-3 py-2 text-base focus:border-brand-700 focus:outline-none sm:text-sm";
const LABEL = "block text-xs uppercase tracking-[0.18em] text-text-primary/60";

/** Compose or reply form. The mailbox picker shows only when there's a choice to make. */
export default function MailComposer({
  mailboxes,
  defaults,
  replyToId,
}: {
  mailboxes: { id: string; address: string; display_name: string }[];
  defaults: { mailboxId: string; to: string; cc?: string; subject: string; body?: string };
  replyToId?: string;
}) {
  const [state, action] = useFormState<SendState, FormData>(sendMail, { ok: false, message: "" });

  return (
    <form action={action} className="space-y-4 rounded-card border border-border bg-surface p-4 sm:p-5">
      {replyToId && <input type="hidden" name="reply_to_id" value={replyToId} />}
      {replyToId || mailboxes.length === 1 ? (
        <input type="hidden" name="mailbox_id" value={defaults.mailboxId} />
      ) : (
        <div>
          <label htmlFor="mail-from" className={LABEL}>
            From
          </label>
          <select id="mail-from" name="mailbox_id" defaultValue={defaults.mailboxId} className={FIELD}>
            {mailboxes.map((box) => (
              <option key={box.id} value={box.id}>
                {box.display_name} &lt;{box.address}&gt;
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="mail-to" className={LABEL}>
            To
          </label>
          <input id="mail-to" name="to" required defaultValue={defaults.to} placeholder="name@company.com, other@company.com" className={FIELD} />
        </div>
        <div>
          <label htmlFor="mail-cc" className={LABEL}>
            Cc
          </label>
          <input id="mail-cc" name="cc" defaultValue={defaults.cc ?? ""} className={FIELD} />
        </div>
      </div>
      <div>
        <label htmlFor="mail-subject" className={LABEL}>
          Subject
        </label>
        <input id="mail-subject" name="subject" defaultValue={defaults.subject} maxLength={250} className={FIELD} />
      </div>
      <div>
        <label htmlFor="mail-body" className={LABEL}>
          Message
        </label>
        <textarea id="mail-body" name="body" rows={replyToId ? 8 : 14} required defaultValue={defaults.body ?? ""} className={FIELD} />
        <p className="mt-1 text-xs text-text-primary/60">The mailbox signature is added automatically.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Sending…">{replyToId ? "Send reply" : "Send"}</SubmitButton>
        {state.message && (
          <p role="status" className={`text-sm ${state.ok ? "text-success" : "text-error"}`}>
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
