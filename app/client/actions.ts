"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/db/server";
import { requireClient } from "@/lib/auth";
import { AiUnavailable, draftReview } from "@/lib/ai";
import { emailAgreementSigned, inBackground } from "@/lib/deliver";

export type ReviewState = { ok: boolean; message: string };

/** The client's verdict on a deliverable. The trigger blocks every other field. */
export async function reviewDeliverable(formData: FormData) {
  await requireClient();

  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const feedback = String(formData.get("client_feedback") ?? "").trim().slice(0, 2000) || null;

  if (!id || !["approved", "revision_requested"].includes(decision)) return;

  const db = createClient();
  await db
    .from("client_deliverables")
    .update({ status: decision, client_feedback: feedback })
    .eq("id", id);

  revalidatePath("/client");
}

/** Client accepts a sent quotation; recorded with their typed name and a timestamp. */
export async function acceptQuote(formData: FormData) {
  await requireClient();

  const id = String(formData.get("id") ?? "");
  const signer = String(formData.get("signer") ?? "").trim().slice(0, 120);
  const agreed = formData.get("agree") === "on";

  if (!id) return;
  if (!agreed || signer.length < 2) redirect(`/client/quotes/${id}?error=confirm`);

  const db = createClient();
  const { data, error } = await db.rpc("client_accept_quote", { doc: id, signer });

  revalidatePath("/client/quotes");
  revalidatePath("/client");
  redirect(`/client/quotes/${id}?${error || !data ? "error=accept" : "accepted=1"}`);
}

/** Client e-signs an agreement: typed name + designation, timestamped by the database. */
export async function signAgreement(formData: FormData) {
  await requireClient();

  const id = String(formData.get("id") ?? "");
  const signer = String(formData.get("signer") ?? "").trim().slice(0, 120);
  const designation = String(formData.get("designation") ?? "").trim().slice(0, 120);
  if (!id) return;
  if (formData.get("agree") !== "on" || signer.length < 2) redirect(`/client/documents/${id}?error=confirm`);

  const db = createClient();
  const { data, error } = await db.rpc("client_sign_agreement", { agreement: id, signer, designation });
  // Signed PDF to the client and to us.
  if (!error && data) inBackground(emailAgreementSigned(id));

  revalidatePath("/client/documents");
  redirect(`/client/documents/${id}?${error || !data ? "error=sign" : "signed=1"}`);
}

export async function submitReview(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const profile = await requireClient();
  const content = String(formData.get("content") ?? "").trim();
  const rating = Number(formData.get("rating") ?? 0);

  if (content.length < 10 || content.length > 2000) {
    return { ok: false, message: "Your review must be between 10 and 2,000 characters." };
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { ok: false, message: "Choose a rating from 1 to 5." };
  }

  const projectLabel = String(formData.get("project_label") ?? "").trim().slice(0, 120) || null;
  const db = createClient();
  const { error } = await db.from("reviews").insert({ content, rating, client_id: profile.client_id, project_label: projectLabel });

  if (error) return { ok: false, message: "We could not submit your review. Please try again." };

  revalidatePath("/client");
  return { ok: true, message: "Thanks. Your review is awaiting approval." };
}


/** Turns the client's own notes into a review draft they can edit. Nothing is submitted. */
export async function draftReviewText(input: { points: string; rating: number; project: string }): Promise<{ ok: boolean; message: string; text?: string }> {
  const profile = await requireClient();
  const points = String(input.points ?? "").trim().slice(0, 2000);
  const rating = Math.min(5, Math.max(1, Math.round(Number(input.rating) || 5)));
  if (points.length < 5) return { ok: false, message: "Write a few words about your experience first." };
  // A few drafts per hour per client keeps costs predictable.
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const system = createAdminClient();
  const { count } = await system.from("audit_logs").select("id", { count: "exact", head: true }).eq("actor_id", profile.id).eq("action", "ai_review").gte("created_at", since);
  if ((count ?? 0) >= 10) return { ok: false, message: "Please try again in a little while." };
  await system.from("audit_logs").insert({ actor_id: profile.id, action: "ai_review", entity: "reviews", entity_id: null, metadata: {} });
  try {
    const result = await draftReview({ points, rating, project: String(input.project ?? "").slice(0, 120), clientName: profile.display_name ?? "" });
    return { ok: true, message: "Here's a draft in your words — edit anything before submitting.", text: result.review.slice(0, 2000) };
  } catch (error) {
    return { ok: false, message: error instanceof AiUnavailable ? error.message : "The writing helper is unavailable right now." };
  }
}
