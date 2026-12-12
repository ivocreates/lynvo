/**
 * Makes a short vertical reel in the browser: a background image with a slow
 * zoom, on-screen lines one after another, an optional AI voice-over, and a
 * LYNVO end card. Recorded with MediaRecorder: MP4 in recent Chrome / Edge
 * (what Instagram needs), WebM elsewhere. Free: nothing leaves the browser
 * until the finished file is uploaded.
 */

const WIDTH = 720;
const HEIGHT = 1280;
const END_CARD_SECONDS = 2.5;

const INK = "#1C2E3A";
const BRAND = "#345B73";
const CANVAS = "#F7F2EA";
const SAND = "#D6C2A8";

export type ReelOptions = {
  imageUrl: string;
  lines: string[];
  voiceover?: string;
  seconds?: number;
  cta: string;
  onProgress?: (fraction: number) => void;
};

export function supportedReelType() {
  const types = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
  return types.find((type) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) ?? "";
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Couldn't load the picture."));
    image.src = src;
  });
}

function wrap(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** data:…;base64,… → bytes (the page's CSP doesn't allow fetch() on data: URLs). */
export function dataUrlToBytes(dataUrl: string) {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

const ease = (t: number) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);

export async function makeReel(options: ReelOptions): Promise<{ blob: Blob; type: string; seconds: number }> {
  const type = supportedReelType();
  if (!type) throw new Error("This browser can't record video. Use a recent Chrome or Edge.");

  const [background, logo] = await Promise.all([loadImage(options.imageUrl), loadImage("/icons/icon-512.png").catch(() => null)]);

  // Audio: the voice-over sets the length when there is one.
  let audioContext: AudioContext | null = null;
  let audioBuffer: AudioBuffer | null = null;
  if (options.voiceover) {
    audioContext = new AudioContext();
    audioBuffer = await audioContext.decodeAudioData(dataUrlToBytes(options.voiceover).buffer as ArrayBuffer);
  }
  const mainSeconds = Math.min(Math.max(audioBuffer ? audioBuffer.duration + 0.6 : options.seconds ?? 12, 5), 55);
  const total = mainSeconds + END_CARD_SECONDS;
  const lines = options.lines.map((line) => line.trim()).filter(Boolean).slice(0, 6);
  if (!lines.length) throw new Error("Add at least one on-screen line.");

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas isn't available in this browser.");

  const stream = canvas.captureStream(30);
  if (audioContext && audioBuffer) {
    const destination = audioContext.createMediaStreamDestination();
    const source = audioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(destination);
    destination.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
    // Start the voice a moment after recording starts.
    source.start(audioContext.currentTime + 0.3);
  }

  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 4_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
  const finished = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));

  const perLine = mainSeconds / lines.length;
  const scale = Math.max(WIDTH / background.width, HEIGHT / background.height);

  function draw(elapsed: number) {
    if (!context) return;
    if (elapsed < mainSeconds) {
      // Slow zoom on the picture.
      const zoom = scale * (1 + 0.12 * (elapsed / mainSeconds));
      const w = background.width * zoom;
      const h = background.height * zoom;
      context.drawImage(background, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h);
      const gradient = context.createLinearGradient(0, HEIGHT * 0.35, 0, HEIGHT);
      gradient.addColorStop(0, "rgba(28,46,58,0)");
      gradient.addColorStop(1, "rgba(28,46,58,0.92)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, WIDTH, HEIGHT);

      const index = Math.min(Math.floor(elapsed / perLine), lines.length - 1);
      const local = elapsed - index * perLine;
      const appear = ease(local / 0.5);
      const fade = index < lines.length - 1 ? 1 - ease((local - (perLine - 0.35)) / 0.35) : 1;
      context.save();
      context.globalAlpha = appear * fade;
      context.font = "800 58px 'Plus Jakarta Sans', system-ui, sans-serif";
      context.textBaseline = "top";
      const wrapped = wrap(context, lines[index], WIDTH - 120);
      const lineHeight = 70;
      const top = HEIGHT - 300 - wrapped.length * lineHeight + (1 - appear) * 40;
      context.fillStyle = SAND;
      context.fillRect(60, top - 26, 90, 8);
      context.fillStyle = "#FFFFFF";
      wrapped.forEach((text, row) => context.fillText(text, 60, top + row * lineHeight));
      context.restore();

      // Progress dots and the brand name.
      context.font = "700 26px 'Plus Jakarta Sans', system-ui, sans-serif";
      context.fillStyle = "rgba(255,255,255,0.85)";
      context.fillText("LYNVO", 60, 70);
      lines.forEach((_, dot) => {
        context.fillStyle = dot <= index ? "#FFFFFF" : "rgba(255,255,255,0.35)";
        context.fillRect(WIDTH - 60 - (lines.length - dot) * 34, 80, 26, 5);
      });
    } else {
      // End card.
      const t = ease((elapsed - mainSeconds) / 0.6);
      context.fillStyle = CANVAS;
      context.fillRect(0, 0, WIDTH, HEIGHT);
      context.fillStyle = BRAND;
      context.fillRect(0, HEIGHT - 18, WIDTH * t, 18);
      context.globalAlpha = t;
      if (logo) context.drawImage(logo, WIDTH / 2 - 90, HEIGHT / 2 - 300, 180, 180);
      context.textAlign = "center";
      context.fillStyle = INK;
      context.font = "800 64px 'Plus Jakarta Sans', system-ui, sans-serif";
      context.fillText("LYNVO", WIDTH / 2, HEIGHT / 2 - 40);
      context.font = "500 34px 'Plus Jakarta Sans', system-ui, sans-serif";
      context.fillStyle = BRAND;
      wrap(context, options.cta, WIDTH - 140).forEach((text, row) => context.fillText(text, WIDTH / 2, HEIGHT / 2 + 40 + row * 46));
      context.font = "600 30px 'Plus Jakarta Sans', system-ui, sans-serif";
      context.fillStyle = INK;
      context.fillText("lynvo.studio", WIDTH / 2, HEIGHT / 2 + 200);
      context.textAlign = "start";
      context.globalAlpha = 1;
    }
  }

  draw(0);
  recorder.start(500);
  const started = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = (performance.now() - started) / 1000;
      draw(Math.min(elapsed, total));
      options.onProgress?.(Math.min(elapsed / total, 1));
      if (elapsed >= total) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  recorder.stop();
  await finished;
  stream.getTracks().forEach((track) => track.stop());
  await audioContext?.close();
  return { blob: new Blob(chunks, { type: type.split(";")[0] }), type: type.split(";")[0], seconds: total };
}
