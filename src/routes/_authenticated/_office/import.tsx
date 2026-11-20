import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/lib/auth";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PageHeader, Section } from "@/components/fw/common";
import { CsvImporter } from "@/components/fw/CsvImporter";
import { IMPORT_SPECS } from "@/lib/importers";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_office/import")({
  beforeLoad: requirePermission("import_data"),
  head: () => ({ meta: [{ title: "Data import — FieldWrench Pro" }, { name: "description", content: "Import CSV data exported from Wintac." }, { property: "og:title", content: "Data import — FieldWrench Pro" }, { property: "og:description", content: "CSV import center." }] }),
  component: ImportCenter,
});

function ImportCenter() {
  const [key, setKey] = useState(IMPORT_SPECS[0]!.key);
  const qc = useQueryClient();
  const spec = IMPORT_SPECS.find((s) => s.key === key)!;
  return (
    <div>
      <PageHeader title="Data import center" subtitle="Load CSV exports from Wintac or spreadsheets. Import in order: customers → sites → equipment → items → task groups → employees → work orders → work order items → payments." />
      <div className="grid gap-4 p-3 md:p-6 lg:grid-cols-4">
        <nav className="space-y-1" aria-label="Import type">
          {IMPORT_SPECS.map((s, i) => (
            <button key={s.key} onClick={() => setKey(s.key)} className={cn("flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm", key === s.key ? "bg-foreground text-background" : "hover:bg-muted")}>
              <span className="tabular font-mono text-xs opacity-60">{i + 1}</span>{s.label}
            </button>
          ))}
        </nav>
        <Section title={spec.label} className="lg:col-span-3">
          <p className="mb-4 text-sm text-muted-foreground">{spec.hint}</p>
          <CsvImporter key={spec.key} fields={spec.fields} validate={spec.validate} commit={spec.commit} onDone={() => qc.invalidateQueries()} />
        </Section>
      </div>
    </div>
  );
}
