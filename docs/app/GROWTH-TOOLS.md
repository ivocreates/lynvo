# Growth & automation tools: setup and use

> **Setup has moved into the app.** Keys are pasted in **LYNVO OS → Growth & marketing → Connections**
> (`/admin/growth/connections`, admins only), which has the step-by-step instructions and checks. The
> owner's checklist is [for-ivo/SETUP-CHECKLIST.md](../for-ivo/SETUP-CHECKLIST.md); team how-tos are in
> [team/](../team/). This file stays as the technical reference. Keys saved in Connections are stored
> encrypted in D1 (`integration_secrets`, `lib/secrets.ts`) and take priority over Worker secrets of the
> same name.

LYNVO OS → **Growth & automation** (`/admin/growth`) adds five tools. All of them write into the CRM.

| Tool | What it does | Cost |
| --- | --- | --- |
| **Lead finder** | Finds businesses by area and type, checks their websites, adds them to the call list | Free (OpenStreetMap). Google Places optional |
| **WhatsApp inbox** | One business number for the team; AI answers 24/7, creates leads, hands over to a person | Replies within 24h of the customer's last message are free; templates outside that window are charged by Meta |
| **Social studio** | AI caption + image + 15-second reel with voice-over; publishes to Facebook, Instagram and Telegram, now or scheduled | Free |
| **Phone menu & AI receptionist** | "Press 1 for…", an AI that takes enquiries by voice, voicemail transcribed into the CRM | Our side is free; the phone number and minutes are billed by the provider |
| **Click-to-call** | From a lead: rings your mobile, then connects the customer from the business number | Provider per-minute rates |

AI runs on **Cloudflare Workers AI**: 10,000 free neurons a day, shared by every AI feature, reset at
5:30 AM IST. As a rough guide, that covers about 100 images, or a dozen reel voice-overs, or hundreds of
captions and WhatsApp replies. With `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` set, writing and
replies use Claude instead; images and voice stay on Workers AI.

Nothing needs a paid plan to start. Each connection needs a free account plus secrets added in
Cloudflare. The **Overview** page shows which ones are connected.

---

## 0. Deploy first

```powershell
cd D:\company\webapp
npm run db:migrate:remote        # applies 0011_growth_tools.sql; wait for ✅
npm run deploy:cf
curl https://app.lynvo.studio/api/health
```

The deploy also adds a **cron trigger** (every 10 minutes) that publishes scheduled posts. Check it under
Workers & Pages → lynvo → Settings → Triggers.

**Adding a secret:** `npx wrangler secret put NAME` (paste the value when asked), or Workers & Pages →
lynvo → Settings → Variables and Secrets → Add → type *Secret*. Never put them in `wrangler.toml`.

---

## 1. Lead finder: works now

Nothing to set up. Pick a city and business type and tap **Find businesses**.

- Data comes from **OpenStreetMap**: free, but many small Indian businesses are missing or have no phone
  listed. The free public servers are sometimes busy. The app retries and then uses a backup search, so
  a search can take up to ~20 seconds.
- **Check websites** opens each selected business's site and flags problems we can fix: no HTTPS, not
  mobile-friendly, slow, outdated, no description, no WhatsApp button, no enquiry form. It also picks up
  emails and social links shown on the site. The findings go into the lead's research notes, and the
  matching services are ticked as interests.
- For full coverage, search Google Maps yourself and paste the list into **Sales → AI assistant**.

**Optional: Google Places.** Better coverage, with ratings and review counts.
1. console.cloud.google.com → create a project → **Billing** (a card is required; Google gives a free
   monthly allowance per API).
2. **APIs & Services → Library → Places API (New) → Enable**.
3. **Credentials → Create credentials → API key** → *Restrict key* → API restrictions: Places API (New).
4. Secret: `GOOGLE_PLACES_API_KEY`.
5. Set a **budget alert** (Billing → Budgets) at a small amount, so you hear before anything is charged.

Google's terms limit storing Places data long-term. Use it for research and calling, and update the
lead with what the business tells you.

---

## 2. WhatsApp Business (Meta Cloud API)

Direct with Meta: no reseller (BSP) fees.

**Important:** a number registered on the API **can't also be used in the WhatsApp or WhatsApp Business
phone app**. Use a new SIM for it, or move the business number over and stop using the phone app on it.

1. **developers.facebook.com** → My Apps → **Create app** → *Business* (or "Other → Business") → link it
   to the LYNVO Business portfolio.
2. **Add product → WhatsApp → Set up.** You get a free test number to try things out.
3. **WhatsApp → API Setup → Add phone number.** Display name "LYNVO" (Meta approves it), verify by SMS.
   Copy the **Phone number ID** → secret `WHATSAPP_PHONE_NUMBER_ID`.
4. **A token that doesn't expire:** business.facebook.com → Settings → **System users** → Add (Admin) →
   **Assign assets**: the app (full control) and the WhatsApp account → **Generate token**: choose the app,
   tick `whatsapp_business_messaging` and `whatsapp_business_management`, expiry *Never* → secret
   `WHATSAPP_TOKEN`.
5. **App settings → Basic → App secret → Show** → secret `META_APP_SECRET`. The app checks every
   incoming webhook is signed with it.
6. Make up a long random phrase → secret `WHATSAPP_VERIFY_TOKEN`.
7. **WhatsApp → Configuration → Webhook → Edit:** Callback URL `https://app.lynvo.studio/api/whatsapp`,
   Verify token = the phrase from step 6 → **Verify and save** → Webhook fields → **messages → Subscribe**.
8. Switch the app to **Live** (App Mode at the top). Complete **Business verification** in Business
   Settings → Security Centre to lift messaging limits.

**Test:** WhatsApp the number from your phone. The welcome message should arrive, and the chat appears in
**Growth → WhatsApp**.

**How it behaves** (change it in **Growth → Automation settings**):
- A new number gets the welcome message and becomes a lead (source *WhatsApp*).
- The AI answers from the **services and FAQs published on the website**. Keep those up to date. It
  never quotes prices or deadlines.
- It hands over to a person when someone asks for one, asks for a price, or it isn't sure. Then it sends
  the hand-over message, stops answering that chat, and the lead gets a follow-up for today in Call mode.
- When anyone on the team replies from the inbox, the AI steps back for that chat (**Let the AI answer
  again** turns it back on).
- **STOP** unsubscribes them; **START** undoes it.

**Messaging rules (Meta policy):** you may reply freely for 24 hours after a customer's last message. To
message someone first, or after 24 hours, use a **template** approved in WhatsApp Manager → Message
templates (charged per message), and only to people who agreed to hear from us. Never message bought or
scraped lists: Meta blocks numbers that get reported.

---

## 3. Facebook Page & Instagram publishing

Uses the same Meta app as WhatsApp.

1. The Instagram account must be **Professional** (Business or Creator) and **linked to the LYNVO
   Facebook Page** (Instagram → Settings → Account type and tools; Page → Settings → Linked accounts).
2. In the Meta app: **Add product → Facebook Login for Business** (needed for the page permissions).
3. business.facebook.com → **System users** → the same system user → **Assign assets → Pages → LYNVO →
   Content: full control** (and the Instagram account, if listed).
4. **Generate token** for the app with `pages_manage_posts`, `pages_read_engagement`, `pages_show_list`,
   `instagram_basic` and `instagram_content_publish`, expiry *Never*.
5. Get the **page token**: open
   `https://graph.facebook.com/v26.0/me/accounts?access_token=<system user token>` in a browser. It lists
   the Page's `id` and `access_token`.
   - `META_PAGE_ID` = the Page id
   - `META_PAGE_TOKEN` = that page `access_token`
6. Instagram id: `https://graph.facebook.com/v26.0/<page id>?fields=instagram_business_account&access_token=<page token>`
   → `INSTAGRAM_ACCOUNT_ID` = `instagram_business_account.id`.

Because you are an admin of the app, your own Page and Instagram work without Meta's App Review.

**Notes:**
- Instagram needs an image or a video. Text-only posts go to Facebook and Telegram only.
- Reels must be MP4. Record them in a recent **Chrome or Edge** on a computer, which save MP4. If
  Instagram rejects a reel made in the browser, download it, re-export it in CapCut, then upload the MP4.
- AI-made pictures and reels are sent with Instagram's **"AI info"** label.
- Instagram allows up to 100 API posts a day.
- **Never post client work without the client's permission**, and never invent results or reviews.

---

## 4. Telegram channel (optional, 5 minutes)

1. In Telegram, message **@BotFather** → `/newbot` → name it "LYNVO" → copy the token → secret
   `TELEGRAM_BOT_TOKEN`.
2. Create a **public channel** (e.g. `@lynvostudio`) → Administrators → add the bot, allowed to post.
3. Secret `TELEGRAM_CHANNEL` = `@yourchannelname`.

---

## 5. LinkedIn, X, YouTube

Posting to a LinkedIn **company page** through the API needs LinkedIn partner approval. X's API isn't
free for posting, and YouTube uploads need a separate Google OAuth app. So the Social studio gives
one-tap **share buttons** for LinkedIn, X and WhatsApp with the text filled in, plus **Download** for
the picture or reel (upload it to YouTube Studio as a Short).

---

## 6. Phone menu (IVR), AI receptionist, click-to-call

1. Secret `TELEPHONY_WEBHOOK_SECRET`: any random text of 16+ characters. It's the same secret the
   Phone log already uses.
2. Get a number from a provider that speaks **TwiML**: **Twilio** (trial credit), **Telnyx** (TeXML) or
   **SignalWire**. Indian numbers need KYC documents with the provider; a US/UK number is quicker for
   overseas clients.
3. On the number:
   - *A call comes in* → Webhook, HTTP POST →
     `https://app.lynvo.studio/api/voice/incoming?key=<TELEPHONY_WEBHOOK_SECRET>`
   - *Call status changes* → HTTP POST →
     `https://app.lynvo.studio/api/voice/status?key=<TELEPHONY_WEBHOOK_SECRET>`
4. **Growth → Automation settings → Phone menu:** greeting, options (AI receptionist / ring a phone /
   voicemail / message), the team mobile to ring, and voice and language.
5. **Click-to-call** (optional): Twilio console → Account SID, Auth Token and your number → secrets
   `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_NUMBER` (+ format). Everyone who uses it must add
   their mobile on **My profile**. A **Call from business number** button then appears on each lead.

Every call through the menu is logged in the **Phone log**. Callers who spoke to the AI or left a
voicemail become leads, with a summary and a follow-up for today. Voicemails are transcribed with
Whisper on Workers AI, free.

**Using Exotel / MyOperator instead?** Build the menu in their dashboard (their IVR builder is
included) and send their call events to the Phone log webhook (Sales → Phone log).

**Deliberately not built:** AI robocalls to cold leads. India's TRAI rules (DND registry, 140-series
numbers for promotional calls) and the US TCPA restrict automated and AI-voice calls to people who
haven't agreed to them. The AI only answers people who call us. Cold calls stay human, in Call mode.

---

## 7. Daily routine for the team

- **Morning:** Growth → **Lead finder**: one area and one business type → *Check websites* → add the best
  10–20 to the call list. Then **Call mode**.
- **Through the day:** keep **Growth → WhatsApp** open. Chats with a green unread count need a person.
  Leads handed over by the AI are in Call mode as today's follow-ups.
- **Social (3–4 times a week):** Growth → **Social studio** → *Suggest 10 ideas* → *Write it with AI* →
  *Make AI image* → (for reels) *AI voice-over* → *Make reel* → **Schedule**. Share to LinkedIn with
  the button.
- **Phone:** check **Phone menu & AI receptionist → Recent calls** for summaries.

---

## Secrets, at a glance

| Secret | For |
| --- | --- |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `META_APP_SECRET` | WhatsApp |
| `META_PAGE_ID`, `META_PAGE_TOKEN`, `INSTAGRAM_ACCOUNT_ID` | Facebook & Instagram publishing |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL` | Telegram channel |
| `TELEPHONY_WEBHOOK_SECRET` | Phone menu, AI receptionist, Phone log |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_NUMBER` | Click-to-call |
| `GOOGLE_PLACES_API_KEY` | Lead finder via Google (optional) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN` | Company Drive (the token is saved by the Connect button) |
| `HUNTER_API_KEY`, `REOON_API_KEY` | Prospect research: finding and verifying emails (optional) |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | WhatsApp templates, broadcasts and the setup checker |
| `META_GRAPH_VERSION` | Optional; defaults to `v26.0` |

Code: `lib/growth/*`, `lib/secrets.ts`, `lib/call-lists.ts`, `app/admin/(dashboard)/growth/*`,
`app/admin/(dashboard)/drive`, `app/api/whatsapp`, `app/api/voice/[step]`, `app/api/drive/*`,
`app/api/cron`, `components/growth/*`, `components/drive/*`. Tables: migrations `0011_growth_tools.sql`
and `0012_access_connections_lists_drive.sql`.

## Added in 0012

| Feature | Where | Notes |
| --- | --- | --- |
| Connections | `/admin/growth/connections` | Admin only. Graph API checks in `lib/growth/meta-setup.ts` |
| WhatsApp team inbox | `/admin/growth/whatsapp` | Assignment, tags, notes, open/done, quick replies (`wa_quick_replies`). Features modelled on ArnasDon/wacrm (MIT), rebuilt for D1 |
| WhatsApp broadcasts | `/admin/growth/whatsapp/broadcasts` | Approved templates only; ≤1000 recipients; 60 per cron run; status via webhook (`lib/growth/broadcasts.ts`) |
| Call lists | `/admin/growth/lists` | Excel parsed in the browser (`read-excel-file`), rows in `call_list_rows`, markers in `lib/call-lists.ts` |
| Prospects & sequences | `/admin/growth/prospects` | Ideas from Sellbird (AGPL), written from scratch, no code copied: buying signals, decision maker, email patterns + Reoon/Hunter verification (`lib/growth/research.ts`); paced, threaded follow-ups that stop on reply (`lib/growth/sequences.ts`) |
| Company Drive | `/admin/drive` | OAuth (full `drive` scope) by an admin; every file id is checked to be inside the "LYNVO OS" folder (`lib/growth/drive.ts`). Uploads stream through `/api/drive/upload` (≤95 MB) |
| Permissions | `/admin/access` | New keys: `social`, `whatsapp`, `prospecting`, `call_lists`, `phone`, `drive`; grouped by area. 0012 copies `crm`/`website` grants so nobody lost access |

The cron (`/api/cron`, every 10 minutes) now runs scheduled posts, broadcasts and sequences in parallel.
