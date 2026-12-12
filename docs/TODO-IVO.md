# What Ivo needs to do (step by step)

Everything in the code is done. These steps need your Cloudflare, Resend and Google accounts, or
your decisions. Do them in order. Steps 1–4 make mail work. The rest are content and SEO.

---

## 1. Deploy (about 10 minutes)

Run the database migration **on its own first**, wait for it to finish, then deploy.

```powershell
cd D:\company\webapp
npx wrangler d1 migrations list lynvo-db --remote     # should list nothing new, or 0010_email_compliance.sql
npm run db:migrate:remote                              # apply it, wait for "✅"
npm run deploy:cf                                      # build + deploy (only one build at a time)
curl https://app.lynvo.studio/api/health               # check it's up
```

Migration 0008:

- creates the mailboxes (list in `docs/MAILBOXES.md`)
- renames your profile from `ivopereiraix3@gmail.com` to **Ivo Pereira** and Pritesh's to **Pritesh Naik**
  (this is why you appeared twice on the team page, and your email was public)
- hides the four seed placeholder projects (E-Commerce Platform, Fintech Startup Branding, SaaS
  Product Dashboard, NFT Marketplace DApp) and the review written by "LYNVO". They become drafts;
  nothing is deleted.

The wrangler output will again show dashboard domains and variables as "removed". That's expected.

---

## 2. Turn on Email Routing (both domains)

Do this for **lynvo.studio**, then repeat for **lynvo.tech**:

1. Cloudflare dashboard → select the domain → **Email** → **Email Routing** → **Get started / Enable**.
2. Let Cloudflare **add the MX and SPF records** it suggests (click *Add records and enable*).
   - If the domain already has MX records from another mail provider, Cloudflare asks to replace
     them. Only accept if you don't use that provider. These addresses will live in the app instead.
3. **Routing rules** tab:
   - Delete any existing **custom address** rules (for example `contact@ → your Gmail`). Custom
     rules take priority, so mail matching them would never reach the app.
   - **Catch-all address** → *Edit* → Action **Send to a Worker** → Destination **lynvo** → Save →
     make sure the catch-all is **Enabled**.
4. Optional, if you also want copies in Gmail: **Destination addresses** → add your Gmail →
   confirm the email Cloudflare sends. Then set "Also forward to" on that mailbox in the app.

**Test:** from your Gmail, email `hello@lynvo.studio`. Within a minute it should be in
**app.lynvo.studio → Mail → LYNVO Studio**.

---

## 3. Let the app send from both domains (Resend)

1. resend.com → **Domains** → check **lynvo.studio** and **lynvo.tech** are both **Verified**.
   (lynvo.studio already works, since the app has been sending from notifications@lynvo.studio.)
2. For any domain that isn't verified: **Add domain** → copy each DNS record Resend shows into
   Cloudflare → that domain → **DNS → Records**, with **Proxy off** (grey cloud) → **Verify**.
   - Resend's records sit on the `send.` subdomain and `resend._domainkey`. They don't clash with
     Email Routing's MX on the root domain.

**Test:** open the mail you sent in step 2 → **Reply**. It should arrive in your Gmail from
hello@lynvo.studio.

---

## 4. Deliverability (5 minutes, do it once per domain)

Cloudflare → domain → DNS → **Add record**:

| Type | Name | Content |
| --- | --- | --- |
| TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:contact@lynvo.tech` |

Then set a **signature with LYNVO's postal address** on each shared mailbox (**LYNVO OS → Settings
→ Mailboxes → Edit**). Cold emails abroad must include a real address (US CAN-SPAM, UK/EU rules).

---

## 5. Give the team their email access

Open **LYNVO OS → Settings → Mailboxes**. The table shows every address and exactly who can open it.

- **Vidya (Marketing & research):** with her job role set to *Marketing & research*, she already
  gets contact@, hello@, sales@ and her own vidya@lynvo.studio. Check she has the **Marketing &
  sales (crm)** module under **Access & permissions**, so she can use the leads pipeline.
- **Pascoal (Graphic designer):** design@ and pascoal@.
- **Narayan (Web developer intern):** support@ and narayan@.
- **Pritesh:** all shared mailboxes plus pritesh@.
- **You:** all shared mailboxes plus ivo@.
- Want to share one mailbox with one extra person? Open it → **Give access**.

Then send Vidya `docs/INTERNATIONAL_OUTREACH.md`. It's her day-to-day guide for international
outreach: markets, daily routine in the app, sending limits, and the rules per country.

---

## 6. Honest portfolio (no fake work)

1. **LYNVO OS → Websites → Projects we've done** (`/admin/work-sources`) lists every real job found
   in accepted quotes, invoices, client engagements and won deals.
2. For each one, ask the client: *"May we show this project on our website?"*
3. If yes, click **Add to our work**. A draft is filled in from the quote (client, scope, category,
   industry, website). Add screenshots or a gallery, then set **Status → Published**.
4. Until something is published, the website shows *"The work is real. Permission to show it is
   still on its way."* instead of fake case studies.
5. Under **Work / portfolio**, delete the four old placeholder projects if you don't need them.
6. **Reviews:** ask happy clients to leave one through the client portal (star review form).

**Please check the numbers too:** **Websites → Statistics** says *30+ happy clients, 5+ countries,
3+ years, 50+ projects*. If those aren't accurate, change or switch them off. The site shouldn't
claim more than is true.

---

## 7. SEO: get the services ranking

The code now has search titles and descriptions for every service ("Web Development Company in
India", "Custom Software Development Company", "VAPT Services"…), Google structured data
(organisation, services, FAQs, breadcrumbs), and a sitemap listing every service, project and
article. It also fixes a bug that told Google every page was the home page. Google only ranks you
once it trusts the site, so:

1. **Google Search Console:** search.google.com/search-console → *Add property* → **Domain** →
   `lynvo.studio` → verify (Cloudflare can add the TXT record automatically) → **Sitemaps** → submit
   `https://lynvo.studio/sitemap.xml`. Repeat for `lynvo.tech`
   (`https://lynvo.tech/sitemap.xml`). Then use **URL inspection → Request indexing** on the home page
   and the top service pages.
2. **Bing Webmaster Tools:** bing.com/webmasters → *Import from Google Search Console*. This also
   feeds ChatGPT/Copilot search.
3. **Google Business Profile:** business.google.com → create "LYNVO Creative Solutions LLP",
   category *Website designer* (secondary: *Software company*, *Graphic designer*), add the website,
   phone, services and photos. This drives local searches like "web design near me".
4. **Directory profiles (backlinks + trust):** Clutch, GoodFirms, DesignRush, Justdial, IndiaMART,
   LinkedIn company page. Use the same name, address and phone everywhere.
5. **Content:** in **Websites → Services**, give each service a longer intro, deliverables and 3–5
   FAQs in your own words (CMS text replaces the defaults). Then publish **one blog post a week**
   answering a real client question ("How much does a website cost in India in 2027?", "What is VAPT
   and does my small business need it?"). Link each post to its service page.
6. **Tech stack:** check the *Workbench* list on the home page. Edit it under **Websites → Site copy
   → technology stack** if any tool is wrong or missing.

Ranking takes weeks to months. Search Console's **Performance** report shows the searches you
appear for. Check it monthly.

---

## 8. Optional

- Add a profile photo, bio and extra links (LinkedIn, GitHub, blog…) on **My profile**. Anyone on
  the team can now add any number of "Other links".
- Turn on **Show on website** for Pritesh's staff profile if he should appear from his own profile
  rather than the manual team entry.

---

## 9. Growth & automation (lead finder, WhatsApp, social, phone menu)

New in LYNVO OS → **Growth & automation**. Full steps: [GROWTH-TOOLS.md](GROWTH-TOOLS.md).

1. Deploy as in step 1: `npm run db:migrate:remote` (applies **0011_growth_tools.sql**), then
   `npm run deploy:cf`.
2. **Works straight away:** Lead finder, plus AI captions and images in the Social studio.
3. **WhatsApp** (about 30 minutes): Meta developer app → WhatsApp → number → 4 secrets → webhook
   `https://app.lynvo.studio/api/whatsapp`. Use a **new SIM**: a number on the API can't stay in the
   WhatsApp phone app.
4. **Facebook + Instagram publishing** (about 20 minutes, same Meta app): system-user token → 3 secrets.
5. **Telegram channel** (5 minutes, optional): BotFather token + channel name.
6. **Phone menu / AI receptionist** (optional, needs a Twilio, Telnyx or SignalWire number): set
   `TELEPHONY_WEBHOOK_SECRET` and the two webhook URLs shown on the Phone page.
7. Keep **Websites → Services** and **FAQs** accurate. The WhatsApp and phone AI only answer from them.
8. Give Vidya the **Marketing & sales (crm)** permission (she probably has it already). The new tools
   appear in her menu.

---

## Email to overseas clients: fix DMARC (5 minutes)

lynvo.tech has two DMARC records (counts as none) and lynvo.studio has none. Exact records to add
and the rules per country: [EMAIL-COMPLIANCE.md](EMAIL-COMPLIANCE.md#dns-fixes-needed-now-cloudflare--dns).
Also fill in **Billing settings → Registered address**: it is printed in every sales email.
