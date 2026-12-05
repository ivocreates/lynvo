import "server-only";

import { getEnv } from "@/lib/db/cloudflare";
import { getAppUrl } from "@/lib/env";
import { signPrintPath } from "@/lib/print-access";

/**
 * Renders a print page (/admin/print/...) to an A4 PDF with Cloudflare
 * Browser Rendering (`[browser]` binding). Free plan: 10 browser minutes a day
 * (each PDF takes a few seconds). Returns null when the binding is missing,
 * the daily allowance is used up, or rendering fails: callers then send the
 * email with a link instead of an attachment.
 */
export async function renderPdf(printPath: string): Promise<Uint8Array | null> {
  let browserBinding: unknown;
  try {
    browserBinding = (getEnv() as unknown as { BROWSER?: unknown }).BROWSER;
  } catch {
    return null;
  }
  if (!browserBinding) return null;

  const url = `${getAppUrl()}${printPath}${printPath.includes("?") ? "&" : "?"}rt=${encodeURIComponent(await signPrintPath(printPath.split("?")[0]))}`;
  type Browser = { newPage: () => Promise<any>; close: () => Promise<void> };
  let browser: Browser | null = null;
  try {
    const puppeteer = (await import("@cloudflare/puppeteer")).default;
    browser = (await puppeteer.launch(browserBinding as never)) as unknown as Browser;
    const page = await (browser as Browser).newPage();
    await page.setViewport({ width: 1240, height: 1754 });
    const response = await page.goto(url, { waitUntil: "networkidle0", timeout: 30_000 });
    if (!response || !response.ok()) throw new Error(`print page returned ${response?.status()}`);
    await page.emulateMediaType("print");
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    return pdf instanceof Uint8Array ? pdf : new Uint8Array(pdf);
  } catch (error) {
    console.warn(`[pdf] could not render ${printPath}:`, error instanceof Error ? error.message : error);
    return null;
  } finally {
    if (browser) await (browser as Browser).close().catch(() => undefined);
  }
}
