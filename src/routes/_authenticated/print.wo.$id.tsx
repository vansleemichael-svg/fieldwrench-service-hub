import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { woDetailQuery, woPaymentsQuery } from "@/lib/data";
import { useEmployees } from "@/lib/data";
import { useSettings } from "@/lib/auth";
import { useLookups } from "@/lib/lookups";
import { equipmentLine, jobNo } from "@/lib/pricing";
import { fmtDate, fmtDateTime, fmtMoney, fmtTime, fullAddress, lineTotals } from "@/lib/format";
import { useSignedUrls } from "@/lib/media";
import { ErrorState, Loading } from "@/components/fw/common";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/print/wo/$id")({
  head: () => ({ meta: [{ title: "Print work order — FieldWrench Pro" }, { name: "description", content: "Printable FieldWrench Pro work order and completion record." }, { property: "og:title", content: "Print work order — FieldWrench Pro" }, { property: "og:description", content: "Printable work order and completion record." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: PrintWo,
});

function PrintWo() {
  const { id } = Route.useParams();
  const q = useQuery(woDetailQuery(id));
  const payments = useQuery(woPaymentsQuery(id));
  const { data: s } = useSettings();
  const { data: lk } = useLookups();
  const { data: emps } = useEmployees();
  const sig = useSignedUrls(q.data?.signature_path ? [q.data.signature_path] : []);
  if (q.isLoading || payments.isLoading) return <Loading />;
  if (payments.error) return <ErrorState error={payments.error} retry={payments.refetch} />;
  if (!q.data) return <ErrorState error={q.error ?? new Error("Work order not found")} />;
  const wo = q.data;
  const c = wo.customers!;
  const lines = wo.work_order_line_items.filter((l) => !l.do_not_print);
  const t = lineTotals(lines, Number(s?.tax_rate ?? 0));
  const paid = (payments.data ?? []).reduce((a, p) => a + Number(p.amount), 0);
  const name = (eid: string) => emps?.find((e) => e.id === eid)?.full_name ?? "";
  const eqs = wo.work_order_equipment.map((e) => e.equipment).filter(Boolean) as NonNullable<(typeof wo.work_order_equipment)[number]["equipment"]>[];
  const checklist = (Array.isArray(wo.checklist) ? wo.checklist : []) as { label: string; done: boolean }[];
  const title = wo.doc_type === "invoice" ? "INVOICE" : wo.doc_type === "proposal" ? "PROPOSAL" : "WORK ORDER";
  return (
    <div className="mx-auto max-w-[850px] bg-background p-8 text-sm print:p-0">
      <div className="mb-4 flex justify-end print:hidden"><Button onClick={() => window.print()}><Printer /> Print / Save as PDF</Button></div>
      <header className="flex items-start justify-between border-b-2 border-foreground pb-3">
        <div><p className="font-display text-xl font-bold">{s?.company_name}</p><p className="text-xs">{s?.company_address}</p><p className="text-xs">{s?.company_phone} · {s?.company_email}</p></div>
        <div className="text-right"><p className="font-display text-2xl font-bold">{title}</p><p className="font-mono">{jobNo(c.customer_number, wo.job_number)}</p><p className="text-xs">Date {fmtDate(wo.scheduled_date ?? wo.created_at)}</p>{wo.po_number && <p className="text-xs">PO {wo.po_number}</p>}</div>
      </header>
      <section className="mt-4 grid grid-cols-2 gap-6">
        <div><p className="text-xs font-semibold uppercase">Bill to</p><p>{c.name}</p><p>{c.billing_address}</p>{c.address2 && <p>{c.address2}</p>}<p>{[c.billing_city, c.billing_state, c.billing_zip].filter(Boolean).join(" ")}</p></div>
        <div><p className="text-xs font-semibold uppercase">Service location</p><p>{wo.locations?.label}</p><p>{wo.locations && fullAddress(wo.locations)}</p></div>
      </section>
      <section className="mt-4 grid grid-cols-4 gap-2 border-y py-2 text-xs">
        <p><b>Status:</b> {lk?.statusCodes.find((x) => x.id === wo.status_code_id)?.label ?? wo.status}</p>
        <p><b>Summary:</b> {lk?.summaries.find((x) => x.id === wo.summary_id)?.name ?? "—"}</p>
        <p><b>Time:</b> {fmtTime(wo.actual_start ?? wo.scheduled_start)}–{fmtTime(wo.actual_end ?? wo.scheduled_end)}</p>
        <p><b>Techs:</b> {wo.work_order_assignments.map((a) => name(a.employee_id)).join(", ")}</p>
      </section>
      <section className="mt-3"><p className="text-xs font-semibold uppercase">Work description</p><p className="whitespace-pre-wrap font-mono text-xs">{wo.description}</p>
        {eqs.map((e) => <p key={e.id} className="font-mono text-xs">{equipmentLine(e)}</p>)}
        {wo.completion_notes && <p className="mt-1 whitespace-pre-wrap">{wo.completion_notes}</p>}
      </section>
      <table className="mt-4 w-full border-collapse text-xs">
        <thead><tr className="border-b-2 border-foreground text-left"><th className="py-1">Description</th><th className="text-right">Qty</th><th className="text-right">Price</th><th className="text-right">Amount</th></tr></thead>
        <tbody>{lines.map((l) => <tr key={l.id} className="border-b"><td className="py-1">{l.description}{l.serial_number && <span className="block text-[10px]">M: {l.model_number} S: {l.serial_number}</span>}</td><td className="text-right">{Number(l.qty)}</td><td className="text-right">{fmtMoney(l.unit_price)}</td><td className="text-right">{fmtMoney(Number(l.qty) * Number(l.unit_price))}</td></tr>)}</tbody>
      </table>
      <dl className="ml-auto mt-2 w-56 text-xs">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{fmtMoney(t.subtotal)}</dd></div>
        <div className="flex justify-between"><dt>Tax</dt><dd>{fmtMoney(t.tax)}</dd></div>
        <div className="flex justify-between border-t font-bold"><dt>Total</dt><dd>{fmtMoney(t.total)}</dd></div>
        <div className="flex justify-between"><dt>Paid</dt><dd>{fmtMoney(paid)}</dd></div>
        <div className="flex justify-between font-bold"><dt>Balance</dt><dd>{fmtMoney(Math.max(0, t.total - paid))}</dd></div>
      </dl>
      {checklist.length > 0 && <section className="mt-3 text-xs"><p className="font-semibold uppercase">Checklist</p><ul className="grid grid-cols-2">{checklist.map((x, i) => <li key={i}>{x.done ? "☑" : "☐"} {x.label}</li>)}</ul></section>}
      <section className="mt-6 grid grid-cols-2 gap-6 text-xs">
        <div>{wo.signature_path && sig.data?.[wo.signature_path] ? <img src={sig.data[wo.signature_path]} alt="Signature" className="h-16" /> : <div className="h-16" />}<p className="border-t">{wo.signature_path ? `Customer signature — ${wo.signed_by ?? ""}` : "No signature"} {wo.signature_path && wo.signed_at && fmtDateTime(wo.signed_at)}</p></div>
        <div className="self-end"><p className="border-t">Thank you for your business.</p></div>
      </section>
    </div>
  );
}
