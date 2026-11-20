import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Search } from "lucide-react";
import { relativeTime } from "@/lib/platformActivity";
import { CompanyAvatar, CompanyMenu, CompanyStatus, Card, Empty, NewCompanyDialog, PageTitle, SkeletonRows, useCompanies, type Company } from "@/components/platform/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/platform/companies/")({
  head: () => ({ meta: [{ title: "Companies — FieldWrench Pro console" }, { name: "description", content: "Every company workspace on FieldWrench Pro." }, { property: "og:title", content: "Companies — FieldWrench Pro console" }, { property: "og:description", content: "Every company workspace on FieldWrench Pro." }] }),
  component: Companies,
});

type SortKey = "name" | "status" | "plan" | "user_count" | "wo_count" | "last_activity";
const COLS: { key: SortKey; label: string; cls?: string }[] = [
  { key: "name", label: "Company" }, { key: "status", label: "Status" }, { key: "plan", label: "Plan" },
  { key: "user_count", label: "Users", cls: "text-right" }, { key: "wo_count", label: "Jobs", cls: "text-right" }, { key: "last_activity", label: "Last active" },
];

function Companies() {
  const q = useCompanies();
  const navigate = useNavigate();
  const [term, setTerm] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "last_activity", asc: false });
  const [creating, setCreating] = useState(false);
  const rows = useMemo(() => {
    const t = term.trim().toLowerCase();
    const list = (q.data ?? []).filter((c) => !t || c.name.toLowerCase().includes(t) || (c.slug ?? "").includes(t));
    return [...list].sort((a, b) => {
      const av = a[sort.key] ?? "", bv = b[sort.key] ?? "";
      const r = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
      return sort.asc ? r : -r;
    });
  }, [q.data, term, sort]);
  const open = (c: Company) => navigate({ to: "/platform/companies/$id", params: { id: c.id } });
  const toggle = (key: SortKey) => setSort((s) => (s.key === key ? { key, asc: !s.asc } : { key, asc: key === "name" }));

  return (
    <>
      <PageTitle actions={<Button className="min-h-11" onClick={() => setCreating(true)}><Plus className="h-4 w-4" />New company</Button>}>Companies</PageTitle>
      <NewCompanyDialog open={creating} onOpenChange={setCreating} />
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search companies" aria-label="Search companies" className="h-11 bg-card pl-9" />
      </div>
      {q.error && <p className="mb-3 text-sm text-destructive">{(q.error as Error).message}</p>}

      {/* Desktop table */}
      <Card className="hidden p-0 md:block">
        {q.isLoading ? <div className="p-4"><SkeletonRows /></div> : rows.length === 0 ? (
          <Empty title={term ? "No companies match" : "No companies yet"} hint={term ? "Try another name." : "Create your first company to invite its Owner."} />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                {COLS.map((c) => (
                  <th key={c.key} className={`px-3 py-2 font-medium ${c.cls ?? ""}`}>
                    <button type="button" onClick={() => toggle(c.key)} className="inline-flex items-center gap-1 hover:text-foreground">
                      {c.label}{sort.key === c.key && (sort.asc ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                    </button>
                  </th>
                ))}
                <th className="w-12" />
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} onClick={() => open(c)} className="cursor-pointer border-b last:border-0 hover:bg-muted/50">
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-3">
                      <CompanyAvatar name={c.name} />
                      <div className="min-w-0"><div className="truncate font-medium">{c.name}{c.is_demo && <span className="ml-1.5 rounded bg-muted px-1 text-[10px] font-semibold">TEST</span>}</div>{c.slug && <div className="truncate text-xs text-muted-foreground">{c.slug}.fieldwrenchpro.com</div>}</div>
                    </div>
                  </td>
                  <td className="px-3 py-2"><CompanyStatus status={c.status} /></td>
                  <td className="px-3 py-2">{c.plan}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{c.user_count}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{c.wo_count}</td>
                  <td className="px-3 py-2 text-muted-foreground" title={c.last_activity ?? ""}>{relativeTime(c.last_activity)}</td>
                  <td className="px-1 py-1"><CompanyMenu company={c} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {/* Mobile cards */}
      <div className="space-y-2 md:hidden">
        {q.isLoading ? <SkeletonRows /> : rows.length === 0 ? <Card><Empty title={term ? "No companies match" : "No companies yet"} /></Card> : rows.map((c) => (
          <div key={c.id} role="link" tabIndex={0} onClick={() => open(c)} onKeyDown={(e) => { if (e.key === "Enter") open(c); }} className="flex items-center gap-3 rounded-lg border bg-card p-3">
            <CompanyAvatar name={c.name} className="h-11 w-11" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2"><span className="truncate font-medium">{c.name}</span><CompanyStatus status={c.status} /></div>
              <div className="text-xs text-muted-foreground">{c.plan} · {c.user_count} users · {c.wo_count} jobs · {relativeTime(c.last_activity)}</div>
            </div>
            <CompanyMenu company={c} />
          </div>
        ))}
      </div>
    </>
  );
}
