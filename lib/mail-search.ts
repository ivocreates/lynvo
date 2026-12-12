/**
 * Gmail-style search operators for the mail list. Client-safe (no server imports).
 *
 *   from:priya   to:acme.com   subject:invoice   is:unread   is:starred
 *   has:attachment   in:archive   "exact phrase"   plain words
 */

export const VIEW_FOLDERS = ["inbox", "starred", "unread", "sent", "archive", "spam", "trash"] as const;
export type MailView = (typeof VIEW_FOLDERS)[number];
export const isMailView = (value: unknown): value is MailView => VIEW_FOLDERS.includes(value as MailView);

export const mailHref = (box: string, view: MailView, extra = "") => `/staff/mail?box=${box}&folder=${view}${extra}`;

export type MailQuery = {
  from: string[];
  to: string[];
  subject: string[];
  words: string[];
  unread: boolean;
  starred: boolean;
  attachment: boolean;
  folder: MailView | null;
};

/** Characters that would break the or() filter or LIKE patterns. */
const clean = (value: string) => value.replace(/[%,()_\\]/g, " ").trim();

export function parseMailQuery(input: string): MailQuery {
  const query: MailQuery = { from: [], to: [], subject: [], words: [], unread: false, starred: false, attachment: false, folder: null };
  const tokens = input.match(/(\w+:)?"[^"]*"|\S+/g) ?? [];
  for (const raw of tokens.slice(0, 12)) {
    const match = raw.match(/^(\w+):(.*)$/);
    const key = match?.[1].toLowerCase();
    const value = clean((match ? match[2] : raw).replace(/^"|"$/g, ""));
    if (!value) continue;
    const lower = value.toLowerCase();
    if (key === "from") query.from.push(value);
    else if (key === "to" || key === "cc") query.to.push(value);
    else if (key === "subject") query.subject.push(value);
    else if (key === "is" && lower === "unread") query.unread = true;
    else if (key === "is" && lower === "starred") query.starred = true;
    else if (key === "has" && lower.startsWith("attachment")) query.attachment = true;
    else if (key === "in" && isMailView(lower)) query.folder = lower;
    else query.words.push(match ? clean(raw) : value);
  }
  return query;
}

export const SEARCH_HELP = [
  ["from:priya", "sent by someone"],
  ["to:acme.com", "sent to an address or domain"],
  ["subject:invoice", "words in the subject"],
  ["is:unread  is:starred", "status"],
  ["has:attachment", "with files"],
  ["in:archive", "a folder (inbox, sent, archive, spam, trash)"],
] as const;
