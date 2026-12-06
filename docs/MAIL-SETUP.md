# LYNVO mail: setup with direct links

**Status (6 Dec 2026)**

| Part | State |
| --- | --- |
| Database (migration 0008, all 13 mailboxes) | ✅ Live |
| App code (Mail screens, Mailboxes page, email receiver) | ❌ **Not deployed.** The last deploy was 5 Dec, before mail was built. That's why you can't see Mail. |
| Code committed to git | ❌ Not yet |
| Email Routing (receiving) | ⏳ Step 2 |
| Resend (sending) | ⏳ Step 3 |

Do the steps in order. Each link opens the exact page.

---

## Step 1. Deploy the app (you need to run this)

In the VS Code terminal:

```powershell
cd D:\company\webapp
npm run deploy:cf
```

Wait for it to finish. The output will show domains and variables as "removed"; that's expected.
Then check it's up: <https://app.lynvo.studio/api/health>. You should see `"ok":true`.

**Check you can see mail.** Sign in, then open:

- Your inbox: <https://app.lynvo.studio/staff/mail>
- All mailboxes and who can open them: <https://app.lynvo.studio/admin/mailboxes>

If **Mail** doesn't show in the sidebar right away, hard-refresh with **Ctrl + Shift + R**. The installed app can keep the old version until you close it and reopen it.

---

## Step 2. Receive mail (Cloudflare Email Routing)

Only do this after Step 1. The Worker must already have the mail receiver.

### lynvo.studio

1. Open <https://dash.cloudflare.com/474a8bd6d5757e5a16094a6c42c926ef/lynvo.studio/email/routing/overview>
2. Click **Get started** or **Enable Email Routing**, then **Add records and enable**. This adds the MX and SPF records.
   - If Cloudflare warns about existing MX records, accept only if you don't use another mail provider on this domain.
3. Open the rules: <https://dash.cloudflare.com/474a8bd6d5757e5a16094a6c42c926ef/lynvo.studio/email/routing/routes>
   - **Custom addresses:** delete any rule that forwards to Gmail (for example `hello@` → Gmail). These rules take priority, so that mail would never reach the app.
   - **Catch-all address** → **Edit** → Action: **Send to a Worker** → Destination: **lynvo** → **Save**. The toggle must be **Enabled**.

### lynvo.tech

1. Open <https://dash.cloudflare.com/474a8bd6d5757e5a16094a6c42c926ef/lynvo.tech/email/routing/overview>, enable, then **Add records and enable**.
2. Open the rules: <https://dash.cloudflare.com/474a8bd6d5757e5a16094a6c42c926ef/lynvo.tech/email/routing/routes>
   - Delete any Gmail custom rules.
   - **Catch-all** → **Send to a Worker** → **lynvo** → Save → Enabled.

### Test

From your Gmail, send one email to `hello@lynvo.studio` and one to `contact@lynvo.tech`. Within a minute they should be in <https://app.lynvo.studio/staff/mail>.

If nothing arrives, check the Worker logs and search for `[mail]`:
<https://dash.cloudflare.com/474a8bd6d5757e5a16094a6c42c926ef/workers/services/view/lynvo/production/observability>

---

## Step 3. Send and reply (Resend)

1. Open <https://resend.com/domains>
2. **lynvo.studio** should already say **Verified**, because the app already sends from notifications@lynvo.studio.
3. If **lynvo.tech** isn't listed, click **Add domain** → `lynvo.tech` → region of your choice. Resend shows 3–4 DNS records.
4. Add each record in Cloudflare with **Proxy status: DNS only** (grey cloud):
   <https://dash.cloudflare.com/474a8bd6d5757e5a16094a6c42c926ef/lynvo.tech/dns/records>
   - Resend's MX goes on `send`, not on the root domain. It won't clash with Email Routing.
5. Back in Resend, click **Verify DNS records**. It usually turns green within a few minutes.

**Test:** open the test email in Mail → **Reply**. The reply should reach your Gmail from hello@lynvo.studio. Then reply to `contact@lynvo.tech` the same way.

---

## Step 4. Don't land in spam (once per domain)

Add a DMARC record:

| Type | Name | Content |
| --- | --- | --- |
| TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:contact@lynvo.tech` |

- lynvo.studio DNS: <https://dash.cloudflare.com/474a8bd6d5757e5a16094a6c42c926ef/lynvo.studio/dns/records>
- lynvo.tech DNS: <https://dash.cloudflare.com/474a8bd6d5757e5a16094a6c42c926ef/lynvo.tech/dns/records>

If a `_dmarc` record already exists, leave it as it is.

**Keep one SPF record per domain.** If Email Routing added `v=spf1 include:_spf.mx.cloudflare.net ~all` and there's already another `v=spf1` TXT record on the root, merge them into one record.

Then add a signature with LYNVO's name, postal address and phone to each shared mailbox:
<https://app.lynvo.studio/admin/mailboxes> → **Edit**.

---

## Step 5. Using it day to day

| What | Link |
| --- | --- |
| Inbox (all mailboxes you can open) | <https://app.lynvo.studio/staff/mail> |
| Write a new email | <https://app.lynvo.studio/staff/mail/compose> |
| Manage mailboxes, access, signatures | <https://app.lynvo.studio/admin/mailboxes> |
| Send a lead email from sales@ | Open the lead in <https://app.lynvo.studio/admin/crm> → **Outreach** → **From** |

Who gets what (the full table is in `docs/MAILBOXES.md`):

- **You and Pritesh:** every shared mailbox, plus your own (ivo@ / pritesh@).
- **Vidya (marketing):** contact@, hello@, sales@, vidya@.
- **Pascoal (design):** design@, pascoal@.
- **Narayan (developer):** support@, narayan@.
- **Only admins:** security@, careers@, accounts@.

**Optional copies in Gmail:** add your Gmail as a destination at <https://dash.cloudflare.com/474a8bd6d5757e5a16094a6c42c926ef/lynvo.studio/email/routing/addresses>, then click the link Cloudflare emails you. Then set **Also forward to** on that mailbox in <https://app.lynvo.studio/admin/mailboxes>.

---

## If something doesn't work

| Problem | Fix |
| --- | --- |
| Mail isn't in the sidebar | Step 1 isn't done, or hard-refresh (Ctrl + Shift + R). |
| The sender gets a bounce | Email Routing isn't enabled on that domain, or the catch-all isn't set to the Worker **lynvo**. |
| Mail goes to Gmail, not the app | An old custom address rule is still there. Delete it (Step 2). |
| "Resend refused to send from …" | That domain isn't verified in Resend (Step 3). |
| Replies land in spam | Add DMARC and keep one SPF record (Step 4). |
| Someone can't see a mailbox | <https://app.lynvo.studio/admin/mailboxes> → open it → **Give access**, or check their job role. |
