"use server";

import { requireAdmin } from "@/lib/auth";
import { AiUnavailable, BLOG_EDIT_MODES, editBlogText, suggestBlogSeo, type BlogEdit, type BlogEditMode, type BlogSeo } from "@/lib/ai";

type Result<T> = { ok: true; data: T } | { ok: false; message: string };

const failure = (error: unknown) => ({
  ok: false as const,
  message: error instanceof AiUnavailable ? error.message : "The AI couldn't finish that. Try again, or try a shorter part of the post.",
});

/** Fix grammar / improve / extend / make answer-ready: the selected text or the whole post. Returns a suggestion; nothing is saved. */
export async function blogAiEdit(input: { mode: string; text: string; title: string; wholePost: boolean }): Promise<Result<BlogEdit>> {
  await requireAdmin();
  if (!(input.mode in BLOG_EDIT_MODES)) return { ok: false, message: "Unknown action." };
  const text = String(input.text ?? "").trim();
  if (text.length < 20) return { ok: false, message: "Write or select at least a sentence first." };
  if (text.length > 24_000) return { ok: false, message: "That's too long for one go. Select a few sections and run it on them." };
  try {
    const data = await editBlogText({ mode: input.mode as BlogEditMode, text, title: String(input.title ?? ""), wholePost: Boolean(input.wholePost) });
    if (!data.text.trim()) return { ok: false, message: "The AI returned nothing. Try again." };
    return { ok: true, data };
  } catch (error) {
    return failure(error);
  }
}

/** Title, SEO title/description, excerpt, slug and tags suggested from the post. */
export async function blogAiSeo(input: { title: string; content: string }): Promise<Result<BlogSeo>> {
  await requireAdmin();
  const content = String(input.content ?? "").trim();
  if (content.length < 200) return { ok: false, message: "Write a bit more of the post first (a few paragraphs)." };
  try {
    return { ok: true, data: await suggestBlogSeo({ title: String(input.title ?? ""), content: content.slice(0, 20_000) }) };
  } catch (error) {
    return failure(error);
  }
}
