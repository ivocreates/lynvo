-- Growth tools: WhatsApp inbox, social publishing, phone IVR / AI receptionist.
-- Integration settings live in site_settings (keys growth_*); API keys are Worker secrets.

-- ---------------------------------------------------------------- WhatsApp (Meta Cloud API)
create table if not exists "wa_contacts" (
  "id" TEXT PRIMARY KEY,
  -- International format, digits only (e.g. 919820012345).
  "phone" TEXT NOT NULL,
  "name" TEXT,
  "lead_id" TEXT REFERENCES "crm_leads" ("id") ON DELETE SET NULL,
  -- The customer-service window: free-form replies are allowed for 24h after this.
  "last_inbound_at" TEXT,
  "last_message_at" TEXT,
  "last_snippet" TEXT,
  "unread" INTEGER NOT NULL DEFAULT 0,
  -- 1 = the AI assistant stays quiet for this chat (a person took over).
  "bot_paused" INTEGER NOT NULL DEFAULT 0,
  -- 1 = they sent STOP; no more messages.
  "opted_out" INTEGER NOT NULL DEFAULT 0,
  "assigned_to" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists wa_contacts_phone_idx on wa_contacts (phone);
create index if not exists wa_contacts_recent_idx on wa_contacts (last_message_at);

create table if not exists "wa_messages" (
  "id" TEXT PRIMARY KEY,
  "contact_id" TEXT NOT NULL REFERENCES "wa_contacts" ("id") ON DELETE CASCADE,
  "wa_message_id" TEXT,
  "direction" TEXT NOT NULL CHECK ("direction" IN ('in', 'out')),
  -- text, image, audio, video, document, location, button, interactive, template, other
  "kind" TEXT NOT NULL DEFAULT 'text',
  "body" TEXT,
  "media_id" TEXT,
  -- Outgoing: sent, delivered, read, failed. Incoming: received.
  "status" TEXT,
  "error" TEXT,
  -- 1 = written by the AI assistant, 0 = by a person or the menu.
  "automated" INTEGER NOT NULL DEFAULT 0,
  "sent_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists wa_messages_wamid_idx on wa_messages (wa_message_id) where wa_message_id is not null;
create index if not exists wa_messages_contact_idx on wa_messages (contact_id, created_at);

-- ---------------------------------------------------------------- social media
create table if not exists "social_posts" (
  "id" TEXT PRIMARY KEY,
  "title" TEXT,
  "caption" TEXT NOT NULL DEFAULT '',
  "link_url" TEXT,
  -- /media/... URL of the image or MP4 (public, so Instagram can fetch it).
  "media_url" TEXT,
  "media_kind" TEXT NOT NULL DEFAULT 'none' CHECK ("media_kind" IN ('none', 'image', 'video')),
  -- 1 = image or video made with AI (Instagram gets the "AI info" label).
  "ai_media" INTEGER NOT NULL DEFAULT 0,
  -- JSON array: facebook, instagram, telegram.
  "channels" TEXT NOT NULL DEFAULT '[]',
  "status" TEXT NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft', 'scheduled', 'publishing', 'published', 'partial', 'failed')),
  "scheduled_at" TEXT,
  "published_at" TEXT,
  -- JSON object per channel: { ok, id, url, error }.
  "results" TEXT NOT NULL DEFAULT '{}',
  "created_by" TEXT REFERENCES "profiles" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists social_posts_due_idx on social_posts (status, scheduled_at);

-- ---------------------------------------------------------------- phone: IVR and AI receptionist
create table if not exists "voice_sessions" (
  "id" TEXT PRIMARY KEY,
  "provider" TEXT NOT NULL DEFAULT 'twilio',
  "call_id" TEXT NOT NULL,
  "from_number" TEXT,
  "to_number" TEXT,
  -- JSON array of { role: 'caller' | 'assistant', text }.
  "transcript" TEXT NOT NULL DEFAULT '[]',
  "menu_choice" TEXT,
  "voicemail_url" TEXT,
  "summary" TEXT,
  "lead_id" TEXT REFERENCES "crm_leads" ("id") ON DELETE SET NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create unique index if not exists voice_sessions_call_idx on voice_sessions (provider, call_id);
