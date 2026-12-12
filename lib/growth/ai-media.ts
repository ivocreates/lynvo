import "server-only";

import { AiUnavailable } from "@/lib/ai";
import { getAiBinding, getMediaBucket } from "@/lib/db/cloudflare";

/**
 * Free AI media on Cloudflare Workers AI (shares the 10,000 neurons/day pool):
 * - FLUX.1 schnell: 1024×1024 images (~80 neurons each at 6 steps).
 * - Deepgram Aura-2 (English): voice-overs for reels, ~2,700 neurons per
 *   1,000 characters, so a 300-character voice-over is ~800 neurons.
 *   (MeloTTS was deprecated on 2026-11-20.) Aura-1 is the fallback.
 * Files go to R2 under social/, served publicly at /media/social/… so
 * Instagram and Facebook can fetch them when publishing.
 */

const IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
const TTS_MODELS = ["@cf/deepgram/aura-2-en", "@cf/deepgram/aura-1"];

function decodeBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function quotaMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (/neuron|limit|quota|429|capacity/i.test(message)) return "Today's free AI allowance is used up. It resets at 5:30 AM IST.";
  return "The AI couldn't make that right now. Please try again.";
}

export async function generateImage(prompt: string) {
  const ai = getAiBinding();
  if (!ai) throw new AiUnavailable("The AI binding is missing. Check [ai] in wrangler.toml.");
  const cleaned = prompt.replace(/\s+/g, " ").trim().slice(0, 1800);
  if (cleaned.length < 5) throw new AiUnavailable("Describe the picture you want in a few words.");
  let result: { image?: string };
  try {
    result = (await ai.run(IMAGE_MODEL, {
      prompt: `${cleaned}. High quality, clean composition, no text, no letters, no watermark.`,
      steps: 6,
    })) as { image?: string };
  } catch (error) {
    throw new AiUnavailable(quotaMessage(error));
  }
  if (!result?.image) throw new AiUnavailable("The image came back empty. Try a different description.");
  const key = `social/${crypto.randomUUID()}.jpg`;
  await getMediaBucket().put(key, decodeBase64(result.image).buffer as ArrayBuffer, { httpMetadata: { contentType: "image/jpeg" } });
  return `/media/${key}`;
}

/** Spoken voice-over as an MP3 data URL (kept in the browser, mixed into the reel). */
export async function speak(text: string) {
  const ai = getAiBinding();
  if (!ai) throw new AiUnavailable("The AI binding is missing. Check [ai] in wrangler.toml.");
  const cleaned = text.replace(/[#*_`>]/g, "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (!cleaned) throw new AiUnavailable("Nothing to read out.");
  let lastError: unknown = null;
  for (const model of TTS_MODELS) {
    try {
      // Aura returns the MP3 as a stream.
      const result = await ai.run(model, { text: cleaned, speaker: "luna" });
      const bytes = new Uint8Array(await new Response(result as ReadableStream).arrayBuffer());
      if (bytes.byteLength < 500) throw new Error("empty audio");
      let binary = "";
      for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
      return `data:audio/mpeg;base64,${btoa(binary)}`;
    } catch (error) {
      lastError = error;
      if (/neuron|limit|quota|429/i.test(String(error))) break;
    }
  }
  throw new AiUnavailable(quotaMessage(lastError));
}
