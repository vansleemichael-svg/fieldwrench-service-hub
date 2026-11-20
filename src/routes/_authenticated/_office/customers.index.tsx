import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { DemoTag, EmptyState, ErrorState, Loading, PageHeader } from "@/components/fw/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMe } from "@/lib/auth";

export const Route = createFileRoute("/_authenticated/_office/customers/")({
  head: () => ({ meta: [{ title: "Customers — FieldWrench Pro" }, { name: "description", content: "Customer directory." }, { property: "og:title", content: "Customers — FieldWrench Pro" }, { property: "og:description", content: "Customer directory." }] }),
  component: Customers,
});

function Customers() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const list = useQuery({
    queryKey: ["customers", q],
    placeholderData: (p) => p,
    queryFn: async () => {
      let qb = supabase.from("customers").select("id,name,company,kind,phone,email,tags,is_demo,locations(id)").order("name").limit(200);
      if (q.trim()) qb = qb.or(`name.ilike.%${q}%,company.ilike.%${q}%,phone.ilike.%${q}%,email.ilike.%${q}%`);
      const { data, error } = await qb;
      if (error) throw error;
      return data;
    },
  });
  return (
    <div>
      <PageHeader title="Customers" actions={<Button onClick={() => setOpen(true)}><Plus /> New customer</Button>} />
      <div className="border-b bg-card px-4 py-3 md:px-6">
        <div className="relative w-full md:w-80">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, company, phone, email" className="h-11 pl-8 md:h-8" />
        </div>
      </div>
      {list.isLoading ? <Loading /> : list.error ? <ErrorState error={list.error} /> : !list.data?.length ? <div className="p-6"><EmptyState title="No customers" /></div> : (
        <table className="compact-table rows-link w-full text-sm">
          <thead className="bg-surface text-left text-xs text-muted-foreground"><tr><th className="py-2 pl-3 font-medium md:pl-6">Name</th><th className="py-2 font-medium">Phone</th><th className="hidden py-2 font-medium sm:table-cell">Type</th><th className="hidden py-2 font-medium md:table-cell">Email</th><th className="hidden py-2 font-medium sm:table-cell">Locations</th><th className="hidden py-2 pr-3 font-medium md:table-cell md:pr-6">Tags</th></tr></thead>
          <tbody>
            {list.data.map((c) => (
              <tr key={c.id} onClick={() => navigate({ to: "/customers/$id", params: { id: c.id } })}>
                <td className="w-full max-w-0 py-2 pl-3 md:max-w-none md:pl-6"><span className="block truncate"><span className="font-medium">{c.name}</span> {c.company && <span className="text-muted-foreground">· {c.company}</span>} {c.is_demo && <DemoTag />}</span></td>
                <td className="tabular whitespace-nowrap py-2">{c.phone}</td>
                <td className="hidden py-2 capitalize sm:table-cell">{c.kind}</td>
                <td className="hidden py-2 md:table-cell">{c.email}</td>
                <td className="hidden tabular py-2 sm:table-cell">{c.locations.length}</td>
                <td className="hidden py-2 pr-3 md:table-cell md:pr-6">{c.tags.map((t) => <span key={t} className="mr-1 rounded bg-muted px-1.5 py-0.5 text-xs">{t}</span>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <NewCustomerDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}

const schema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  kind: z.enum(["residential", "commercial"]),
  company: z.string().max(200).optional(),
  phone: z.string().max(40).optional(),
  email: z.string().email("Invalid email").optional().or(z.literal("")),
  address: z.string().trim().min(1, "Service address is required"),
  city: z.string().optional(),
  state: z.string().optional(),
  zip: z.string().optional(),
});

function NewCustomerDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const m = useMutation({
    mutationFn: async (fd: FormData) => {
      const v = schema.parse(Object.fromEntries([...fd.entries()].map(([k, x]) => [k, String(x).trim() || undefined])));
      const { data, error } = await supabase.from("customers").insert({ name: v.name, kind: v.kind, company: v.company ?? null, phone: v.phone ?? null, email: v.email || null, billing_address: v.address, billing_city: v.city ?? null, billing_state: v.state ?? null, billing_zip: v.zip ?? null, created_by: me?.userId ?? null }).select("id").single();
      if (error) throw error;
      await supabase.from("locations").insert({ customer_id: data.id, label: "Primary", address: v.address, city: v.city ?? null, state: v.state ?? null, zip: v.zip ?? null });
      return data.id;
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ["customers"] });
      onOpenChange(false);
      toast.success("Customer created");
      navigate({ to: "/customers/$id", params: { id } });
    },
    onError: (e) => toast.error(e instanceof z.ZodError ? e.issues[0]?.message ?? "Invalid input" : (e as Error).message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>New customer</DialogTitle></DialogHeader>
        <form id="nc" className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); m.mutate(new FormData(e.currentTarget)); }}>
          <div className="col-span-2 space-y-1"><Label htmlFor="nc-name">Name</Label><Input id="nc-name" name="name" required /></div>
          <div className="space-y-1"><Label htmlFor="nc-kind">Type</Label><select id="nc-kind" name="kind" className="h-9 w-full rounded-md border bg-background px-2 text-sm"><option value="residential">Residential</option><option value="commercial">Commercial</option></select></div>
          <div className="space-y-1"><Label htmlFor="nc-co">Company</Label><Input id="nc-co" name="company" /></div>
          <div className="space-y-1"><Label htmlFor="nc-ph">Phone</Label><Input id="nc-ph" name="phone" type="tel" /></div>
          <div className="space-y-1"><Label htmlFor="nc-em">Email</Label><Input id="nc-em" name="email" type="email" /></div>
          <div className="col-span-2 space-y-1"><Label htmlFor="nc-ad">Service address</Label><Input id="nc-ad" name="address" required /></div>
          <div className="space-y-1"><Label htmlFor="nc-ci">City</Label><Input id="nc-ci" name="city" /></div>
          <div className="grid grid-cols-2 gap-2"><div className="space-y-1"><Label htmlFor="nc-st">State</Label><Input id="nc-st" name="state" /></div><div className="space-y-1"><Label htmlFor="nc-zp">ZIP</Label><Input id="nc-zp" name="zip" /></div></div>
        </form>
        <DialogFooter><Button type="submit" form="nc" disabled={m.isPending}>Create</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
