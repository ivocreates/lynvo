"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/db/server";
import { requireTeamMember } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/env";
import { NOTE_VISIBILITIES, type NoteVisibility } from "@/lib/team";

const schema = z.object({
  title: z.string().trim().min(2).max(200),
  body: z
    .string()
    .trim()
    .max(8000)
    .optional()
    .transform((value) => value || null),
  visibility: z.enum(NOTE_VISIBILITIES as [NoteVisibility, ...NoteVisibility[]]).catch("private"),
  pinned: z.boolean(),
  subject_id: z
    .string()
    .optional()
    .transform((value) => (value && z.string().uuid().safeParse(value).success ? value : null)),
  share_with_subject: z.boolean(),
});

const fields = (formData: FormData) => ({
  title: formData.get("title"),
  body: formData.get("body") ?? undefined,
  visibility: formData.get("visibility") ?? "private",
  pinned: formData.get("pinned") === "on",
  subject_id: formData.get("subject_id") ?? undefined,
  share_with_subject: formData.get("share_with_subject") === "on",
});

/** Tells the person when a note is shared with them. */
async function notifySubject(authorName: string, subjectId: string, title: string) {
  const db = createClient();
  const { data } = await db.from("profiles").select("email").eq("id", subjectId).maybeSingle();
  if (data?.email) {
    await sendEmail({
      to: String(data.email),
      subject: `New note for you: ${title}`,
      text: `${authorName} left you a note on LYNVO: “${title}”.

Read it: ${getAppUrl()}/staff/notes`,
    });
  }
}

export async function createNote(formData: FormData) {
  const profile = await requireTeamMember();

  const parsed = schema.safeParse(fields(formData));
  if (!parsed.success) return;
  const values = { ...parsed.data, share_with_subject: Boolean(parsed.data.subject_id && parsed.data.share_with_subject) };

  const db = createClient();
  const { error } = await db.from("staff_notes").insert({ ...values, author_id: profile.id });
  if (!error && values.subject_id && values.share_with_subject && values.subject_id !== profile.id) {
    await notifySubject(profile.display_name ?? "A teammate", values.subject_id, values.title);
  }

  revalidatePath("/staff/notes");
}

export async function updateNote(formData: FormData) {
  const profile = await requireTeamMember();

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const parsed = schema.safeParse(fields(formData));
  if (!parsed.success) return;
  const values = { ...parsed.data, share_with_subject: Boolean(parsed.data.subject_id && parsed.data.share_with_subject) };

  const db = createClient();
  await db
    .from("staff_notes")
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("author_id", profile.id);

  revalidatePath("/staff/notes");
}

export async function deleteNote(formData: FormData) {
  const profile = await requireTeamMember();

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const db = createClient();
  await db.from("staff_notes").delete().eq("id", id).eq("author_id", profile.id);

  revalidatePath("/staff/notes");
}
