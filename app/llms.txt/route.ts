import { headers } from "next/headers";
import { llmsResponse, llmsText } from "@/lib/llms";
import { siteForHost } from "@/lib/sites";

export const dynamic = "force-dynamic";

export async function GET() {
  const site = siteForHost(headers().get("host"));
  if (site === "app") return new Response("Not found", { status: 404 });
  return llmsResponse(await llmsText(site === "tech" ? "tech" : "studio"));
}
