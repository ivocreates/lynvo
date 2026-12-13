/**
 * Preset messages to clients about bills and maintenance. Partners edit them in
 * Billing → Client messages; they are stored in site_settings under
 * CLIENT_MESSAGES_KEY. Placeholders in {{double braces}} are filled per client.
 */

export const CLIENT_MESSAGES_KEY = "client_message_presets";

export const MESSAGE_KINDS = [
  { value: "invoice_issued", label: "New invoice", when: "When an invoice is raised for them (also the automatic maintenance invoice)." },
  { value: "due_soon", label: "Due in 3 days", when: "Three days before the due date." },
  { value: "due_today", label: "Due today", when: "On the due date." },
  { value: "overdue", label: "Overdue", when: "3, 10 and 30 days after the due date while money is still owed." },
  { value: "free_ending", label: "Free maintenance ending", when: "A week before the free maintenance period ends." },
  { value: "payment_received", label: "Payment received", when: "When a payment is recorded (email receipts are sent separately)." },
  { value: "manual", label: "Manual reminder", when: "When someone presses Send reminder on a client." },
] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number]["value"];

export const PLACEHOLDERS = [
  ["client", "Contact's first name"],
  ["company", "Client's business name"],
  ["amount", "Amount owed, e.g. ₹4,500.00"],
  ["invoice_number", "Invoice number"],
  ["due_date", "Due date"],
  ["days_overdue", "Days past the due date"],
  ["plan", "Maintenance plan name"],
  ["free_until", "Last day of free maintenance"],
  ["methods", "How they can pay (only their allowed methods)"],
  ["pay_link", "Link to the invoice in their portal"],
] as const;

export type Preset = {
  subject: string;
  email: string;
  /** Free-form WhatsApp text: only delivered while a chat is open (they messaged in the last 24h). */
  whatsapp: string;
  /** Approved WhatsApp template name for starting a chat. Its body variables are, in order: client, amount, invoice_number, due_date. */
  template: string;
  sms: string;
};

export type ClientMessages = { templateLanguage: string; presets: Record<MessageKind, Preset> };

export const DEFAULT_MESSAGES: ClientMessages = {
  templateLanguage: "en",
  presets: {
    invoice_issued: {
      subject: "Invoice {{invoice_number}} from LYNVO",
      email: "Hi {{client}},\n\nInvoice {{invoice_number}} for {{amount}} is ready. It is due on {{due_date}}.\n\nYou can pay by:\n{{methods}}\n\nView it here: {{pay_link}}\n\nThank you,\nLYNVO",
      whatsapp: "Hi {{client}}, invoice {{invoice_number}} for {{amount}} is ready, due {{due_date}}. View and pay: {{pay_link}}",
      template: "payment_reminder",
      sms: "LYNVO: Invoice {{invoice_number}} for {{amount}} is due {{due_date}}. {{pay_link}}",
    },
    due_soon: {
      subject: "Reminder: invoice {{invoice_number}} is due on {{due_date}}",
      email: "Hi {{client}},\n\nA friendly reminder that invoice {{invoice_number}} for {{amount}} is due on {{due_date}}.\n\nYou can pay by:\n{{methods}}\n\nView it here: {{pay_link}}\n\nIf you've already paid, thank you, and please ignore this message.\n\nLYNVO",
      whatsapp: "Hi {{client}}, a reminder that invoice {{invoice_number}} for {{amount}} is due on {{due_date}}. {{pay_link}}",
      template: "payment_reminder",
      sms: "LYNVO reminder: {{amount}} due {{due_date}} (invoice {{invoice_number}}). {{pay_link}}",
    },
    due_today: {
      subject: "Invoice {{invoice_number}} is due today",
      email: "Hi {{client}},\n\nInvoice {{invoice_number}} for {{amount}} is due today.\n\nYou can pay by:\n{{methods}}\n\nView it here: {{pay_link}}\n\nIf you've already paid, thank you, and please ignore this message.\n\nLYNVO",
      whatsapp: "Hi {{client}}, invoice {{invoice_number}} for {{amount}} is due today. {{pay_link}}",
      template: "payment_reminder",
      sms: "LYNVO: {{amount}} is due today (invoice {{invoice_number}}). {{pay_link}}",
    },
    overdue: {
      subject: "Invoice {{invoice_number}} is overdue",
      email: "Hi {{client}},\n\nInvoice {{invoice_number}} for {{amount}} was due on {{due_date}} and is now {{days_overdue}} days overdue.\n\nYou can pay by:\n{{methods}}\n\nView it here: {{pay_link}}\n\nIf there's a problem with the invoice, just reply and we'll sort it out.\n\nLYNVO",
      whatsapp: "Hi {{client}}, invoice {{invoice_number}} for {{amount}} was due on {{due_date}}. Please let us know if anything is holding it up. {{pay_link}}",
      template: "payment_reminder",
      sms: "LYNVO: invoice {{invoice_number}} ({{amount}}) was due {{due_date}}. {{pay_link}}",
    },
    free_ending: {
      subject: "Your free maintenance ends on {{free_until}}",
      email: "Hi {{client}},\n\nYour free maintenance period with LYNVO ends on {{free_until}}. After that, {{plan}} continues at {{amount}} per billing period, so your site stays updated, backed up and supported.\n\nWe'll send the first invoice then. If you'd like to change the billing cycle (monthly, quarterly or yearly), just reply to this email.\n\nLYNVO",
      whatsapp: "Hi {{client}}, your free maintenance with LYNVO ends on {{free_until}}. After that, {{plan}} is {{amount}} per period. Reply here to change the billing cycle.",
      template: "",
      sms: "LYNVO: your free maintenance ends {{free_until}}. {{plan}} then continues at {{amount}}.",
    },
    payment_received: {
      subject: "Payment received, thank you",
      email: "Hi {{client}},\n\nWe've received your payment of {{amount}} for invoice {{invoice_number}}. Thank you!\n\nLYNVO",
      whatsapp: "Hi {{client}}, we've received {{amount}} for invoice {{invoice_number}}. Thank you!",
      template: "",
      sms: "LYNVO: payment of {{amount}} received for invoice {{invoice_number}}. Thank you!",
    },
    manual: {
      subject: "Payment reminder from LYNVO",
      email: "Hi {{client}},\n\nThis is a reminder that {{amount}} is outstanding on invoice {{invoice_number}}, due {{due_date}}.\n\nYou can pay by:\n{{methods}}\n\nView it here: {{pay_link}}\n\nLYNVO",
      whatsapp: "Hi {{client}}, a reminder that {{amount}} is outstanding on invoice {{invoice_number}} (due {{due_date}}). {{pay_link}}",
      template: "payment_reminder",
      sms: "LYNVO: {{amount}} outstanding on invoice {{invoice_number}}, due {{due_date}}. {{pay_link}}",
    },
  },
};

/** Saved presets merged over the defaults, so new kinds always have text. */
export function readMessages(value: unknown): ClientMessages {
  const saved = (value && typeof value === "object" ? value : {}) as Partial<ClientMessages>;
  const presets = { ...DEFAULT_MESSAGES.presets };
  for (const kind of MESSAGE_KINDS) {
    const entry = (saved.presets as Record<string, Partial<Preset>> | undefined)?.[kind.value];
    if (entry && typeof entry === "object") presets[kind.value] = { ...presets[kind.value], ...Object.fromEntries(Object.entries(entry).filter(([, text]) => typeof text === "string")) };
  }
  return { templateLanguage: typeof saved.templateLanguage === "string" && saved.templateLanguage ? saved.templateLanguage : DEFAULT_MESSAGES.templateLanguage, presets };
}

export function fill(text: string, values: Record<string, string>) {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => values[key] ?? "");
}

/** The preset for a reminder kind (overdue_3 / overdue_10 / overdue_30 share "overdue"). */
export const presetKind = (kind: string): MessageKind => (kind.startsWith("overdue") ? "overdue" : (MESSAGE_KINDS.find((entry) => entry.value === kind)?.value ?? "manual"));

export const NOTIFY_CHANNELS = [
  { value: "email", label: "Email" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "sms", label: "SMS" },
] as const;

export function parseList(value: unknown, fallback: string[]): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      /* fall through */
    }
  }
  return fallback;
}
