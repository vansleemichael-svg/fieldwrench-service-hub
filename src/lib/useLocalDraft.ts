import { useEffect, useState } from "react";
import { useMe } from "./auth";
export function useLocalDraft(jobId: string, field: string, initial: string) {
  const { data: me } = useMe();
  const key = `fieldwrenchpro-draft:${me?.userId}:${jobId}:${field}`;
  const [value, setValue] = useState(initial);
  useEffect(() => {
    try { const saved = localStorage.getItem(key); if (saved !== null) setValue(saved); } catch { /* private storage unavailable */ }
  }, [key]);
  const change = (next: string) => {
    setValue(next);
    try { localStorage.setItem(key, next); } catch { /* keep in memory */ }
  };
  const clear = () => { try { localStorage.removeItem(key); } catch { /* storage unavailable */ } };
  return [value, change, clear] as const;
}