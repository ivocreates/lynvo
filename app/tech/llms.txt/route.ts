import { llmsResponse, llmsText } from "@/lib/llms";

// lynvo.tech/llms.txt is rewritten here by middleware.ts.
export const dynamic = "force-dynamic";

export async function GET() {
  return llmsResponse(await llmsText("tech"));
}
