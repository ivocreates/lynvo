/**
 * Browser-only: turns a photo or scan of a signature (or stamp) on paper into
 * a transparent PNG with only the ink, trimmed to the ink with a small margin.
 *
 * The paper colour is estimated from the image border (so cream paper or a
 * slightly grey phone photo works too). Pixels close to it become fully
 * transparent; darker pixels keep their colour with an alpha that ramps up
 * with contrast, so pen strokes keep smooth edges. Stamps keep their colour.
 */

const MAX_SIDE = 1600;

function luminance(r: number, g: number, b: number) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that image."));
    };
    image.src = url;
  });
}

export type CleanOptions = {
  /** 0–1: higher clears more (faint pencil may disappear). Default 0.5. */
  strength?: number;
  /** Make the ink a uniform dark blue-black (signatures) instead of keeping its colour (stamps). */
  recolor?: boolean;
};

export async function removeSignatureBackground(file: Blob, options: CleanOptions = {}): Promise<File> {
  const image = await loadImage(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Your browser can't edit images.");
  context.drawImage(image, 0, 0, width, height);
  const frame = context.getImageData(0, 0, width, height);
  const data = frame.data;

  // Paper brightness: median luminance of a 4% border, ignoring already-transparent pixels.
  const band = Math.max(2, Math.round(Math.min(width, height) * 0.04));
  const samples: number[] = [];
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (x >= band && x < width - band && y >= band && y < height - band) continue;
      const index = (y * width + x) * 4;
      if (data[index + 3] < 16) continue;
      samples.push(luminance(data[index], data[index + 1], data[index + 2]));
    }
  }
  samples.sort((a, b) => a - b);
  const paper = samples.length ? samples[Math.floor(samples.length / 2)] : 255;
  const strength = Math.min(1, Math.max(0, options.strength ?? 0.5));
  // Below `start` darker than paper: still paper (shadows, grain). Fully opaque past `start + ramp`.
  const start = 18 + strength * 30;
  const ramp = 70;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      const contrast = paper - luminance(r, g, b);
      const saturation = Math.max(r, g, b) - Math.min(r, g, b);
      // Coloured ink (blue pen, red stamp) counts even when it is not much darker than the paper.
      const ink = Math.max(contrast, saturation * 0.9 - 10);
      let alpha = ink <= start ? 0 : Math.min(1, (ink - start) / ramp);
      alpha *= data[index + 3] / 255;
      if (alpha < 0.04) {
        data[index + 3] = 0;
        continue;
      }
      if (options.recolor) {
        data[index] = 19;
        data[index + 1] = 33;
        data[index + 2] = 43;
      } else {
        // Deepen the ink a little; phone photos make it look washed out.
        const deepen = 0.75;
        data[index] = Math.round(r * deepen);
        data[index + 1] = Math.round(g * deepen);
        data[index + 2] = Math.round(b * deepen);
      }
      data[index + 3] = Math.round(alpha * 255);
      if (alpha > 0.25) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) throw new Error("No signature found in that image. Try a clearer photo on plain paper.");
  context.putImageData(frame, 0, 0);

  // Trim to the ink with a small margin.
  const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.04) + 4;
  const left = Math.max(0, minX - pad);
  const top = Math.max(0, minY - pad);
  const cropWidth = Math.min(width, maxX + pad) - left;
  const cropHeight = Math.min(height, maxY + pad) - top;
  const output = document.createElement("canvas");
  output.width = cropWidth;
  output.height = cropHeight;
  output.getContext("2d")?.drawImage(canvas, left, top, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);

  const blob = await new Promise<Blob | null>((resolve) => output.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not prepare the image.");
  return new File([blob], "signature.png", { type: "image/png" });
}
