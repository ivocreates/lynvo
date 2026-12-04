import { requirePermission } from "@/lib/auth";
import { aiConfigured, aiProviderLabel } from "@/lib/ai";
import CrmNav from "@/components/admin/crm-nav";
import AiAssistant from "@/components/crm/ai-assistant";

export const metadata = { title: "AI assistant" };

export default async function AssistantPage() {
  await requirePermission("crm");
  return (
    <div className="mx-auto max-w-3xl">
      <p className="section-stamp">MARKETING & RESEARCH</p>
      <h1 className="mt-2 font-display text-2xl font-semibold text-ink-900">AI assistant</h1>
      <p className="mt-1 text-sm text-text-primary/70">Turn messy research and call notes into clean CRM records. Nothing is saved until you check it and tap save. Powered by {aiProviderLabel()}.</p>
      <div className="mt-4">
        <CrmNav active="assistant" fab={false} />
      </div>
      <AiAssistant configured={aiConfigured()} />
    </div>
  );
}
