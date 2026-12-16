# Setup checklist: what Ivo needs to do

The code is done and deployed. Everything below needs **your** accounts (Cloudflare, Meta, Google,
Resend, Twilio) or your decisions. Work top to bottom and tick each box. Most keys are now pasted
straight into the app at **LYNVO OS → Growth & marketing → Connections**
([https://app.lynvo.studio/admin/growth/connections](https://app.lynvo.studio/admin/growth/connections)). That page has the same steps with buttons that
check each one, so you rarely need the terminal.

**Time:** about 2–3 hours in total, spread over a few days (Meta and Google can take a day to
approve things).

| #  | What                                                                                 | Time              | Needed for                               |
| -- | ------------------------------------------------------------------------------------ | ----------------- | ---------------------------------------- |
| 1  | [Domains &amp; DNS](#1-domains-nameservers-and-dns)                                   | 10 min            | Everything (mostly done)                 |
| 2  | [Email: receive, send, not spam](#2-email-receive-send-and-stay-out-of-spam)          | 30 min            | Mail, sequences (**DMARC broken**) |
| 3  | [Who gets access to what](#3-who-gets-access-to-what)                                 | 15 min            | The team                                 |
| 4  | [WhatsApp Business API](#4-whatsapp-business-api-meta)                                | 45 min + approval | WhatsApp inbox, broadcasts               |
| 5  | [Facebook &amp; Instagram](#5-facebook--instagram-publishing)                         | 15 min            | Social studio                            |
| 6  | [Google Drive](#6-google-drive-company-files)                                         | 15 min            | Company Drive                            |
| 7  | [Cold email &amp; prospecting](#7-cold-email-prospecting-and-sequences)               | 20 min            | Prospects & sequences                    |
| 8  | [Call lists](#8-call-lists-from-excel)                                                | 5 min             | The marketing team                       |
| 9  | [Telegram](#9-telegram-channel-optional)                                              | 5 min             | Optional                                 |
| 10 | [Phone (Twilio)](#10-phone-menu-ai-receptionist-click-to-call-optional)               | 30 min            | Optional                                 |
| 11 | [Google Search, Business Profile](#11-seo-and-google-business-profile)                | 1 h               | Getting found                            |
| 12 | [Honest portfolio &amp; numbers](#12-honest-portfolio-and-numbers)                    | ongoing           | Website                                  |
| 13 | [Android app](#13-android-app)                                                        | 10 min            | Optional                                 |
| 14 | [Client billing &amp; payment reminders](#14-client-billing-and-payment-reminders)    | 30 min + approval | Maintenance, reminders                   |
| 15 | [AI autopilot: weekly posts, reel, blog](#15-ai-autopilot-weekly-posts-reel-and-blog) | 15 min            | Marketing                                |

---

## 1. Domains, nameservers and DNS

**Status (checked 13 Dec 2026):** both **lynvo.studio** and **lynvo.tech** already use Cloudflare
nameservers (`arya.ns.cloudflare.com`, `koa.ns.cloudflare.com`) and Cloudflare Email Routing MX
records. Nothing to change at the registrar.

If you ever add a new domain:

1. Cloudflare → **Add a domain**: [https://dash.cloudflare.com/?to=/:account/add-site](https://dash.cloudflare.com/?to=/:account/add-site) → Free plan.
2. Cloudflare shows two nameservers. At the registrar where you bought the domain (GoDaddy,
   Namecheap, Hostinger…), find **Nameservers → Custom** and paste both. Remove any others.
3. Wait for the "active" email from Cloudflare (minutes to 24 h). Check at
   [https://dnschecker.org/#NS/lynvo.studio](https://dnschecker.org/#NS/lynvo.studio).
4. Attach it to the app: Workers & Pages → **lynvo** → Settings → **Domains & Routes** → Add
   ([https://dash.cloudflare.com/?to=/:account/workers/services/view/lynvo/production/settings](https://dash.cloudflare.com/?to=/:account/workers/services/view/lynvo/production/settings)).

- [X] Nothing to do unless you add a domain.

---

## 2. Email: receive, send and stay out of spam

Full background: [MAIL-SETUP.md](MAIL-SETUP.md) and [EMAIL-COMPLIANCE.md](EMAIL-COMPLIANCE.md).

### 2a. Check receiving works (Email Routing)

MX records are in place. Confirm the routing rule:

1. Cloudflare → **lynvo.studio** → **Email** → **Email Routing** → **Routing rules**
   ([https://dash.cloudflare.com/?to=/:account/:zone/email/routing/routes](https://dash.cloudflare.com/?to=/:account/:zone/email/routing/routes)).
2. **Catch-all address** must be **Enabled** with action **Send to a Worker → lynvo**.
3. Remove any *custom address* rule that sends an address straight to Gmail: it would skip the app.
4. Repeat for **lynvo.tech**.

- [X] Test: from your Gmail, email `hello@lynvo.studio`. Within a minute it shows in
  [https://app.lynvo.studio/staff/mail](https://app.lynvo.studio/staff/mail).

### 2b. Check sending works (Resend)

1. [https://resend.com/domains](https://resend.com/domains): both **lynvo.studio** and **lynvo.tech** must say **Verified**.
2. If one doesn't: **Add domain** → copy each record into Cloudflare → that domain → **DNS →
   Records** with the **proxy off** (grey cloud) → **Verify**.

- [X] Test: reply to the message from 2a inside the app. It should reach your Gmail.

### 2c. Fix DMARC (5 minutes, still broken: this is why mail lands in spam)

Checked 17 Dec 2026: both domains have a `_dmarc` record, but **both start with a backtick
character** (the code-formatting mark was pasted along with the value). A DMARC record must start
with exactly `v=DMARC1`, so receivers ignore both, and to Gmail, Yahoo and Outlook the domains have
**no DMARC at all**. Since 2024 they junk or reject bulk and cold mail without it.

On **each** domain (lynvo.studio and lynvo.tech):

1. Cloudflare → the domain → **DNS → Records**
   ([https://dash.cloudflare.com/?to=/:account/:zone/dns/records](https://dash.cloudflare.com/?to=/:account/:zone/dns/records)). Search `_dmarc`, click **Edit**.
2. Clear the Content box and type it fresh (don't copy from this page). It must begin with the
   letter v and end with the letter r, with no quotes or backticks:

   v=DMARC1; p=none; rua=mailto:contact@lynvo.tech; adkim=r; aspf=r
3. **Save**. Check with [https://mxtoolbox.com/dmarc.aspx](https://mxtoolbox.com/dmarc.aspx): it should say "DMARC record found" with no errors.
4. lynvo.studio sends its DMARC reports to a lynvo.tech address, so lynvo.tech must allow it:
   on **lynvo.tech** add a TXT record, Name `lynvo.studio._report._dmarc`, Content `v=DMARC1`.
5. After 2–4 weeks with no problems, change `p=none` to `p=quarantine` on both.
6. Add both domains to Google Postmaster Tools: [https://postmaster.google.com](https://postmaster.google.com) (shows your spam rate).

- [ ] lynvo.tech DMARC passes on mxtoolbox
- [ ] lynvo.studio DMARC passes on mxtoolbox
- [ ] Report authorisation record added on lynvo.tech

### 2d. Postal address for cold email

Every sales email must show a real postal address (US, UK, EU, Canada, Australia rules).

- [X] **LYNVO OS → Billing settings → Registered address** filled in
  ([https://app.lynvo.studio/admin/billing/settings](https://app.lynvo.studio/admin/billing/settings))
- [X] One mailbox (e.g. `sales@lynvo.studio`) has **Outreach** turned on in **Settings →
  Mailboxes** ([https://app.lynvo.studio/admin/mailboxes](https://app.lynvo.studio/admin/mailboxes)). Email sequences only send from
  outreach mailboxes, which add the address and a one-click opt-out automatically.

### 2e. Bounces, spam complaints and tracking (10 minutes)

The app now refuses to send to addresses whose domain can't receive mail (typos like gmial.com,
dead domains), and learns about every bounce from Resend:

1. [https://resend.com/webhooks](https://resend.com/webhooks) → **Add endpoint** → URL
   `https://app.lynvo.studio/api/webhooks/resend` → tick all **email.*** events → **Add**.
2. Open the endpoint, copy the **Signing secret** (`whsec_…`) → paste it in
   [Connections](https://app.lynvo.studio/admin/growth/connections) → *Resend webhook signing secret*.
3. Resend → [Domains](https://resend.com/domains) → each domain → **Configuration**: turn **off**
   *Click tracking* and *Open tracking*. Rewritten links and tracking pixels on a new domain are a
   strong spam signal, and Apple Mail makes open counts meaningless anyway.

After that, hard-bounced and "marked as spam" addresses go on the do-not-contact list
automatically, and Mail shows *Delivered* / *Bounced* on every email you send.

- [X] Webhook added and secret saved (Worker secret RESEND_WEBHOOK_SECRET, 17 Dec 2026)
- [ ] Click and open tracking off on both domains

---

## 3. Who gets access to what

Open **Settings → Access & permissions** ([https://app.lynvo.studio/admin/access](https://app.lynvo.studio/admin/access)). Permissions are
grouped by area:

| Area            | Permission                                                          | Opens                                              |
| --------------- | ------------------------------------------------------------------- | -------------------------------------------------- |
| Sales           | Leads & pipeline                                                    | CRM, call mode, deals, enquiries                   |
| Sales           | Call lists (Excel)                                                  | Upload and work through Excel sheets               |
| Sales           | WhatsApp inbox                                                      | Team inbox, quick replies, broadcasts              |
| Sales           | Phone & IVR                                                         | Phone menu, AI receptionist log, click-to-call     |
| Marketing       | Prospecting & sequences                                             | Lead finder, website research, email sequences     |
| Marketing       | Social media                                                        | Social studio (posts, images, reels, scheduling)   |
| Marketing       | Website content                                                     | lynvo.studio and lynvo.tech pages, blog, portfolio |
| Money & clients | Quotes & invoices / Draft quotes / Client accounts / Accounts & tax | Billing and finance                                |
| Company         | Company Drive                                                       | Google Drive files                                 |
| Company         | Company letters                                                     | Letterhead letters with signatures                 |

**Two ways to grant:**

- **By role** (top table): ticks apply to everyone with that role (Employee, Intern…).
- **By person** (below): override one person. *Allow* adds it, *Deny* removes it even if their role has
  it.

**Example: Pascoal looks after social media only.** Open Pascoal's row under *By person* → set
**Social media** to *Allow* → set anything else Pascoal shouldn't see to *Deny* (or leave it on the
role default if the role has it unticked) → **Save**. Pascoal's menu then shows the Social studio
and nothing else from sales or marketing. Pascoal can still use Mail, Calendar and their own workspace.

Suggested starting point:

- [ ] **Vidya** (marketing & research): Leads & pipeline, Call lists, WhatsApp inbox, Prospecting,
  Social media, Company Drive
- [ ] **Pascoal** (design): Social media, Company Drive
- [ ] **Narayan** (developer intern): Company Drive (and Website content if needed)
- [ ] **Pritesh** (partner): already has everything as admin / partner

Admins, senior partners and super admins always have everything.

---

## 4. WhatsApp Business API (Meta)

Do it on **Connections → WhatsApp** ([https://app.lynvo.studio/admin/growth/connections#whatsapp](https://app.lynvo.studio/admin/growth/connections#whatsapp)):
every step has a button, and **Check my WhatsApp setup** tells you exactly what's missing.

Before you start:

- [ ] **A number that isn't on WhatsApp.** A new SIM is easiest. A number used in the WhatsApp or
  WhatsApp Business phone app can't also be on the API (delete that account first: app →
  Settings → Account → Delete my account).

Steps (the Connections page has the same with links):

1. **Business portfolio:** [https://business.facebook.com/overview](https://business.facebook.com/overview) → *Create an account* →
   "LYNVO CREATIVE SOLUTIONS LLP", business email.
2. **Developer account:** [https://developers.facebook.com/](https://developers.facebook.com/) → *Get started* (verify with your
   phone).
3. **Create the app:** [https://developers.facebook.com/apps/creation/](https://developers.facebook.com/apps/creation/) → use case **Connect with
   customers through WhatsApp** → link the business portfolio.
4. **Add the number:** App → **WhatsApp → API Setup** → *Add phone number* → display name "LYNVO"
   → verify the SMS code. Copy the **Phone number ID** and **WhatsApp Business Account ID** into
   Connections.
5. **Permanent token** (the API Setup token dies after 24 h):
   Business settings → **Users → System users** ([https://business.facebook.com/settings/system-users](https://business.facebook.com/settings/system-users))
   → *Add* → name "LYNVO OS", role **Admin** → *Assign assets*: the app (Full control) and the
   WhatsApp account (Full control) → *Generate new token* → expiry **Never** → permissions
   `whatsapp_business_messaging`, `whatsapp_business_management`, `business_management` (plus
   `pages_manage_posts`, `pages_read_engagement`, `instagram_basic`, `instagram_content_publish` if
   you'll do step 5 with the same token). Paste it into Connections.
6. **App secret:** App → **App settings → Basic** → *App secret* → Show → paste into Connections.
7. **Webhook:** App → **WhatsApp → Configuration** → *Edit*:
   - Callback URL: `https://app.lynvo.studio/api/whatsapp`
   - Verify token: press **Generate a verify token** on the Connections page and copy it
   - *Verify and save*, then under **Webhook fields** subscribe to **messages**.
     Then press **Subscribe app to my WhatsApp account** on Connections (it appears after the check if needed).
8. **Check my WhatsApp setup** on Connections, then **Send test (hello_world)** to your own
   mobile.
9. **Go live:** App dashboard → *Publish* (top). Add a payment method in Business settings →
   **WhatsApp accounts → Payment settings** ([https://business.facebook.com/billing_hub/](https://business.facebook.com/billing_hub/)) for
   template messages.
10. **Business verification** (lifts the 250-a-day limit on new chats):
    [https://business.facebook.com/settings/security](https://business.facebook.com/settings/security) → *Start verification* (LLP certificate, GST
    or utility bill). Takes 1–3 days.
11. **Templates** for broadcasts: [https://business.facebook.com/wa/manage/message-templates/](https://business.facebook.com/wa/manage/message-templates/) →
    *Create template*. Category **Marketing** for offers, **Utility** for reminders. Use `{{1}}` for
    the person's name. Approval takes minutes to a day. Approved templates appear automatically in
    **WhatsApp → Broadcasts** and in the chat composer.

- [ ] Webhook verified (Connections shows a green tick and "Last message event")
- [ ] Test message received
- [ ] App published, payment method added
- [ ] Business verification submitted
- [ ] At least one template approved

Costs: replies within 24 h of a customer's message are free. Messages you start (templates) are
charged by Meta per message (marketing costs more than utility): [https://developers.facebook.com/docs/whatsapp/pricing](https://developers.facebook.com/docs/whatsapp/pricing).

---

## 5. Facebook & Instagram publishing

**Connections → Facebook & Instagram** ([https://app.lynvo.studio/admin/growth/connections#facebook](https://app.lynvo.studio/admin/growth/connections#facebook)).

1. The Instagram account must be **Professional (Business)** and **linked to the Facebook Page**:
   Instagram app → Settings → *Account type and tools* → *Switch to professional*, then Facebook
   Page → Settings → **Linked accounts → Instagram**.
2. In Business settings → System users → "LYNVO OS" → **Assign assets → Pages** → your Page (Full
   control). Regenerate the token with the page/Instagram permissions listed in 4.5 (or use the same
   token if you already did).
3. On Connections press **Find my Pages** → pick the LYNVO page → **Use this Page**. Page ID, page
   token and Instagram ID are filled in for you.
4. Press **Test Facebook posting access**.

- [ ] Test passes; a test post from **Social studio → Publish now** appears on both.

---

## 6. Google Drive (company files)

**Connections → Google Drive** ([https://app.lynvo.studio/admin/growth/connections#drive](https://app.lynvo.studio/admin/growth/connections#drive)). Use the
Google account that should own company files (e.g. lynvo.tech@gmail.com, 15 GB free; buy more in
Google One if needed).

1. **Project:** [https://console.cloud.google.com/projectcreate](https://console.cloud.google.com/projectcreate) → name "LYNVO OS" → Create.
2. **Turn on the API:** [https://console.cloud.google.com/apis/library/drive.googleapis.com](https://console.cloud.google.com/apis/library/drive.googleapis.com) →
   **Enable** (check the project picker at the top says LYNVO OS).
3. **Consent screen:** [https://console.cloud.google.com/auth/branding](https://console.cloud.google.com/auth/branding) → app name "LYNVO OS",
   support email → **Audience: External** → Save. Then **Audience** → **Publish app** so it says
   *In production*. (In *Testing*, Google disconnects you every 7 days.)
4. **OAuth client:** [https://console.cloud.google.com/auth/clients](https://console.cloud.google.com/auth/clients) → *Create client* → **Web
   application** → name "LYNVO OS" → **Authorised redirect URIs** → add
   `https://app.lynvo.studio/api/drive/callback` → Create. Copy the **Client ID** and **Client
   secret** into Connections → Save.
5. Press **Connect Google Drive** → choose the account → you'll see *"Google hasn't verified this
   app"*: click **Advanced → Go to LYNVO OS (unsafe)**. That warning is normal for your own private
   app. → tick **See, edit, create and delete all of your Google Drive files** → Continue.
6. You're sent back to Connections with "Google Drive is connected". A **LYNVO OS** folder (with
   Clients, Marketing, Sales, Team & HR, Templates) is created in that Drive.
7. Open **Company Drive** ([https://app.lynvo.studio/admin/drive](https://app.lynvo.studio/admin/drive)) and give people the **Company
   Drive** permission (step 3).

Notes: the team only sees what's inside the **LYNVO OS** folder, never the rest of that Drive. Files
over 95 MB must be uploaded in Google Drive itself, into that folder; they then show up in the app.
Deleting from the app moves things to Google Drive's bin (30 days).

- [ ] Connected, test upload works

---

## 7. Cold email, prospecting and sequences

**Growth & marketing → Prospects & email sequences** ([https://app.lynvo.studio/admin/growth/prospects](https://app.lynvo.studio/admin/growth/prospects)).
Works without any key. Two free keys make the emails it finds more reliable:

1. **Reoon** (email verification, free daily credits): [https://emailverifier.reoon.com/](https://emailverifier.reoon.com/) → sign up →
   **API** → copy the key → Connections → *Lead finding keys* → `REOON_API_KEY`.
2. **Hunter** (find people's emails by company, 25 a month free): [https://hunter.io/users/sign_up](https://hunter.io/users/sign_up) →
   [https://hunter.io/api-keys](https://hunter.io/api-keys) → copy → `HUNTER_API_KEY`.
3. Optional **Google Places** key for the lead finder (more complete than OpenStreetMap):
   [https://console.cloud.google.com/apis/library/places.googleapis.com](https://console.cloud.google.com/apis/library/places.googleapis.com) → Enable →
   [https://console.cloud.google.com/apis/credentials](https://console.cloud.google.com/apis/credentials) → *Create credentials → API key* → restrict it
   to **Places API (New)** → `GOOGLE_PLACES_API_KEY`. Google gives a monthly free credit; set a
   budget alert at [https://console.cloud.google.com/billing](https://console.cloud.google.com/billing).

Then:

- [ ] An outreach mailbox exists (step 2d)
- [ ] Create your first sequence (3 emails is plenty) and keep **Max per day** at 20–30 for the first
  month. Raise slowly. Sending hundreds on day one gets the domain marked as spam.
- [ ] Read [EMAIL-COMPLIANCE.md](EMAIL-COMPLIANCE.md) once.

Sequences stop by themselves when someone replies, opts out or is on the do-not-contact list. The
reply lands in Mail and the lead moves to *Follow-up*.

---

## 8. Call lists from Excel

Nothing to set up. Tell the team: **Sales → Call lists (Excel)**
([https://app.lynvo.studio/admin/growth/lists](https://app.lynvo.studio/admin/growth/lists)) → drop an `.xlsx` or `.csv` file → check the
column guesses → pick who gets it → *Create list*. Share
[team/CALL-LISTS.md](../team/CALL-LISTS.md) with whoever does the calling.

- [ ] Give the **Call lists** permission to the people who'll call (step 3).

---

## 9. Telegram channel (optional)

1. In Telegram, open **@BotFather** → `/newbot` → name "LYNVO" → copy the token.
2. Create a public channel (e.g. `@lynvo_studio`) → *Administrators* → add the bot with *Post messages*.
3. Connections → **Telegram** → paste the token and `@channelname` → **Test Telegram**.

---

## 10. Phone menu, AI receptionist, click-to-call (optional)

Needs a number from a telephony provider (Twilio here). Indian numbers on Twilio need documents;
a US/UK number works for overseas clients.

1. [https://www.twilio.com/try-twilio](https://www.twilio.com/try-twilio) → sign up (trial credit) → upgrade when ready.
2. Console ([https://console.twilio.com/](https://console.twilio.com/)) → copy **Account SID** and **Auth token** → Connections →
   **Phone**.
3. **Phone Numbers → Buy a number** with *Voice* → copy it (with `+` and country code) into
   `TWILIO_NUMBER`.
4. On Connections press **Generate the webhook key**, then copy the two URLs shown into the number's
   settings: *A call comes in* → Webhook → URL 1, *Call status changes* → URL 2.
5. **Test Twilio**, then call the number from your mobile.

---

## 11. SEO and Google Business Profile

1. **Search Console:** [https://search.google.com/search-console](https://search.google.com/search-console) → *Add property* → **Domain** →
   `lynvo.studio` → verify (Cloudflare can add the TXT record for you) → **Sitemaps** → submit
   `https://lynvo.studio/sitemap.xml`. Repeat for `lynvo.tech`. Then **URL inspection → Request
   indexing** for the home page and top service pages.
2. **Bing Webmaster Tools:** [https://www.bing.com/webmasters](https://www.bing.com/webmasters) → *Import from Google Search Console*.
3. **Google Business Profile:** [https://business.google.com/create](https://business.google.com/create) → "LYNVO Creative Solutions LLP",
   category *Website designer* (also *Software company*, *Graphic designer*), website, phone,
   services, photos. Post weekly.
4. **Directories:** Clutch ([https://clutch.co/get-listed](https://clutch.co/get-listed)), GoodFirms ([https://www.goodfirms.co/](https://www.goodfirms.co/)),
   DesignRush, Justdial, IndiaMART, LinkedIn company page. Same name, address and phone everywhere.
5. **Content:** each service under **Websites → Services** needs your own longer intro and 3–5 FAQs.
   One blog post a week answering a real client question.
6. **Let AI assistants read the site (GEO).** Cloudflare's *Block AI bots* setting is on for both
   domains: the live robots.txt blocks GPTBot, ClaudeBot, Google-Extended (Gemini), Applebot-Extended,
   Amazonbot and Meta. While it's on, ChatGPT, Claude and Gemini learn nothing about LYNVO from the site.
   Cloudflare → the domain → **AI Crawl Control** (older dashboards: **Security → Bots**) → set
   *Block AI bots* to **Do not block**, and turn off *Manage robots.txt* (the app's own robots.txt
   already allows AI search bots and keeps /admin private). Do it on both domains, then check
   [https://lynvo.studio/robots.txt](https://lynvo.studio/robots.txt): the long "Disallow: /" list should be gone.
7. **llms.txt:** [https://lynvo.studio/llms.txt](https://lynvo.studio/llms.txt) and [https://lynvo.tech/llms.txt](https://lynvo.tech/llms.txt) now list your services,
   articles and FAQs for AI assistants, built from the CMS. Nothing to do; keep service intros and
   FAQs filled in, because that's what they read.

- [ ] Both sitemaps submitted
- [ ] Business Profile live
- [ ] AI bots allowed on both domains

---

## 12. Honest portfolio and numbers

1. **Websites → Our work → Jobs to add** tab ([https://app.lynvo.studio/admin/work?tab=add](https://app.lynvo.studio/admin/work?tab=add)) lists real jobs from quotes, invoices and won deals.
2. Ask each client: *"May we show this project on our website?"* Only publish with a yes.
3. Until then the site says the work is real but permission is pending. No fake case studies.
4. **Websites → Statistics:** check the numbers (clients, countries, years, projects) are true;
   change or switch off any that aren't.
5. Ask happy clients for a review through the client portal.

---

## 13. Android app

See [ANDROID_APP.md](ANDROID_APP.md): releases are on GitHub (`app-v*` tags). The web app updates by
itself; a new APK is only needed when the app shell changes. Keep the signing key backed up.

---

## 14. Client billing and payment reminders

Maintenance is free for 3 months after a site goes live. After that, LYNVO OS raises the invoice by
itself (monthly, quarterly, half-yearly or yearly), sends it, and reminds the client 3 days before
the due date, on the day, and 3, 10 and 30 days late. It runs every morning at 9:00 IST.

1. **Billing settings** ([https://app.lynvo.studio/admin/billing/settings](https://app.lynvo.studio/admin/billing/settings)) → fill in
   *Bank / payment details*, **UPI ID** (e.g. `lynvo@okaxis`) and *Cheques payable to*. Clients
   only see the methods you allow them.
2. **For each client:** Clients → the client → **Billing account**:
   - *How they pay &amp; hear from us*: tick the payment methods they may use (bank, UPI, cheque,
     cash…), their preferred one, and the channels for invoices and reminders (email, WhatsApp,
     SMS). *Pause automatic reminders* is there for clients you'd rather chase in person.
   - *Add a maintenance plan*: plan name and amount, billing cycle, **Site went live on** and
     **Free months after go-live** (3). The first invoice date fills itself in.
3. **Messages:** Clients &amp; billing → **Payment reminder messages**
   ([https://app.lynvo.studio/admin/billing/messages](https://app.lynvo.studio/admin/billing/messages)): read the preset texts and
   change the wording if you like.
4. **WhatsApp reminders** need an approved template (step 4 first). In WhatsApp Manager
   ([https://business.facebook.com/wa/manage/message-templates/](https://business.facebook.com/wa/manage/message-templates/)) → *Create template*
   → category **Utility** → name `payment_reminder`, language English, body with four variables in
   this order: name, amount, invoice number, due date. For example:
   `Hi {{1}}, a reminder that {{2}} is due for invoice {{3}} on {{4}}. Reply here if you have any questions.`
   Use the same name in the *Template* boxes on the messages page.
5. **SMS reminders** (optional) use Twilio (step 10). Indian numbers only receive business SMS
   sent through a DLT-registered sender and template (register on a DLT portal such as Jio
   [https://trueconnect.jio.com/](https://trueconnect.jio.com/)); until then, use email and WhatsApp for Indian clients. SMS to
   UK/US numbers works with a normal Twilio number.

- [ ] Bank details, UPI ID and cheque payee filled in
- [ ] Each maintenance client has a plan with the go-live date
- [ ] `payment_reminder` template approved on WhatsApp
- [ ] Clients &amp; billing → Client accounts → **Run today's reminders now** once, and check the
  *Messages sent* list on a client

---

## 15. AI autopilot: weekly posts, reel and blog

Every Monday from 10:00 IST the AI drafts **one blog article, two image posts and one reel** about
our real services (it never invents clients or numbers), then emails the partners. Partners also
get a Monday digest: new leads, follow-ups due, money owed, maintenance invoices coming up,
overdue tasks. Nothing is published until a partner approves it.

1. Open **Growth &amp; marketing → AI autopilot &amp; approvals**
   ([https://app.lynvo.studio/admin/growth/autopilot](https://app.lynvo.studio/admin/growth/autopilot)) → *Autopilot settings*: how
   many of each, which site the blog is on, and where posts go.
2. **Approving:** edit the caption if needed → *Approve* (post now or schedule). A reel needs
   *Make reel video* first (Chrome or Edge). A blog article: *Edit first* if needed, then
   *Approve &amp; publish*.
3. **dev.to** (automatic cross-posting): [https://dev.to/settings/extensions](https://dev.to/settings/extensions) → *DEV Community
   API Keys* → generate → paste into **Connections → dev.to API key**. Articles go up with a link
   back to our blog, so Google still credits our site.
4. **Medium** no longer gives out API keys, so it's one click: on the autopilot page, *Import to
   Medium* opens [https://medium.com/p/import](https://medium.com/p/import); paste the article link and publish.
5. LinkedIn and X: the *Share* buttons open them with the link ready. Facebook, Instagram and
   Telegram post by themselves once connected (step 5 and 9).
6. Better writing (optional): the free AI writes short articles. For longer, better ones, add an
   Anthropic API key as a Worker secret (`npx wrangler secret put ANTHROPIC_API_KEY`) and set
   `AI_PROVIDER` to `anthropic`.

- [ ] Autopilot settings checked
- [ ] dev.to key added
- [ ] First week's drafts approved or skipped

---

## After each future update

```powershell
cd D:\company\webapp
npm run db:migrate:remote     # only when there's a new file in migrations/; wait for it to finish
npm run deploy:cf             # one build at a time
```

Then open [https://app.lynvo.studio/api/health](https://app.lynvo.studio/api/health). It should show `"ok":true`. The deploy output lists
dashboard domains and variables as "removed"; that's expected.
