import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/db/server";
import { getAppUrl } from "@/lib/env";
import { connections } from "@/lib/growth/config";
import { secretStatus } from "@/lib/secrets";
import PageHeader from "@/components/admin/page-header";
import { ActionButton, CopyField, Ext, SecretForm, Step, StatusPill } from "@/components/growth/connection-kit";
import { PagePicker, WhatsAppChecker } from "@/components/growth/meta-connect";
import VoiceUrls from "@/components/growth/voice-urls";
import { generateVerifyToken, generateVoiceSecret, revealVerifyToken, testFacebook, testTelegramConnection, testTwilioConnection } from "./actions";

export const metadata = { title: "Connections" };

const SECTION = "scroll-mt-6 rounded-card border border-border bg-surface p-5 sm:p-6";

const DRIVE_MESSAGES: Record<string, [boolean, string]> = {
  connected: [true, "Google Drive is connected. The LYNVO OS folder is ready."],
  cancelled: [false, "Google Drive wasn't connected: the permission screen was cancelled."],
  expired: [false, "That sign-in took too long or was opened twice. Press “Connect Google Drive” again."],
  "missing-client": [false, "Save the Client ID and Client secret (step 3) first."],
  "no-drive-scope": [false, "Tick the box that lets LYNVO OS see and manage your Google Drive files, then try again."],
  "no-refresh-token": [false, "Google didn't send a long-term key. Remove LYNVO OS at myaccount.google.com/connections, then connect again."],
  error: [false, "Google Drive couldn't be connected. Check the client ID, secret and redirect URI, then try again."],
};

export default async function ConnectionsPage({ searchParams }: { searchParams: { drive?: string } }) {
  await requireAdmin();
  const app = getAppUrl().replace(/\/+$/, "");
  const [status, list, { data: flags }] = await Promise.all([
    secretStatus(),
    connections(),
    createAdminClient().from("site_settings").select("key, value").in("key", ["whatsapp_webhook_verified_at", "whatsapp_webhook_last_event_at", "drive_config"]),
  ]);
  const flag = (key: string) => ((flags ?? []) as { key: string; value: unknown }[]).find((row) => row.key === key)?.value ?? null;
  const connected = (key: string) => list.find((entry) => entry.key === key)?.connected ?? false;
  const has = (name: keyof typeof status) => status[name].source !== "none";
  const webhookVerified = Boolean(flag("whatsapp_webhook_verified_at"));
  const lastEvent = flag("whatsapp_webhook_last_event_at") as string | null;
  const drive = (flag("drive_config") ?? {}) as { email?: string };

  const nav = [
    ["whatsapp", "WhatsApp", connected("whatsapp")],
    ["facebook", "Facebook & Instagram", connected("facebook")],
    ["telegram", "Telegram", connected("telegram")],
    ["phone", "Phone (Twilio)", connected("voice")],
    ["drive", "Google Drive", connected("drive")],
    ["prospecting", "Lead finding keys", connected("places") || connected("hunter") || connected("reoon")],
  ] as const;

  return (
    <div className="max-w-4xl">
      <PageHeader
        stamp="CONNECTIONS"
        title="Connect your accounts"
        description="Step by step, with the exact buttons to press. Paste keys here (stored encrypted); nothing needs the terminal. Only admins see this page."
      />

      <nav aria-label="Connections" className="mb-6 flex flex-wrap gap-2">
        {nav.map(([id, label, ok]) => (
          <a key={id} href={`#${id}`} className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-sm hover:border-ink-900">
            <span className={`h-2 w-2 rounded-full ${ok ? "bg-success" : "bg-warning"}`} /> {label}
          </a>
        ))}
      </nav>

      <div className="space-y-8">
        {/* ------------------------------------------------------------ WhatsApp */}
        <section id="whatsapp" className={SECTION}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold text-ink-900">WhatsApp Business (official Cloud API)</h2>
            <StatusPill connected={connected("whatsapp")} />
          </div>
          <p className="mt-1 text-sm text-text-primary/70">
            About 30–45 minutes the first time. Replies inside 24 hours of a customer&apos;s message are free; messages you start (templates) are charged by Meta per message.
            {lastEvent && <> Last message event: {new Date(lastEvent).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}.</>}
          </p>

          <ol className="mt-6">
            <Step n={1} title="Get a number ready">
              <p>
                Use a number that is <strong>not</strong> on the WhatsApp or WhatsApp Business app (a new SIM is easiest). If it is, open that app → Settings → Account → <em>Delete my account</em> first,
                or Meta will refuse it. It must receive an SMS or call once for the code.
              </p>
            </Step>
            <Step n={2} title="Create a Meta Business portfolio" done={has("WHATSAPP_BUSINESS_ACCOUNT_ID")}>
              <p>
                Go to <Ext href="https://business.facebook.com/overview">business.facebook.com</Ext> → <em>Create an account</em>. Use the company name <strong>LYNVO CREATIVE SOLUTIONS LLP</strong> and
                your business email. Later, Meta may ask for <Ext href="https://business.facebook.com/settings/security">business verification</Ext> (LLP certificate, GST or a utility bill) to lift
                limits.
              </p>
            </Step>
            <Step n={3} title="Create the app and add WhatsApp" done={has("WHATSAPP_PHONE_NUMBER_ID")}>
              <p>
                Open <Ext href="https://developers.facebook.com/apps/creation/">developers.facebook.com → Create app</Ext>. Choose use case <em>Other</em> → type <em>Business</em>, name it
                &ldquo;LYNVO OS&rdquo;, and pick your business portfolio. In the app, find <strong>WhatsApp</strong> and press <em>Set up</em>.
              </p>
              <p>
                Then <strong>WhatsApp → API Setup</strong> → <em>Add phone number</em>: enter the display name (&ldquo;LYNVO&rdquo;), category, and verify the number with the code. Copy the
                <strong> Phone number ID</strong> and the <strong>WhatsApp Business Account ID</strong> shown on that page.
              </p>
              <p>
                Copy the <strong>App secret</strong> from <em>App settings → Basic</em> (press Show).
              </p>
            </Step>
            <Step n={4} title="Make a permanent access token (System User)" done={has("WHATSAPP_TOKEN")}>
              <p>The token on the API Setup page expires in 24 hours. Make one that doesn&apos;t:</p>
              <ol className="list-decimal space-y-1 pl-5">
                <li>
                  Open <Ext href="https://business.facebook.com/settings/system-users">Business settings → Users → System users</Ext> → <em>Add</em>, name &ldquo;lynvo-os&rdquo;, role <em>Admin</em>.
                </li>
                <li>
                  <em>Assign assets</em>: your <strong>app</strong> (Full control), your <strong>WhatsApp account</strong> (Full control) and, for social posting, your <strong>Facebook Page</strong> and{" "}
                  <strong>Instagram account</strong> (Full control).
                </li>
                <li>
                  <em>Generate token</em> → choose the LYNVO OS app → expiry <strong>Never</strong> → tick <code>whatsapp_business_messaging</code>, <code>whatsapp_business_management</code>,
                  <code> business_management</code>, and for social: <code>pages_show_list</code>, <code>pages_read_engagement</code>, <code>pages_manage_posts</code>, <code>instagram_basic</code>,{" "}
                  <code>instagram_content_publish</code>. Copy it (Meta shows it only once).
                </li>
              </ol>
            </Step>
            <Step n={5} title="Paste the values here" done={has("WHATSAPP_TOKEN") && has("WHATSAPP_PHONE_NUMBER_ID") && has("META_APP_SECRET")}>
              <SecretForm
                status={status}
                fields={[
                  { name: "WHATSAPP_TOKEN", label: "Permanent access token (System User)", secret: true, placeholder: "EAAG…" },
                  { name: "WHATSAPP_PHONE_NUMBER_ID", label: "Phone number ID", placeholder: "e.g. 1234567890" },
                  { name: "WHATSAPP_BUSINESS_ACCOUNT_ID", label: "WhatsApp Business Account ID", placeholder: "e.g. 9876543210" },
                  { name: "META_APP_SECRET", label: "App secret", secret: true, help: "Used to check that webhook messages really come from Meta." },
                ]}
              />
            </Step>
            <Step n={6} title="Connect the webhook (so incoming messages reach LYNVO OS)" done={webhookVerified}>
              {!has("WHATSAPP_VERIFY_TOKEN") && <ActionButton label="Generate a verify token" run={generateVerifyToken} variant="primary" />}
              <p>
                In the app: <strong>WhatsApp → Configuration → Webhook → Edit</strong>. Paste these two values and press <em>Verify and save</em>:
              </p>
              <CopyField label="Callback URL" value={`${app}/api/whatsapp`} />
              {has("WHATSAPP_VERIFY_TOKEN") && <CopyField label="Verify token" reveal={revealVerifyToken} />}
              <p>
                Then under <em>Webhook fields</em> press <em>Manage</em> and <strong>Subscribe</strong> to <code>messages</code>. Finally press <em>Subscribe app to my WhatsApp account</em> below; without
                it Meta verifies the webhook but sends nothing.
              </p>
            </Step>
            <Step n={7} title="Check everything and send yourself a test">
              <WhatsAppChecker webhookConfirmed={webhookVerified} />
            </Step>
            <Step n={8} title="Go live">
              <ul className="list-disc space-y-1 pl-5">
                <li>
                  In the app dashboard switch <strong>App mode</strong> from Development to <strong>Live</strong> (needs a privacy policy URL: use <code>{app.replace("app.", "")}/privacy</code>).
                </li>
                <li>
                  Add a payment method in <Ext href="https://business.facebook.com/wa/manage/home/">WhatsApp Manager</Ext> → Overview, so templates (messages you start) can be sent.
                </li>
                <li>
                  Create templates in <Ext href="https://business.facebook.com/wa/manage/message-templates/">WhatsApp Manager → Message templates</Ext> (e.g. a follow-up and a meeting reminder). Approval
                  usually takes minutes. They then appear in WhatsApp → Broadcasts.
                </li>
                <li>
                  Turn the AI auto-reply and welcome message on or off in <Link href="/admin/growth/settings" className="text-brand-700 underline">Automation settings</Link>.
                </li>
              </ul>
            </Step>
          </ol>
        </section>

        {/* ------------------------------------------------------------ Facebook & Instagram */}
        <section id="facebook" className={SECTION}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold text-ink-900">Facebook Page & Instagram (social studio publishing)</h2>
            <div className="flex gap-2">
              <StatusPill connected={connected("facebook")} />
            </div>
          </div>
          <ol className="mt-6">
            <Step n={1} title="Make Instagram a professional account and link it to the Page" done={has("INSTAGRAM_ACCOUNT_ID")}>
              <p>
                In the Instagram app: Settings → <em>Account type and tools</em> → <em>Switch to professional account</em> (Business). Then on Facebook open your Page →{" "}
                <Ext href="https://www.facebook.com/settings/?tab=linked_instagram">Settings → Linked accounts → Instagram</Ext> → Connect.
              </p>
            </Step>
            <Step n={2} title="Give the System User the Page and Instagram account">
              <p>
                Same System User as WhatsApp step 4: <Ext href="https://business.facebook.com/settings/system-users">System users</Ext> → <em>Assign assets</em> → your Page and Instagram (Full control),
                and generate the token with the social permissions listed there. If your WhatsApp token already has them, leave the box below empty.
              </p>
            </Step>
            <Step n={3} title="Choose the Page" done={has("META_PAGE_TOKEN")}>
              <PagePicker />
              {has("META_PAGE_TOKEN") && <ActionButton label="Test Facebook posting access" run={testFacebook} />}
            </Step>
          </ol>
        </section>

        {/* ------------------------------------------------------------ Telegram */}
        <section id="telegram" className={SECTION}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold text-ink-900">Telegram channel</h2>
            <StatusPill connected={connected("telegram")} />
          </div>
          <ol className="mt-6">
            <Step n={1} title="Create a bot" done={has("TELEGRAM_BOT_TOKEN")}>
              <p>
                Open <Ext href="https://t.me/BotFather">@BotFather</Ext> → send <code>/newbot</code> → name &ldquo;LYNVO Updates&rdquo; → username ending in <code>bot</code>. Copy the token it sends.
              </p>
            </Step>
            <Step n={2} title="Make the bot an admin of your channel" done={has("TELEGRAM_CHANNEL")}>
              <p>Channel → Administrators → Add admin → search the bot → allow <em>Post messages</em>. The channel name is the public @handle (e.g. @lynvostudio).</p>
            </Step>
            <Step n={3} title="Paste and test">
              <SecretForm
                status={status}
                fields={[
                  { name: "TELEGRAM_BOT_TOKEN", label: "Bot token", secret: true, placeholder: "123456:ABC…" },
                  { name: "TELEGRAM_CHANNEL", label: "Channel", placeholder: "@lynvostudio" },
                ]}
              />
              <ActionButton label="Test Telegram" run={testTelegramConnection} />
            </Step>
          </ol>
        </section>

        {/* ------------------------------------------------------------ Phone */}
        <section id="phone" className={SECTION}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold text-ink-900">Phone menu, AI receptionist & click-to-call (Twilio)</h2>
            <StatusPill connected={connected("voice")} />
          </div>
          <ol className="mt-6">
            <Step n={1} title="Create a Twilio account and buy a number" done={has("TWILIO_NUMBER")}>
              <p>
                Sign up at <Ext href="https://www.twilio.com/try-twilio">twilio.com</Ext> (trial credit included). Buy a voice number in{" "}
                <Ext href="https://console.twilio.com/us1/develop/phone-numbers/manage/search">Phone Numbers → Buy a number</Ext>. Indian numbers need a regulatory bundle (business documents); a US number
                works for testing. Copy the <strong>Account SID</strong> and <strong>Auth Token</strong> from the <Ext href="https://console.twilio.com/">console home</Ext>.
              </p>
            </Step>
            <Step n={2} title="Paste the keys" done={has("TWILIO_ACCOUNT_SID") && has("TWILIO_AUTH_TOKEN")}>
              <SecretForm
                status={status}
                fields={[
                  { name: "TWILIO_ACCOUNT_SID", label: "Account SID", placeholder: "AC…" },
                  { name: "TWILIO_AUTH_TOKEN", label: "Auth token", secret: true },
                  { name: "TWILIO_NUMBER", label: "Your Twilio number", placeholder: "+1…" },
                ]}
              />
              <ActionButton label="Test Twilio" run={testTwilioConnection} />
            </Step>
            <Step n={3} title="Point the number at LYNVO OS" done={has("TELEPHONY_WEBHOOK_SECRET")}>
              {!has("TELEPHONY_WEBHOOK_SECRET") ? (
                <ActionButton label="Generate the webhook key" run={generateVoiceSecret} variant="primary" />
              ) : (
                <>
                  <p>
                    Twilio → Phone Numbers → your number → <em>Voice configuration</em>: &ldquo;A call comes in&rdquo; → Webhook, HTTP POST, URL below. &ldquo;Call status changes&rdquo; → the status URL.
                  </p>
                  <VoiceUrls app={app} />
                </>
              )}
            </Step>
          </ol>
        </section>

        {/* ------------------------------------------------------------ Google Drive */}
        <section id="drive" className={SECTION}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold text-ink-900">Google Drive (company files)</h2>
            <StatusPill connected={connected("drive")} />
          </div>
          {drive.email && <p className="mt-1 text-sm text-text-primary/70">Connected as {drive.email}.</p>}
          {searchParams.drive && DRIVE_MESSAGES[searchParams.drive] && (
            <p role="status" className={`mt-3 rounded-card px-3 py-2 text-sm ${DRIVE_MESSAGES[searchParams.drive][0] ? "bg-success/10 text-success" : "bg-warning/10 text-warning"}`}>
              {DRIVE_MESSAGES[searchParams.drive][1]}
            </p>
          )}
          <ol className="mt-6">
            <Step n={1} title="Create a Google Cloud project and turn on the Drive API">
              <p>
                Open <Ext href="https://console.cloud.google.com/projectcreate">console.cloud.google.com → New project</Ext> (&ldquo;LYNVO OS&rdquo;). Then{" "}
                <Ext href="https://console.cloud.google.com/apis/library/drive.googleapis.com">enable the Google Drive API</Ext> for it.
              </p>
            </Step>
            <Step n={2} title="Set up the consent screen">
              <p>
                <Ext href="https://console.cloud.google.com/auth/branding">Google Auth Platform → Branding</Ext>: app name &ldquo;LYNVO OS&rdquo;, your email. Audience: <strong>External</strong>. Then
                under <em>Audience</em> press <strong>Publish app</strong> (In production). In &ldquo;Testing&rdquo; Google disconnects you every 7 days. You&apos;ll see an &ldquo;unverified app&rdquo;
                warning once when you connect: choose <em>Advanced → Go to LYNVO OS</em>. That&apos;s fine for your own company account.
              </p>
            </Step>
            <Step n={3} title="Create the OAuth client" done={has("GOOGLE_CLIENT_ID") && has("GOOGLE_CLIENT_SECRET")}>
              <p>
                <Ext href="https://console.cloud.google.com/auth/clients">Clients → Create client</Ext> → <em>Web application</em>. Under <strong>Authorised redirect URIs</strong> add:
              </p>
              <CopyField label="Redirect URI" value={`${app}/api/drive/callback`} />
              <SecretForm
                status={status}
                fields={[
                  { name: "GOOGLE_CLIENT_ID", label: "Client ID", placeholder: "…apps.googleusercontent.com" },
                  { name: "GOOGLE_CLIENT_SECRET", label: "Client secret", secret: true, placeholder: "GOCSPX-…" },
                ]}
              />
            </Step>
            <Step n={4} title="Connect your Drive" done={connected("drive")}>
              <p>
                Sign in with the Google account that should hold company files (e.g. lynvo.tech@gmail.com). LYNVO OS creates a <strong>LYNVO OS</strong> folder there; the team only sees that folder.
              </p>
              <a href="/api/drive/connect" className="inline-flex rounded-card bg-brand-700 px-4 py-2 text-sm font-medium text-text-inverse hover:bg-ink-900">
                {connected("drive") ? "Reconnect Google Drive" : "Connect Google Drive"}
              </a>
              {connected("drive") && (
                <p>
                  Open it at <Link href="/admin/drive" className="text-brand-700 underline">Company Drive</Link>. Choose who can use it on{" "}
                  <Link href="/admin/access" className="text-brand-700 underline">Access &amp; permissions</Link> (&ldquo;Company Drive&rdquo;).
                </p>
              )}
            </Step>
          </ol>
        </section>

        {/* ------------------------------------------------------------ Prospecting */}
        <section id="prospecting" className={SECTION}>
          <h2 className="font-display text-xl font-semibold text-ink-900">Lead finding keys (all optional)</h2>
          <p className="mt-1 text-sm text-text-primary/70">
            The lead finder, website research and email guessing work without any key. These make them better.
          </p>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-text-primary/80">
            <li>
              <strong>Google Places</strong>: better business coverage than OpenStreetMap. <Ext href="https://console.cloud.google.com/apis/library/places.googleapis.com">Enable Places API (New)</Ext>, then{" "}
              <Ext href="https://console.cloud.google.com/apis/credentials">Credentials → Create API key</Ext> (restrict it to the Places API). Google gives a free monthly allowance but needs a billing account.
            </li>
            <li>
              <strong>Hunter</strong>: finds the right person&apos;s email at a company. Free plan: 25 searches a month. <Ext href="https://hunter.io/users/sign_up">Sign up</Ext> →{" "}
              <Ext href="https://hunter.io/api-keys">API keys</Ext>.
            </li>
            <li>
              <strong>dev.to</strong>: approved blog articles from the AI autopilot are cross-posted there with a link back to our blog (no SEO penalty). Free.{" "}
              <Ext href="https://dev.to/settings/extensions">dev.to → Settings → Extensions</Ext> → &ldquo;DEV Community API Keys&rdquo; → generate.
            </li>
            <li>
              <strong>Resend delivery events</strong>: bounced and spam-complaint addresses go on the do-not-contact list automatically, and Mail shows
              Delivered / Bounced on every sent email. <Ext href="https://resend.com/webhooks">Resend → Webhooks</Ext> → Add endpoint{" "}
              <code>https://app.lynvo.studio/api/webhooks/resend</code>, tick all email events, then paste the signing secret (whsec_…) here.
            </li>
            <li>
              <strong>Reoon</strong>: checks an email address exists before a sequence sends to it (protects your domain&apos;s reputation). Free daily checks.{" "}
              <Ext href="https://emailverifier.reoon.com/">emailverifier.reoon.com</Ext> → API → create key.
            </li>
          </ul>
          <SecretForm
            status={status}
            fields={[
              { name: "GOOGLE_PLACES_API_KEY", label: "Google Places API key", secret: true },
              { name: "HUNTER_API_KEY", label: "Hunter API key", secret: true },
              { name: "REOON_API_KEY", label: "Reoon API key", secret: true },
              { name: "DEVTO_API_KEY", label: "dev.to API key", secret: true },
              { name: "RESEND_WEBHOOK_SECRET", label: "Resend webhook signing secret", secret: true },
            ]}
          />
        </section>
      </div>
    </div>
  );
}
