import { useState } from "react";
import { ChevronDown, ChevronUp, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type ShopStop, useShopStopChange } from "@/lib/shopStops";
import { stopInstant, timeInZone } from "@/lib/shopStopRules";
import { toast } from "sonner";

interface Props { companyId: string; employeeId: string; date: string; timeZone: string; stop: ShopStop | null; employees: { id: string; full_name: string }[] }
export function ShopStopEditor(props: Props) {
  const [open, setOpen] = useState(false);
  return <section className="border-b bg-card px-2 py-1" aria-label="Shop Stop">
    <Button variant="ghost" size="sm" className="min-h-11 w-full justify-between px-1 text-xs md:min-h-8" onClick={() => setOpen(!open)} aria-expanded={open}>
      <span className="flex min-w-0 items-center gap-1.5"><Store className="h-3.5 w-3.5 shrink-0" />Shop Stop{props.stop && <span className="tabular"> · {timeInZone(props.stop.scheduled_start, props.timeZone)}</span>}</span>
      {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
    </Button>
    {open && <StopForm key={props.date} {...props} />}
  </section>;
}
function StopForm({ companyId, employeeId, date, timeZone, stop, employees }: Props) {
  const [time, setTime] = useState(stop ? timeInZone(stop.scheduled_start, timeZone) : "08:00");
  const [duration, setDuration] = useState(String(stop?.duration_min ?? 30));
  const [type, setType] = useState(stop?.type ?? "");
  const [notes, setNotes] = useState(stop?.notes ?? "");
  const [checklist, setChecklist] = useState(Array.isArray(stop?.checklist) ? stop.checklist.filter((v): v is string => typeof v === "string").join("\n") : "");
  const [ride, setRide] = useState(stop?.ride_along_employee_id ?? "");
  const change = useShopStopChange(companyId);
  const prefix = `stop-${employeeId}`;
  return <form className="space-y-2 pb-2 text-xs" onSubmit={(event) => {
    event.preventDefault();
    try {
      change.mutate({ kind: "save", values: { _employee: employeeId, _date: date, _start: stopInstant(date, time, timeZone), _duration: Number(duration), _type: type, _notes: notes, _checklist: checklist.split("\n").map((v) => v.trim()).filter(Boolean), ...(ride ? { _ride_along: ride } : {}) } });
    } catch (error) { toast.error(error instanceof Error ? error.message : "Choose a valid stop time"); }
  }}>
    <div className="grid grid-cols-2 gap-2">
      <label htmlFor={`${prefix}-time`}>Time<Input id={`${prefix}-time`} type="time" value={time} required onChange={(e) => setTime(e.target.value)} className="mt-1 h-11 min-w-0 w-full px-2 text-xs md:h-8" /></label>
      <label htmlFor={`${prefix}-duration`}>Minutes<Input id={`${prefix}-duration`} type="number" min={1} max={1440} step={1} required value={duration} onChange={(e) => setDuration(e.target.value)} className="mt-1 h-11 min-w-0 w-full px-2 text-xs md:h-8" /></label>
    </div>
    <label className="block" htmlFor={`${prefix}-type`}>Type<Input id={`${prefix}-type`} value={type} required maxLength={100} onChange={(e) => setType(e.target.value)} className="mt-1 h-11 text-xs md:h-8" /></label>
    <label className="block" htmlFor={`${prefix}-notes`}>Notes<Textarea id={`${prefix}-notes`} value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="mt-1 min-h-12 text-xs" /></label>
    <label className="block" htmlFor={`${prefix}-checklist`}>Checklist<Textarea id={`${prefix}-checklist`} value={checklist} onChange={(e) => setChecklist(e.target.value)} rows={2} className="mt-1 min-h-12 text-xs" /></label>
    <div><label className="block" htmlFor={`${prefix}-ride`}>Ride-along</label><select id={`${prefix}-ride`} value={ride} onChange={(e) => setRide(e.target.value)} className="mt-1 h-11 w-full min-w-0 rounded-md border bg-background px-2 text-xs md:h-8"><option value="">None</option>{employees.filter((e) => e.id !== employeeId).map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</select></div>
    <div className="flex gap-2"><Button type="submit" size="sm" disabled={change.isPending} className="min-h-11 flex-1 md:min-h-8">Save</Button>{stop && <Button type="button" variant="outline" size="sm" disabled={change.isPending} className="min-h-11 md:min-h-8" onClick={() => change.mutate({ kind: "clear", employeeId, date })}>Clear</Button>}</div>
    {stop?.acknowledged_at && <p className="text-muted-foreground">Acknowledged · {timeInZone(stop.acknowledged_at, timeZone)}</p>}
  </form>;
}