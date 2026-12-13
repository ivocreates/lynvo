# Emails from the webapp

All emails are sent through Resend in the LYNVO design (logo header, brand colours, button,
details box) from **LYNVO &lt;contact@lynvo.tech&gt;**, with a plain-text copy. Replies go to
contact@lynvo.tech, or to the person who sent it (letters, lead emails).

## What is sent automatically

| When | To | Attachment |
| --- | --- | --- |
| HR document issued | the employee | — (link to sign) |
| Employee signs and accepts an HR document | the employee **and** whoever issued it | signed PDF |
| Certificate issued (or "Email" on the certificate) | the recipient | certificate PDF |
| Client agreement marked **Sent** | the client (email on the client record + portal logins) | — (link to sign) |
| Client signs an agreement in the portal | the client and whoever created it | signed PDF |
| Quote / invoice marked **Sent** ("Send to client", "Issue & email invoice") | the client | quote / invoice PDF |
| Payment recorded | the client | receipt PDF |
| Letter e-signed by an external signer | the signer and the sender | signed letter + signature certificate |
| Tasks, meetings, notes, pay marked paid, sign-in links | the person concerned | — |

Manual sending:

- **Letters** → open a letter → **Email this letter** (to, cc, message) → PDF on the letterhead.
- **Quotes / invoices** → open one → **Email this quote/invoice (PDF) to the client**, with extra
  addresses and a note.

## How the PDFs are made

The PDF is the same print page you see under "Open PDF view", rendered by Cloudflare's headless
browser (Browser Rendering, `[browser]` binding in `wrangler.toml`), so it matches the letterhead
exactly. The browser opens the page through a signed link that works for 10 minutes only.

- Free plan: **10 browser minutes per day** — each PDF takes a few seconds, so roughly 100+ a day.
- If the allowance is used up (or rendering fails) the email is still sent, with a link instead of
  the attachment.
- More volume: Workers Paid includes 10 browser hours a month, then US$0.09/hour.

## One-time setup: send from contact@lynvo.tech

Resend only sends from domains you have verified. Until lynvo.tech is verified, emails are sent from
`notifications@lynvo.studio` automatically (nothing is lost).

1. Resend dashboard → **Domains → Add domain** → `lynvo.tech` (region: closest to India is fine).
2. Resend shows DNS records (SPF `TXT`, DKIM `TXT`/`CNAME`, and an `MX` for the `send` subdomain).
   Add each one in **Cloudflare → lynvo.tech → DNS → Records** exactly as shown, with the proxy
   **off** (grey cloud).
3. Click **Verify** in Resend (usually a few minutes).
4. Recommended for inbox delivery: add a DMARC record in Cloudflare DNS —
   name `_dmarc`, type `TXT`, value `v=DMARC1; p=none; rua=mailto:contact@lynvo.tech`.
5. Make sure the contact@lynvo.tech mailbox exists (Cloudflare Email Routing → forward to your Gmail
   works), because clients will reply to it.

Optional settings (Cloudflare → Workers → lynvo → Settings → Variables):

| Variable | Default | Use |
| --- | --- | --- |
| `EMAIL_FROM` | `LYNVO <contact@lynvo.tech>` | change the sender |
| `EMAIL_FALLBACK_FROM` | `LYNVO <notifications@lynvo.studio>` | used if the sender's domain is not verified |

## Checking it works

1. Issue a test HR document to yourself, sign and accept it in the team workspace.
2. Within a minute you should get "Your signed copy: …" with the PDF attached.
3. If the PDF is missing, check **Cloudflare → Workers → lynvo → Logs** for lines starting with `[pdf]`;
   if the email is missing, lines starting with `[email]`.
