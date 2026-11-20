import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildSummarySource, hashSource, sanitizeSummary, SUMMARY_INSTRUCTIONS } from "./woSummary";

const LOOP_GUARD_MS = 60_000; // automatic refresh: at most one AI attempt per job per minute
const FORCE_GUARD_MS = 15_000; // manual regenerate cooldown

export const refreshWoSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; force?: boolean }) => {
    if (typeof d?.id !== "string" || !/^[0-9a-f-]{36}$/i.test(d.id)) throw new Error("Invalid id");
    return { id: d.id, force: !!d.force };
  })
  .handler(async ({ data, context }) => {
    // RLS read: caller must be able to see this work order.
    const { data: wo, error } = await context.supabase
      .from("work_orders")
      .select("id,title,description,tech_instructions,doc_type,ai_summary,ai_summary_source_hash,ai_summary_manual,ai_summary_attempted_at,customers(notes),job_groups(name),work_order_equipment(equipment(category,name,equipment_type,manufacturer,model)),work_order_line_items(description)")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !wo) return { status: "not_found" as const };
    if (data.force) {
      const { data: staff } = await context.supabase.rpc("is_staff", { _user_id: context.userId });
      if (!staff) return { status: "forbidden" as const };
    }
    const source = buildSummarySource({
      title: wo.title, description: wo.description, tech_instructions: wo.tech_instructions, doc_type: wo.doc_type,
      customer_notes: wo.customers?.notes, job_group: wo.job_groups?.name,
      equipment: (wo.work_order_equipment ?? []).map((x) => x.equipment).filter((e): e is NonNullable<typeof e> => !!e),
      line_items: (wo.work_order_line_items ?? []).map((l) => l.description),
    });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date();
    if (!source) {
      if (wo.ai_summary && !wo.ai_summary_manual) await supabaseAdmin.from("work_orders").update({ ai_summary: null, ai_summary_source_hash: null, ai_summary_updated_at: now.toISOString() }).eq("id", wo.id);
      return { status: "too_little" as const };
    }
    const hash = await hashSource(source);
    if (!data.force && hash === wo.ai_summary_source_hash) return { status: "unchanged" as const };
    const last = wo.ai_summary_attempted_at ? new Date(wo.ai_summary_attempted_at).getTime() : 0;
    if (now.getTime() - last < (data.force ? FORCE_GUARD_MS : LOOP_GUARD_MS)) return { status: "throttled" as const };
    await supabaseAdmin.from("work_orders").update({ ai_summary_attempted_at: now.toISOString() }).eq("id", wo.id);
    let summary: string | null = null;
    try {
      const { generateResponse } = await import("@lovable.dev/ai-gateway");
      const r = await generateResponse({ model: "openai/gpt-6-astra", instructions: SUMMARY_INSTRUCTIONS, input: source });
      const text = (r.output ?? []).flatMap((o) => (o.type === "message" ? o.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join(" ");
      summary = sanitizeSummary(text);
    } catch (e) {
      console.error("ai summary failed", e);
      return { status: "failed" as const };
    }
    await supabaseAdmin.from("work_orders").update({ ai_summary: summary, ai_summary_source_hash: hash, ai_summary_manual: false, ai_summary_updated_at: new Date().toISOString() }).eq("id", wo.id);
    return { status: "ok" as const, summary };
  });
