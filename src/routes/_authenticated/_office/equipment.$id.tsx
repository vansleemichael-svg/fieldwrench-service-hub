import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/auth";
import { ConfirmDelete, ErrorState, Field, Loading, PageHeader, Section } from "@/components/fw/common";
import { ServiceHistory } from "@/components/fw/History";
import { PhotoGallery } from "@/components/fw/Photos";
import { Input } from "@/components/ui/input";
import { useSignedUrls } from "@/lib/media";
import { fullAddress } from "@/lib/format";
import { EquipmentEditForm } from "@/components/fw/job/EquipmentTab";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { EQUIPMENT_CATEGORY_LABEL } from "@/lib/equipmentCategories";

export const Route = createFileRoute("/_authenticated/_office/equipment/$id")({
  head: () => ({ meta: [{ title: "Equipment record — FieldWrench Pro" }, { name: "description", content: "Equipment record with category, history and photos." }, { property: "og:title", content: "Equipment record — FieldWrench Pro" }, { property: "og:description", content: "Equipment details and service history." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: EquipmentPage,
});

const FIELDS = [
  ["equipment_type", "Type"],
  ["manufacturer", "Manufacturer"],
  ["model", "Model #"],
  ["serial", "Serial #"],
  ["capacity", "Capacity / tonnage"],
  ["refrigerant", "Refrigerant"],
  ["install_date", "Install date"],
  ["warranty_expires", "Warranty expires"],
  ["status", "Status"],
  ["notes", "Notes"],
] as const;

function EquipmentPage() {
  const [editing, setEditing] = useState(false);
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const del = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("equipment").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Equipment deleted");
      qc.invalidateQueries({ queryKey: ["equipment"] });
      const custId = q.data?.locations?.customers?.id;
      if (custId) navigate({ to: "/customers/$id", params: { id: custId } });
      else navigate({ to: "/customers" });
    },
    onError: (err) => toast.error((err as Error).message),
  });
  const q = useQuery({
    queryKey: ["equipment", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("equipment").select("*, locations(*, customers(id,name))").eq("id", id).maybeSingle();
      if (error) throw error;
      const { data: photos } = await supabase.from("work_order_photos").select("*").eq("equipment_id", id).order("created_at", { ascending: false });
      return data ? { ...data, photos: photos ?? [] } : null;
    },
  });
  const plate = useSignedUrls(q.data?.data_plate_path ? [q.data.data_plate_path] : []);
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error ?? new Error("Not found")} />;
  const e = q.data;
  const save = async (k: string, v: string) => {
    const { error } = await supabase.from("equipment").update({ [k]: v || null } as never).eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success("Saved");
      qc.invalidateQueries({ queryKey: ["equipment"] });
    }
  };
  return (
    <div>
      <PageHeader
        title={e.name ?? `${e.manufacturer ?? ""} ${e.equipment_type}`.trim()}
        subtitle={<>
          <Link to="/customers/$id" params={{ id: e.locations!.customers!.id }} className="text-primary hover:underline">{e.locations!.customers!.name}</Link> · {fullAddress(e.locations!)}
        </>}
        actions={me?.can("delete_records") ? <ConfirmDelete label={`this ${e.equipment_type} unit`} busy={del.isPending} onConfirm={() => del.mutate()} /> : undefined}
      />
      <div className="grid gap-4 p-3 md:p-6 xl:grid-cols-3">
        <div className="space-y-4">
          <Section title="Details">
            <p className="mb-2 text-sm">{EQUIPMENT_CATEGORY_LABEL[e.category]}{e.category_review && <span className="ml-2 text-destructive">Review category</span>}</p>
            <Button size="sm" variant="outline" onClick={() => setEditing(!editing)}>{editing ? "Cancel" : "Edit equipment"}</Button>
            {editing && <EquipmentEditForm eq={e} onDone={() => setEditing(false)} />}
            <div className="grid grid-cols-2 gap-3">
              {FIELDS.map(([k, l]) => (
                <label key={k} className={k === "notes" ? "col-span-2" : ""}>
                  <span className="text-xs text-muted-foreground">{l}</span>
                  <Input
                    defaultValue={(e[k] as string | null) ?? ""}
                    type={k.includes("date") || k === "warranty_expires" ? "date" : "text"}
                    className={k === "model" || k === "serial" ? "mt-1 font-mono" : "mt-1"}
                    onBlur={(ev) => ev.target.value !== ((e[k] as string | null) ?? "") && save(k, ev.target.value)}
                  />
                </label>
              ))}
            </div>
          </Section>
          {e.data_plate_path && (
            <Section title="Data plate">
              {plate.data?.[e.data_plate_path] ? <img src={plate.data[e.data_plate_path]} alt="Data plate" className="w-full rounded border" /> : <Field label="">Loading…</Field>}
            </Section>
          )}
        </div>
        <div className="space-y-4 xl:col-span-2">
          <Section title="Service history"><ServiceHistory equipment={id} /></Section>
          <Section title={`Photos (${e.photos.length})`}><PhotoGallery photos={e.photos} /></Section>
        </div>
      </div>
    </div>
  );
}
