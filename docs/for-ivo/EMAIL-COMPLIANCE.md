# Sending email to clients in India and abroad

What the law and the big inbox providers (Gmail, Yahoo, Outlook) expect from LYNVO's sales and
marketing email, what the app now does for you, and what you still do by hand.

## What the app does automatically

Mailboxes with **Outreach rules** switched on (Settings → Mailboxes; on for sales@, marketing@ and
hello@ by default):

- Every email ends with **LYNVO Creative Solutions LLP + the registered postal address**
  (from Billing settings → Registered address) and an **opt-out link**.
- Every email carries **one-click unsubscribe headers** (`List-Unsubscribe` +
  `List-Unsubscribe-Post`), which Gmail and Yahoo require for marketing mail and show as an
  "Unsubscribe" button next to the sender.
- Anyone on the **do-not-contact list** is refused before sending, from outreach mailboxes, CRM
  lead emails and subscriber updates.
- People get on the list when they click the opt-out link, press Unsubscribe in Gmail/Outlook,
  **reply "unsubscribe" / "stop" / "remove me"** to an outreach mailbox, or when you press
  **Do not contact** on their email in Mail or add them under Mailboxes → Do-not-contact list.
- Subscriber updates include the postal address and a personal unsubscribe link.
- The AI outreach writer is told to keep subjects honest (no fake "Re:"), to say how we found
  the business, and not to invent facts.

Support, accounts, careers and personal mailboxes are **not** marketing, so leave Outreach rules
off for them: replying to a client about their own project needs no opt-out link.

## The rules, by country

| Where the recipient is | Law | Cold B2B email allowed? | Must have |
| --- | --- | --- | --- |
| India | IT Act / DPDP Act 2023 | Yes, to business contacts | Identify yourself; stop when asked. DPDP: only use contact data for the purpose you collected it for. |
| United States | CAN-SPAM | Yes (opt-out model) | True From and subject, postal address, working opt-out honoured within 10 business days, label as an ad if it is one. Fines up to about US$53,000 per email. |
| United Kingdom | UK GDPR + PECR | Yes to **company** addresses (sales@, info@, name@company.co.uk for limited companies); **not** to sole traders/partnerships without consent | Who we are, why we're writing, where we got the address, opt-out in every message. |
| European Union | GDPR + ePrivacy | Depends on the country. Germany, Austria, Italy and Poland expect prior consent even for B2B. France, Spain, the Netherlands and Ireland generally allow relevant B2B email under "legitimate interest". | Same as UK, plus keep a note of why the email was relevant to that person's job. |
| Canada | CASL (strict) | Only with consent. **Implied consent** counts if their address is published (website, Google listing) without "no unsolicited email", and the email is about their business role. | Sender name, postal address, phone/email/web contact, opt-out working for 60 days and honoured within 10 days. Fines up to C$10 million. |
| Australia | Spam Act 2003 | Only with consent. Inferred consent from a conspicuously published business address is OK if the offer relates to their role. | Identify the sender, a functional unsubscribe honoured within 5 working days. |
| UAE / Gulf | Generally permissive for B2B | Yes | Identify yourself and stop when asked. |

**Simple rule of thumb:** email only business addresses that the business publishes itself, make
the email clearly about their business, one person at a time, say who we are and how we found them,
and stop the moment they ask. For Germany, Austria, Canada and Australia, prefer a phone call or
LinkedIn first and email once they say yes.

Never: buy email lists, scrape personal Gmail/Yahoo addresses, use a fake "Re:" subject, hide who
is sending, or keep emailing someone who said no.

## Inbox-provider rules (Gmail, Yahoo, Outlook)

These apply to everyone sending to them, and decide whether we land in the inbox or spam:

1. **SPF and DKIM** for the sending domain: done by Resend (`send.` subdomain + `resend._domainkey`).
2. **DMARC** record on each domain (see the DNS fixes below).
3. **One-click unsubscribe** on marketing mail: done by the app.
4. **Spam complaints under 0.3%** (aim for under 0.1%). Watch it in Google Postmaster Tools.
5. **Warm up**: start with 20–30 cold emails a day per mailbox, increase slowly over 3–4 weeks,
   never send hundreds in one go. Personal, one-to-one emails do far better than bulk.
6. Avoid link shorteners, attachments in first emails, and lots of images.

## DNS fixes needed now (Cloudflare → DNS)

Checked on 17 December 2026:

- **Both DMARC records start with a backtick** (the code-formatting mark was pasted along with
  the value), so receivers ignore them and the domains count as having no DMARC. Fix steps:
  [SETUP-CHECKLIST.md → 2c](SETUP-CHECKLIST.md#2c-fix-dmarc-5-minutes-still-broken-this-is-why-mail-lands-in-spam).
  The Content must start with the letter v, with nothing before it:

      v=DMARC1; p=none; rua=mailto:contact@lynvo.tech; adkim=r; aspf=r

- After 2–4 weeks of clean reports, change `p=none` to `p=quarantine` on both.
- SPF on the root (`include:_spf.mx.cloudflare.net`), Resend SPF on `send.` and Resend DKIM are
  in place on both domains. Nothing to change there.

Then add both domains to **Google Postmaster Tools** (postmaster.google.com) to see spam rate and
reputation.

## Records to keep

- The do-not-contact list (never delete entries: they prove the opt-out was honoured).
- For each CRM lead: where the contact details came from (Source field) and what was sent
  (the timeline). That is your evidence of "legitimate interest" for UK/EU and "implied consent"
  for Canada/Australia.
