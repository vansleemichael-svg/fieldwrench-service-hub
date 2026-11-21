import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { MapPin, Phone, Plus, Mail, Pencil, Trash2 } from "lucide-react";
import { useMe } from "@/lib/auth";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ConfirmDelete, DemoTag, ErrorState, Field, Loading, PageHeader, Section, StatusBadge } from "@/components/fw/common";
import { EquipmentPanel } from "@/components/fw/Equipment";
import { ServiceHistory } from "@/components/fw/History";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtDate, fullAddress } from "@/lib/format";
import { cn } from "@/lib/utils";
import { customerDetailQuery } from "@/lib/data";
import { NewWorkOrderButton } from "@/components/fw/NewWorkOrderButton";

export const Route = createFileRoute("/_authenticated/_office/customers/$id")({
  loader: async ({ context, params }) => { await context.queryClient.ensureQueryData(customerDetailQuery(params.id)); },
  errorComponent: ({ error }) => <ErrorState error={error} />,
  notFoundComponent: () => <ErrorState error={new Error("Customer not found")} />,
  head: () => ({ meta: [{ title: "Customer — FieldWrench Pro" }, { name: "description", content: "Customer, locations, equipment and history." }, { property: "og:title", content: "Customer — FieldWrench Pro" }, { property: "og:description", content: "Customer details." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: CustomerPage,
});

function CustomerPage() {
  const { id } = Route.useParams();
  const [locId, setLocId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Loc | null>(null);
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const delCustomer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("customers").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Customer deleted");
      qc.invalidateQueries({ queryKey: ["customers"] });
      navigate({ to: "/customers" });
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const q = useSuspenseQuery(customerDetailQuery(id));
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error ?? new Error("Customer not found")} />;
  const c = q.data;
  const loc = c.locations.find((l) => l.id === locId) ?? c.locations[0];
  const removeLoc = async (l: Loc) => {
    if (!confirm(`Delete service address "${l.label ?? l.address}"?`)) return;
    const { error } = await supabase.from("locations").delete().eq("id", l.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Address deleted");
    if (locId === l.id) setLocId(null);
    qc.invalidateQueries({ queryKey: ["customer", id] });
  };
  const wos = [...c.work_orders].sort((a, b) => (b.scheduled_date ?? "9999").localeCompare(a.scheduled_date ?? "9999"));

  return (
    <div>
      <PageHeader
        title={c.name}
        subtitle={<span className="flex items-center gap-2 capitalize">{c.kind}{c.company && ` · ${c.company}`} {c.is_demo && <DemoTag />}</span>}
        actionsClassName="w-full md:w-auto"
        actions={<span className="flex flex-wrap items-center gap-2"><NewWorkOrderButton customer={c.id} />{me?.can("delete_records") && c.work_orders.length === 0 && <ConfirmDelete label={`customer ${c.name}`} busy={delCustomer.isPending} onConfirm={() => delCustomer.mutate()} />}</span>}
      />
      <div className="grid min-w-0 grid-cols-1 gap-4 p-3 md:p-6 xl:grid-cols-3">
        <div className="min-w-0 space-y-4">
          <Section title="Contact">
            <dl className="grid grid-cols-1 gap-3 break-words sm:grid-cols-2">
              <Field label="Phone">{c.phone && <a className="inline-flex items-center gap-1" href={`tel:${c.phone}`}><Phone className="h-3 w-3" />{c.phone}</a>}</Field>
              <Field label="Alt phone">{c.alt_phone}</Field>
              <Field label="Email">{c.email && <a className="inline-flex items-center gap-1" href={`mailto:${c.email}`}><Mail className="h-3 w-3" />{c.email}</a>}</Field>
              <Field label="Billing address">{[c.billing_address, c.billing_city, c.billing_state, c.billing_zip].filter(Boolean).join(", ")}</Field>
              <div className="sm:col-span-2"><Field label="Notes">{c.notes}</Field></div>
            </dl>
          </Section>
          <Section title={`Service addresses (${c.locations.length})`} actions={<Button size="sm" variant="ghost" onClick={() => setAdding(true)}><Plus /> Add</Button>}>
            <ul className="space-y-2">
              {c.locations.map((l) => (
                <li key={l.id} className={cn("min-w-0 rounded-md border text-sm", loc?.id === l.id && "border-primary ring-1 ring-primary")}>
                  <button onClick={() => setLocId(l.id)} aria-pressed={loc?.id === l.id} className="block w-full min-w-0 p-3 text-left">
                    <p className="truncate font-medium">{l.label ?? "Location"}</p>
                    <p className="flex min-w-0 items-start gap-1 break-words text-muted-foreground"><MapPin className="mt-0.5 h-3 w-3 shrink-0" /><span className="min-w-0">{fullAddress(l)}</span></p>
                  </button>
                  <div className="flex flex-wrap justify-end gap-1 border-t px-2 py-1">
                    <NewWorkOrderButton customer={c.id} location={l.id} here className="text-xs" />
                    <Button type="button" size="sm" variant="ghost" className="h-11 md:h-8" onClick={() => setEditing(l)} aria-label={`Edit ${l.label ?? l.address}`}><Pencil /> Edit</Button>
                    {me?.can("delete_records") && <Button type="button" size="sm" variant="ghost" className="h-11 text-destructive md:h-8" onClick={() => removeLoc(l)} aria-label={`Delete ${l.label ?? l.address}`}><Trash2 /> Delete</Button>}
                  </div>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Work orders">
            <ul className="-my-1 divide-y">
              {wos.map((w) => (
                <li key={w.id}><Link to="/work-orders/$id" params={{ id: w.id }} className="block min-w-0 py-2 text-sm hover:bg-muted/50">
                  <span className="flex items-center gap-2"><span className="font-mono text-xs">{w.number}</span><span className="text-xs text-muted-foreground">{fmtDate(w.scheduled_date)}</span><span className="ml-auto shrink-0"><StatusBadge status={w.status} /></span></span>
                  <span className="mt-0.5 line-clamp-2 break-words text-muted-foreground">{w.description || "No description"}</span>
                </Link></li>
              ))}
              {wos.length === 0 && <li className="py-2 text-sm text-muted-foreground">None yet.</li>}
            </ul>
          </Section>
        </div>
        {loc ? (
          <div className="min-w-0 space-y-4 xl:col-span-2">
            <Section title={`${loc.label ?? "Location"} — ${loc.address}`}>
              <dl className="grid gap-3 break-words sm:grid-cols-3">
                <Field label="Access / gate notes">{loc.access_notes}</Field>
                <Field label="Pets">{loc.pets}</Field>
                <Field label="Directions">{loc.directions}</Field>
              </dl>
            </Section>
            <Section title="Equipment at this address" actions={<Link to="/sites/$id" params={{ id: loc.id }} className="text-xs font-medium text-primary hover:underline">Work history →</Link>}><EquipmentPanel locationId={loc.id} linkable /></Section>
            <Section title="Service & maintenance history"><ServiceHistory location={loc.id} /></Section>
          </div>
        ) : (
          <div className="xl:col-span-2"><Section title="No locations">Add a service address to record equipment and work.</Section></div>
        )}
      </div>
      <AddLocationDialog open={adding} onOpenChange={setAdding} customerId={c.id} />
      {editing && <AddLocationDialog key={editing.id} open onOpenChange={(o) => !o && setEditing(null)} customerId={c.id} initial={editing} />}
    </div>
  );
}

type Loc = { id: string; label: string | null; address: string; city: string | null; state: string | null; zip: string | null; access_notes: string | null; pets: string | null; directions: string | null };
function AddLocationDialog({ open, onOpenChange, customerId, initial }: { open: boolean; onOpenChange: (o: boolean) => void; customerId: string; initial?: Loc }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: async (fd: FormData) => {
      const g = (k: string) => String(fd.get(k) ?? "").trim() || null;
      const address = g("address");
      if (!address) throw new Error("Address is required");
      const row = { label: g("label"), address, city: g("city"), state: g("state"), zip: g("zip"), access_notes: g("access_notes"), pets: g("pets"), directions: g("directions") };
      const { error } = initial ? await supabase.from("locations").update(row).eq("id", initial.id) : await supabase.from("locations").insert({ customer_id: customerId, ...row });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["customer", customerId] });
      onOpenChange(false);
      toast.success(initial ? "Address updated" : "Location added");
    },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{initial ? "Edit service address" : "Add service address"}</DialogTitle></DialogHeader>
        <form id="al" className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(new FormData(e.currentTarget)); }}>
          {([["label", "Label (e.g. Rental, Warehouse)"], ["address", "Street address"], ["city", "City"], ["state", "State"], ["zip", "ZIP"], ["pets", "Pets"], ["access_notes", "Gate / access notes"], ["directions", "Directions"]] as const).map(([n, l]) => (
            <div key={n} className={cn("space-y-1", (["address", "access_notes", "directions", "label"] as string[]).includes(n) && "sm:col-span-2")}><Label htmlFor={`al-${n}`}>{l}</Label><Input id={`al-${n}`} name={n} required={n === "address"} defaultValue={initial?.[n] ?? ""} /></div>
          ))}
        </form>
        <DialogFooter><Button type="submit" form="al" disabled={m.isPending}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
