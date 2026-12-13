# LYNVO mailboxes

LYNVO's own email addresses on **lynvo.studio** and **lynvo.tech**. The team reads them inside the app
(**Team → Mail**, `/staff/mail`), not in Gmail.

```
someone@gmail.com ──► hello@lynvo.studio
                         │  Cloudflare Email Routing (catch-all → Worker "lynvo")
                         ▼
                      worker.ts  ──► D1 (mail_messages) + R2 (attachments, raw .eml)
                         │
                         ▼
                   app.lynvo.studio/staff/mail  ──reply──►  Resend (from hello@lynvo.studio)
```

- **Receiving:** Cloudflare Email Routing sends every message for both domains to the `lynvo` Worker.
  The `email()` handler in `worker.ts` files it under the mailbox it was addressed to. Mail to an
  address that doesn't exist goes to the **catch-all** mailbox (contact@lynvo.tech).
  `name+anything@` goes to `name@`.
- **Sending:** replies and new messages go out through Resend from the mailbox's own address, and a
  copy is kept in **Sent**. Lead emails from the CRM can also be sent from a mailbox. The reply then
  comes back into Mail.
- **Optional copy to Gmail:** set "Also forward to" on a mailbox. The address must first be added
  as a verified destination in Email Routing.
- **Storage:** Workers Free includes 5 GB of D1 and 10 GB of R2. That's years of business email for a
  small team. Attachments over 15 MB are skipped; Email Routing limits a message to 25 MB.

## Using Mail

The how-to for the team (layout, search operators, keyboard shortcuts) is in
[team/MAIL.md](../team/MAIL.md).

## Who can open what

| Mailbox | For | Who can open it |
| --- | --- | --- |
| contact@lynvo.tech | Website contact form, general enquiries, **catch-all** | Partners (junior partner and up), Marketing, Sales |
| hello@lynvo.studio | Studio enquiries, replies to outreach | Partners, Marketing, Sales, Content writer |
| sales@lynvo.studio | Cold outreach and proposals, India and international | Partners, Marketing, Sales |
| support@lynvo.tech | Client support for websites, apps, software | Partners, Web / Software developers |
| security@lynvo.tech | VAPT engagements, reports, vulnerability disclosures | Admins and super admins |
| design@lynvo.studio | Design briefs, brand assets, print vendors | Partners, Graphic / UI designers |
| careers@lynvo.studio | Job and internship applications | Admins and super admins |
| accounts@lynvo.studio | Invoices, payments, GST, the CA | Admins and super admins |
| ivo@lynvo.studio | Personal | Ivo Pereira only |
| pritesh@lynvo.studio | Personal | Pritesh Naik only |
| pascoal@lynvo.studio | Personal | Pascoal D'souza only |
| vidya@lynvo.studio | Personal | Vidya Anand Talvar only |
| narayan@lynvo.studio | Personal | Narayan Gawade only |

Super admins can open every *shared* mailbox. Personal mailboxes are private to their owner, plus
anyone you add individually. Manage it all at **LYNVO OS → Settings → Mailboxes**
(`/admin/mailboxes`): create addresses, tick which job roles get access, add a person, set a
signature, or disable a mailbox.

New team members don't get a personal mailbox automatically. Create one on the Mailboxes page
(type: Personal, owner: them).

## One-time setup

See [for-ivo/SETUP-CHECKLIST.md](../for-ivo/SETUP-CHECKLIST.md), step 2, and [for-ivo/MAIL-SETUP.md](../for-ivo/MAIL-SETUP.md). In short:

1. Deploy (migration 0008, then the Worker).
2. Cloudflare → each domain → **Email → Email Routing** → enable → **Routing rules → Catch-all →
   Send to a Worker → lynvo**. Delete or change any old custom address rules (for example
   contact@ → Gmail). Custom rules take priority over the catch-all, so mail matching them never
   reaches the app.
3. Resend → verify **both** lynvo.studio and lynvo.tech, so the app can send from either.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Nothing arrives | Email Routing enabled on that domain? MX records show "Locked"? Catch-all → Worker `lynvo`? No custom rule for that address? Cloudflare → Workers → lynvo → Logs, search `[mail]`. |
| Sender gets a bounce "Temporary problem" | The Worker couldn't store it (D1/R2 error); see Worker logs. |
| "Resend refused to send from …" | That domain isn't verified in Resend yet. |
| Replies land in spam | Add the DMARC record (TODO step 4.4) and keep SPF to one record per domain. |
