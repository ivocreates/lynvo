/**
 * LYNVO-branded HTML email. Table layout with inline styles so it renders the
 * same in Gmail, Outlook and phone mail apps. Every piece of text is escaped;
 * links are only http(s).
 */

const COLORS = {
  ink: "#1C2E3A",
  brand: "#345B73",
  canvas: "#F7F2EA",
  sand: "#D6C2A8",
  clay: "#B97A58",
  text: "#2B3A44",
  muted: "#6B7780",
  border: "#E6DED2",
};

const FONT = "'Manrope','Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const safeUrl = (url: string) => (/^https?:\/\/[^\s"'<>]+$/i.test(url) ? url : null);

/** Escapes a paragraph and turns bare http(s) links into anchors. */
function richText(text: string) {
  return escapeHtml(text)
    .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, (url) => `<a href="${url}" style="color:${COLORS.brand};text-decoration:underline;word-break:break-all;">${url}</a>`)
    .replace(/\n/g, "<br>");
}

export type BrandedEmail = {
  /** Shown in the inbox list after the subject. */
  preheader?: string;
  /** Small caps label above the heading, e.g. "HR DOCUMENT". */
  stamp?: string;
  /** Empty for person-to-person mail (mailboxes), which reads like a letter. */
  heading: string;
  paragraphs: string[];
  /** Sender block under the message (mailbox signature), kept on separate lines. */
  signature?: string;
  /** Replaces the default "Questions? Reply…" line in the footer. */
  contactLine?: string;
  button?: { label: string; url: string };
  /** Key facts in a neat two-column box. */
  details?: [string, string][];
  /** e.g. "The signed PDF is attached." */
  attachmentNote?: string;
  footerNote?: string;
};

export function brandedHtml(email: BrandedEmail, appUrl = "https://app.lynvo.studio") {
  const button = email.button && safeUrl(email.button.url);
  const details = (email.details ?? []).filter(([, value]) => value);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(email.heading || "LYNVO")}</title>
</head>
<body style="margin:0;padding:0;background:${COLORS.canvas};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(email.preheader ?? email.paragraphs[0] ?? "")}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.canvas};padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid ${COLORS.border};border-radius:12px;overflow:hidden;font-family:${FONT};">
<tr><td style="background:${COLORS.ink};padding:20px 28px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle;"><img src="${appUrl}/icons/icon-192.png" width="36" height="36" alt="" style="display:block;border-radius:8px;"></td>
<td style="vertical-align:middle;padding-left:12px;font-family:${FONT};font-size:18px;font-weight:700;letter-spacing:0.12em;color:#ffffff;">LYNVO</td>
</tr></table>
</td></tr>
<tr><td style="height:4px;background:linear-gradient(90deg,${COLORS.brand},${COLORS.clay});background-color:${COLORS.brand};font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:32px 28px 8px;">
${email.stamp ? `<p style="margin:0 0 8px;font-family:${FONT};font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:${COLORS.brand};font-weight:700;">${escapeHtml(email.stamp)}</p>` : ""}
${email.heading ? `<h1 style="margin:0 0 16px;font-family:${FONT};font-size:22px;line-height:1.3;color:${COLORS.ink};font-weight:700;">${escapeHtml(email.heading)}</h1>` : ""}
${email.paragraphs.map((paragraph) => `<p style="margin:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.6;color:${COLORS.text};">${richText(paragraph)}</p>`).join("\n")}
</td></tr>
${
  details.length
    ? `<tr><td style="padding:4px 28px 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.canvas};border-radius:8px;">
${details
  .map(
    ([label, value]) =>
      `<tr><td style="padding:10px 14px;font-family:${FONT};font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:${COLORS.muted};width:40%;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:10px 14px;font-family:${FONT};font-size:14px;color:${COLORS.ink};font-weight:600;">${richText(value)}</td></tr>`
  )
  .join("\n")}
</table></td></tr>`
    : ""
}
${
  email.attachmentNote
    ? `<tr><td style="padding:8px 28px 0;"><p style="margin:0;padding:12px 14px;border:1px dashed ${COLORS.sand};border-radius:8px;font-family:${FONT};font-size:14px;color:${COLORS.text};">📎 ${escapeHtml(email.attachmentNote)}</p></td></tr>`
    : ""
}
${
  button
    ? `<tr><td style="padding:24px 28px 8px;"><a href="${button}" style="display:inline-block;background:${COLORS.brand};color:#ffffff;text-decoration:none;font-family:${FONT};font-size:15px;font-weight:700;padding:13px 24px;border-radius:8px;">${escapeHtml(email.button!.label)}</a></td></tr>`
    : ""
}
${
  email.signature
    ? `<tr><td style="padding:12px 28px 0;"><p style="margin:0;padding-left:12px;border-left:3px solid ${COLORS.clay};font-family:${FONT};font-size:14px;line-height:1.6;color:${COLORS.text};">${richText(email.signature)}</p></td></tr>`
    : ""
}
<tr><td style="padding:28px 28px 28px;">
<p style="margin:0;border-top:1px solid ${COLORS.border};padding-top:16px;font-family:${FONT};font-size:12px;line-height:1.6;color:${COLORS.muted};">
${email.footerNote ? `${richText(email.footerNote)}<br>` : ""}LYNVO · Linking ideas to innovation · <a href="https://lynvo.studio" style="color:${COLORS.muted};">lynvo.studio</a> · <a href="https://lynvo.tech" style="color:${COLORS.muted};">lynvo.tech</a><br>
${email.contactLine !== undefined ? richText(email.contactLine) : `Questions? Reply to this email or write to <a href="mailto:contact@lynvo.tech" style="color:${COLORS.muted};">contact@lynvo.tech</a>.`}
</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

/** Plain-text emails get the same design: first line "Hi …," becomes the greeting, the rest paragraphs, the first link a button. */
export function textToBranded(subject: string, text: string): BrandedEmail {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  const firstLink = text.match(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/)?.[0];
  const isAppLink = firstLink && /lynvo\.(studio|tech)/.test(firstLink);
  const label = /sign/i.test(subject) ? "Open and sign" : /code/i.test(subject) ? null : /calendar|meeting/i.test(subject) ? "Open calendar" : "Open in LYNVO";
  return {
    heading: subject.replace(/^\d{6} is your /, "Your "),
    paragraphs: blocks.filter((block) => !/^—?\s*(LYNVO|The LYNVO team)$/.test(block)),
    button: isAppLink && label ? { label, url: firstLink } : undefined,
  };
}

export function htmlToPreheader(text: string) {
  return text.replace(/\s+/g, " ").slice(0, 140);
}
