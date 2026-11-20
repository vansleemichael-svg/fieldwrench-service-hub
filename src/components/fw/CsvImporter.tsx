import { useState } from "react";
import Papa from "papaparse";
import { Download, FileUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ImportField {
  key: string;
  label: string;
  required?: boolean;
  aliases?: string[];
}
export interface RowError {
  row: number;
  message: string;
}

/**
 * Generic CSV import: upload → map columns → validate preview → import.
 * `validate` turns a mapped record into a db row or throws a readable error.
 * `commit` writes valid rows (chunked by caller if needed) and returns per-row errors.
 */
export function CsvImporter<T>({
  fields,
  validate,
  commit,
  onDone,
}: {
  fields: ImportField[];
  validate: (rec: Record<string, string>) => T;
  commit: (rows: { row: number; value: T }[]) => Promise<RowError[]>;
  onDone?: () => void;
}) {
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [map, setMap] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: number; errors: RowError[] } | null>(null);
  const [fileName, setFileName] = useState("");

  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  function onFile(f: File) {
    setFileName(f.name);
    setResult(null);
    Papa.parse<Record<string, string>>(f, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => {
        const hs = res.meta.fields ?? [];
        setHeaders(hs);
        setRows(res.data);
        const auto: Record<string, string> = {};
        fields.forEach((fd) => {
          const cands = [fd.key, fd.label, ...(fd.aliases ?? [])].map(norm);
          const h = hs.find((x) => cands.includes(norm(x)));
          if (h) auto[fd.key] = h;
        });
        setMap(auto);
      },
      error: (e) => toast.error(e.message),
    });
  }

  const mapped = rows.map((r) => Object.fromEntries(fields.map((f) => { const h = map[f.key]; return [f.key, (h ? r[h] ?? "" : "").trim()]; })) as Record<string, string>);
  const checked = mapped.map((rec, i) => {
    try {
      return { row: i + 2, value: validate(rec), error: null as string | null };
    } catch (e) {
      return { row: i + 2, value: null, error: (e as Error).message };
    }
  });
  const valid = checked.filter((c) => !c.error);
  const invalid = checked.filter((c) => c.error);
  const missingRequired = fields.filter((f) => f.required && !map[f.key]);

  async function run() {
    setBusy(true);
    try {
      const errs = await commit(valid.map((v) => ({ row: v.row, value: v.value as T })));
      const all = [...invalid.map((x) => ({ row: x.row, message: x.error! })), ...errs];
      setResult({ ok: valid.length - errs.length, errors: all });
      toast.success(`Imported ${valid.length - errs.length} rows`);
      onDone?.();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function downloadErrors() {
    if (!result) return;
    const csv = Papa.unparse(result.errors.map((e) => ({ row: e.row, error: e.message, ...rows[e.row - 2] })));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "import-errors.csv";
    a.click();
  }
  function downloadTemplate() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([fields.map((f) => f.label).join(",") + "\n"], { type: "text/csv" }));
    a.download = "template.csv";
    a.click();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm font-medium hover:bg-muted">
          <FileUp className="h-4 w-4" /> {fileName || "Choose CSV file"}
          <input type="file" accept=".csv,text/csv" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        </label>
        <Button variant="ghost" size="sm" onClick={downloadTemplate}><Download /> Template</Button>
        {rows.length > 0 && <span className="text-sm text-muted-foreground">{rows.length} rows · {headers.length} columns</span>}
      </div>

      {headers.length > 0 && (
        <>
          <div>
            <h3 className="mb-2 text-sm font-semibold">1. Map columns</h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((f) => (
                <label key={f.key} className="flex items-center gap-2 text-sm">
                  <span className="w-36 shrink-0 truncate">{f.label}{f.required && <span className="text-destructive">*</span>}</span>
                  <select value={map[f.key] ?? ""} onChange={(e) => setMap({ ...map, [f.key]: e.target.value })} className={cn("h-8 flex-1 rounded-md border bg-background px-2", f.required && !map[f.key] && "border-destructive")}>
                    <option value="">— skip —</option>
                    {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">2. Preview <span className="font-normal text-muted-foreground">— {valid.length} valid, {invalid.length} with errors</span></h3>
            <div className="max-h-80 overflow-auto rounded-md border">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-surface"><tr><th className="px-2 py-1.5 text-left">Row</th>{fields.map((f) => <th key={f.key} className="px-2 py-1.5 text-left font-medium">{f.label}</th>)}<th className="px-2 py-1.5 text-left">Issue</th></tr></thead>
                <tbody>
                  {checked.slice(0, 100).map((c, i) => (
                    <tr key={i} className={cn("border-t", c.error && "bg-destructive/5")}>
                      <td className="px-2 py-1 text-muted-foreground">{c.row}</td>
                      {fields.map((f) => <td key={f.key} className="max-w-40 truncate px-2 py-1">{mapped[i]?.[f.key]}</td>)}
                      <td className="px-2 py-1 text-destructive">{c.error}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > 100 && <p className="mt-1 text-xs text-muted-foreground">Showing first 100 rows.</p>}
          </div>
          <div className="flex items-center gap-3">
            <Button onClick={run} disabled={busy || !valid.length || missingRequired.length > 0}>{busy ? "Importing…" : `3. Import ${valid.length} rows`}</Button>
            {missingRequired.length > 0 && <span className="text-sm text-destructive">Map required: {missingRequired.map((f) => f.label).join(", ")}</span>}
          </div>
        </>
      )}
      {result && (
        <div className="rounded-md border bg-card p-4 text-sm">
          <p><span className="font-semibold">{result.ok}</span> imported · <span className="font-semibold">{result.errors.length}</span> errors</p>
          {result.errors.length > 0 && (
            <>
              <ul className="mt-2 max-h-40 overflow-auto text-xs text-destructive">{result.errors.slice(0, 50).map((e, i) => <li key={i}>Row {e.row}: {e.message}</li>)}</ul>
              <Button variant="outline" size="sm" className="mt-2" onClick={downloadErrors}><Download /> Download error report</Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Insert rows in chunks; on chunk failure retry row-by-row to pinpoint errors. */
export async function chunkedInsert<T>(rows: { row: number; value: T }[], insert: (vals: T[]) => Promise<{ error: { message: string } | null }>): Promise<RowError[]> {
  const errors: RowError[] = [];
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const { error } = await insert(chunk.map((c) => c.value));
    if (error) {
      for (const c of chunk) {
        const r = await insert([c.value]);
        if (r.error) errors.push({ row: c.row, message: r.error.message });
      }
    }
  }
  return errors;
}
