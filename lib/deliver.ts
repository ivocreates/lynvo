import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAdminClient } from "@/lib/db/server";
import { sendEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/env";
import { renderPdf } from "@/lib/pdf";
import type { BrandedEmail } from "@/lib/email-template";

/**
 * Document emails in the LYNVO design, with the PDF (rendered from the print
 * page) attached. Every function here is fire-and-forget for its caller: run
 * it with `inBackground` so the person who clicked never waits for the PDF.
 * Data is read with the system client: callers have already checked access.
 */

/** Keeps the Worker alive until the task finishes, after the response is sent. */
export function inBackground(task: Promise<unknown>) {
  const guarded = task.catch((error) => console.warn("[deliver] background task failed:", error instanceof Error ? error.message : error));
  try {
    getCloudflareContext().ctx.waitUntil(guarded);
  } catch {
    // Outside the Workers runtime (tests): let it run on its own.
  }
}

const app = () => getAppUrl();
const fmtDate = (value: string | null | undefined) =>
  value ? new Date(value.length === 10 ? `${value}T00:00:00Z` : value).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }) : "";
const fileName = (value: string) => `${value.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 90) || "LYNVO document"}.pdf`;
const firstName = (name: string | null | undefined) => String(name ?? "").trim().split(/\s+/)[0] || "there";

async function send(options: { to: string | string[]; cc?: string[]; subject: string; email: BrandedEmail; printPath?: string; filename?: string; replyTo?: string }) {
  const pdf = options.printPath ? await renderPdf(options.printPath) : null;
  const email: BrandedEmail = {
    ...options.email,
    attachmentNote: pdf ? `${options.filename} is attached.` : options.printPath ? "The PDF can be downloaded from the link below." : undefined,
  };
  const text = [email.heading, ...email.paragraphs, ...(email.details ?? []).map(([label, value]) => `${label}: ${value}`), email.button ? `${email.button.label}: ${email.button.url}` : ""].filter(Boolean).join("\n\n");
  return sendEmail({
    to: options.to,
    cc: options.cc,
    subject: options.subject,
    text,
    branded: email,
    replyTo: options.replyTo,
    attachments: pdf && options.filename ? [{ filename: options.filename, content: pdf }] : undefined,
  });
}

async function profileEmail(id: string | null | undefined) {
  if (!id) return null;
  const { data } = await createAdminClient().from("profiles").select("email, display_name").eq("id", id).maybeSingle();
  return data ? { email: String(data.email), name: (data.display_name as string | null) ?? String(data.email) } : null;
}

/** The client's main email plus everyone with a portal login for that client. */
export async function clientEmails(clientId: string | null | undefined) {
  if (!clientId) return { emails: [] as string[], name: "" };
  const system = createAdminClient();
  const [{ data: client }, { data: logins }] = await Promise.all([
    system.from("clients").select("name, contact_name, email").eq("id", clientId).maybeSingle(),
    system.from("profiles").select("email").eq("client_id", clientId).eq("is_active", true),
  ]);
  const emails = [client?.email as string | null, ...((logins ?? []) as { email: string }[]).map((row) => row.email)].filter((value): value is string => Boolean(value));
  return { emails: [...new Set(emails.map((value) => value.toLowerCase()))], name: String(client?.contact_name || client?.name || "") };
}

// ---------------------------------------------------------------- HR documents

export async function emailHrDocumentIssued(documentId: string, options: { resignReason?: string } = {}) {
  const { data: doc } = await createAdminClient().from("staff_documents").select("id, title, reference, recipient_id, signature_required, status").eq("id", documentId).maybeSingle();
  if (!doc || doc.status !== "issued") return;
  const recipient = await profileEmail(doc.recipient_id as string | null);
  if (!recipient) return;
  await send({
    to: recipient.email,
    subject: `${options.resignReason ? "Please sign again" : doc.signature_required ? "Please sign" : "New document"}: ${doc.title}`,
    email: {
      stamp: "HR DOCUMENT",
      heading: String(doc.title),
      paragraphs: [
        `Hi ${firstName(recipient.name)},`,
        ...(options.resignReason
          ? [
              "We need you to sign this document again. The signature we received couldn't be used, so it has been removed.",
              `Reason: ${options.resignReason}`,
              "Tip: sign on screen, or upload a clear photo of your signature in dark ink on plain white paper.",
            ]
          : [
              doc.signature_required
                ? "A new document is waiting for you in the LYNVO team workspace. Please read it, sign it and accept it. You'll get a signed PDF copy by email once you do."
                : "A new document is waiting for you in the LYNVO team workspace. Please read it and accept it.",
            ]),
      ],
      details: [["Reference", String(doc.reference ?? "")]],
      button: { label: doc.signature_required ? "Read and sign" : "Read document", url: `${app()}/staff/documents` },
    },
  });
}

/** After the employee signs and accepts: the signed PDF to them, and a note with the PDF to whoever issued it. */
export async function emailHrDocumentSigned(documentId: string) {
  const { data: doc } = await createAdminClient()
    .from("staff_documents")
    .select("id, title, reference, recipient_id, created_by, acknowledged_at, recipient_signed_at, recipient_signature_name")
    .eq("id", documentId)
    .maybeSingle();
  if (!doc?.acknowledged_at) return;
  const [recipient, issuer] = await Promise.all([profileEmail(doc.recipient_id as string | null), profileEmail(doc.created_by as string | null)]);
  const printPath = `/admin/print/document/${doc.id}`;
  const filename = fileName(`${doc.title}${doc.reference ? ` ${doc.reference}` : ""}`);
  const details: [string, string][] = [
    ["Document", String(doc.title)],
    ["Reference", String(doc.reference ?? "")],
    ["Signed", doc.recipient_signed_at ? fmtDate(String(doc.recipient_signed_at)) : ""],
    ["Accepted", fmtDate(String(doc.acknowledged_at))],
  ];
  if (recipient) {
    await send({
      to: recipient.email,
      subject: `Your signed copy: ${doc.title}`,
      printPath,
      filename,
      email: {
        stamp: "SIGNED COPY",
        heading: `Your copy of ${doc.title}`,
        paragraphs: [`Hi ${firstName(recipient.name)},`, "Thank you for signing. Here is your copy for your records. You can also download it any time from My documents."],
        details,
        button: { label: "Open my documents", url: `${app()}/staff/documents` },
      },
    });
  }
  if (issuer && issuer.email !== recipient?.email) {
    await send({
      to: issuer.email,
      subject: `${recipient?.name ?? "The recipient"} signed: ${doc.title}`,
      printPath,
      filename,
      email: {
        stamp: "HR DOCUMENT",
        heading: `${recipient?.name ?? "The recipient"} signed and accepted ${doc.title}`,
        paragraphs: ["The signed document is attached and saved in the HR documents list."],
        details,
        button: { label: "Open document", url: `${app()}/admin/documents/${doc.id}` },
      },
    });
  }
}

// ---------------------------------------------------------------- certificates

export async function emailCertificate(certificateId: string) {
  const { data: cert } = await createAdminClient().from("certificates").select("*").eq("id", certificateId).maybeSingle();
  if (!cert || cert.status !== "issued" || !cert.recipient_email) return false;
  return send({
    to: String(cert.recipient_email),
    subject: `Your LYNVO certificate ${cert.code}`,
    printPath: `/admin/print/certificate/${cert.id}`,
    filename: fileName(`LYNVO certificate ${cert.code}`),
    email: {
      stamp: "CERTIFICATE",
      heading: "Your certificate is ready",
      paragraphs: [`Hi ${firstName(String(cert.recipient_name ?? ""))},`, "Congratulations! Your LYNVO certificate is attached. Anyone can confirm it is genuine with the verification link below."],
      details: [
        ["Certificate", String(cert.code)],
        ["Issued", fmtDate(String(cert.issued_on ?? ""))],
      ],
      button: { label: "Verify certificate", url: `https://lynvo.studio/verify/${cert.code}` },
    },
  });
}

// ---------------------------------------------------------------- client agreements

export async function emailAgreementSent(agreementId: string) {
  const { data: agreement } = await createAdminClient().from("client_agreements").select("id, title, client_id, signature_required, status").eq("id", agreementId).maybeSingle();
  if (!agreement || agreement.status !== "sent") return;
  const client = await clientEmails(agreement.client_id as string);
  if (!client.emails.length) return;
  await send({
    to: client.emails,
    subject: `${agreement.signature_required ? "Please review and sign" : "New document"}: ${agreement.title}`,
    email: {
      stamp: "AGREEMENT",
      heading: String(agreement.title),
      paragraphs: [
        `Hi ${firstName(client.name)},`,
        agreement.signature_required
          ? "We've shared a document with you in your LYNVO client portal. Please review and sign it there; you'll receive the signed PDF by email."
          : "We've shared a document with you in your LYNVO client portal.",
      ],
      button: { label: agreement.signature_required ? "Review and sign" : "Open document", url: `${app()}/client/documents/${agreement.id}` },
    },
  });
}

export async function emailAgreementSigned(agreementId: string) {
  const { data: agreement } = await createAdminClient().from("client_agreements").select("id, title, client_id, signer_name, signed_at, created_by, status").eq("id", agreementId).maybeSingle();
  if (!agreement || agreement.status !== "signed") return;
  const [client, creator] = await Promise.all([clientEmails(agreement.client_id as string), profileEmail(agreement.created_by as string | null)]);
  const printPath = `/admin/print/agreement/${agreement.id}`;
  const filename = fileName(`${agreement.title} (signed)`);
  const details: [string, string][] = [
    ["Signed by", String(agreement.signer_name ?? "")],
    ["Signed on", fmtDate(String(agreement.signed_at ?? ""))],
  ];
  if (client.emails.length) {
    await send({
      to: client.emails,
      subject: `Signed copy: ${agreement.title}`,
      printPath,
      filename,
      email: {
        stamp: "SIGNED AGREEMENT",
        heading: `Your signed copy of ${agreement.title}`,
        paragraphs: [`Hi ${firstName(client.name)},`, "Thank you for signing. Your copy is attached and stays available in your client portal."],
        details,
        button: { label: "Open client portal", url: `${app()}/client/documents/${agreement.id}` },
      },
    });
  }
  if (creator) {
    await send({
      to: creator.email,
      subject: `Client signed: ${agreement.title}`,
      printPath,
      filename,
      email: { stamp: "AGREEMENT", heading: `${agreement.signer_name ?? "The client"} signed ${agreement.title}`, paragraphs: ["The signed agreement is attached."], details, button: { label: "Open agreement", url: `${app()}/admin/legal/${agreement.id}` } },
    });
  }
}

// ---------------------------------------------------------------- quotes, invoices, receipts

export async function emailBillingDocument(documentId: string, extraTo: string[] = [], note = "") {
  const { data: doc } = await createAdminClient().from("billing_documents").select("id, doc_type, number, total, currency, due_date, client_id, client_name, client_email, status").eq("id", documentId).maybeSingle();
  if (!doc) return false;
  const client = await clientEmails(doc.client_id as string | null);
  const to = [...new Set([...client.emails, ...(doc.client_email ? [String(doc.client_email).toLowerCase()] : []), ...extraTo.map((value) => value.toLowerCase())])];
  if (!to.length) return false;
  const isQuote = doc.doc_type === "quote";
  const label = isQuote ? "Quote" : "Invoice";
  const amount = new Intl.NumberFormat("en-IN", { style: "currency", currency: String(doc.currency || "INR") }).format(Number(doc.total ?? 0));
  return send({
    to,
    subject: `${label} ${doc.number} from LYNVO`,
    printPath: `/admin/print/billing/${doc.id}`,
    filename: fileName(`LYNVO ${label} ${doc.number}`),
    email: {
      stamp: label.toUpperCase(),
      heading: `${label} ${doc.number}`,
      paragraphs: [
        `Hi ${firstName(client.name || String(doc.client_name ?? ""))},`,
        isQuote ? "Please find our quote attached. You can review and accept it in your client portal." : "Please find your invoice attached. Payment details are on the invoice.",
        ...(note ? [note] : []),
      ],
      details: [
        ["Amount", amount],
        [isQuote ? "Valid until" : "Due date", fmtDate(String(doc.due_date ?? ""))],
      ],
      button: client.emails.length ? { label: isQuote ? "Review and accept" : "View in portal", url: `${app()}/client/quotes/${doc.id}` } : undefined,
    },
  });
}

export async function emailReceipt(paymentId: string) {
  const { data: payment } = await createAdminClient().from("billing_payments").select("id, amount, currency, paid_on, client_id, document_id, billing_documents(number)").eq("id", paymentId).maybeSingle();
  if (!payment) return false;
  const client = await clientEmails(payment.client_id as string | null);
  if (!client.emails.length) return false;
  const number = (payment.billing_documents as { number?: string } | null)?.number ?? "";
  const amount = new Intl.NumberFormat("en-IN", { style: "currency", currency: String(payment.currency || "INR") }).format(Number(payment.amount ?? 0));
  return send({
    to: client.emails,
    subject: `Payment received — thank you (${amount})`,
    printPath: `/admin/print/receipt/${payment.id}`,
    filename: fileName(`LYNVO receipt ${number || payment.id.slice(0, 8)}`),
    email: {
      stamp: "PAYMENT RECEIPT",
      heading: "Thank you for your payment",
      paragraphs: [`Hi ${firstName(client.name)},`, "We've received your payment. Your receipt is attached."],
      details: [
        ["Amount", amount],
        ["Paid on", fmtDate(String(payment.paid_on ?? ""))],
        ["Invoice", number],
      ],
      button: { label: "View receipt", url: `${app()}/client/receipts/${payment.id}` },
    },
  });
}

// ---------------------------------------------------------------- letters

export async function emailLetter(letterId: string, to: string[], options: { cc?: string[]; message?: string; replyTo?: string; senderName?: string } = {}) {
  const { data: letter } = await createAdminClient().from("letters").select("id, title, reference, subject, letter_date").eq("id", letterId).maybeSingle();
  if (!letter || !to.length) return false;
  return send({
    to,
    cc: options.cc,
    replyTo: options.replyTo,
    subject: String(letter.subject || letter.title),
    printPath: `/admin/print/letter/${letter.id}`,
    filename: fileName(`${letter.title}${letter.reference ? ` ${String(letter.reference).replace(/\//g, "-")}` : ""}`),
    email: {
      stamp: "LETTER",
      heading: String(letter.subject || letter.title),
      paragraphs: [options.message?.trim() || "Please find our letter attached.", options.senderName ? `Regards,\n${options.senderName}\nLYNVO` : "Regards,\nLYNVO"],
      details: [
        ["Reference", String(letter.reference ?? "")],
        ["Date", fmtDate(String(letter.letter_date ?? ""))],
      ],
    },
  });
}

/** After an external e-signature: the signed letter (with its signature certificate) to the signer and the sender. */
export async function emailSignedLetter(requestId: string) {
  const { data: request } = await createAdminClient().from("signature_requests").select("id, letter_id, signer_name, signer_email, signed_at, created_by, status").eq("id", requestId).maybeSingle();
  if (!request || request.status !== "signed") return;
  const { data: letter } = await createAdminClient().from("letters").select("id, title, reference").eq("id", request.letter_id).maybeSingle();
  if (!letter) return;
  const creator = await profileEmail(request.created_by as string | null);
  const printPath = `/admin/print/letter/${letter.id}`;
  const filename = fileName(`${letter.title} (signed)`);
  const details: [string, string][] = [
    ["Letter", String(letter.title)],
    ["Reference", String(letter.reference ?? "")],
    ["Signed by", String(request.signer_name)],
    ["Signed at", request.signed_at ? new Date(String(request.signed_at)).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) + " IST" : ""],
  ];
  await send({
    to: String(request.signer_email),
    subject: `Signed copy: ${letter.title}`,
    printPath,
    filename,
    email: {
      stamp: "SIGNED LETTER",
      heading: `Your signed copy of ${letter.title}`,
      paragraphs: [`Hi ${firstName(String(request.signer_name))},`, "Thank you for signing. A copy with the signature certificate is attached. If you didn't sign this, reply to this email straight away."],
      details,
    },
  });
  if (creator) {
    await send({
      to: creator.email,
      subject: `Signed: ${letter.title} — ${request.signer_name}`,
      printPath,
      filename,
      email: { stamp: "E-SIGNATURE", heading: `${request.signer_name} signed ${letter.title}`, paragraphs: ["The signed letter with its signature certificate is attached."], details, button: { label: "Open letter", url: `${app()}/admin/letters/${letter.id}` } },
    });
  }
}
