import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/auth";

/** Fixed design-palette tokens (defined in styles.css for light + dark). No free color picker. */
export const TECH_PALETTE = [
  { token: "tc-1", name: "Blue" },
  { token: "tc-2", name: "Teal" },
  { token: "tc-3", name: "Green" },
  { token: "tc-4", name: "Lime" },
  { token: "tc-5", name: "Amber" },
  { token: "tc-6", name: "Copper" },
  { token: "tc-7", name: "Red" },
  { token: "tc-8", name: "Pink" },
  { token: "tc-9", name: "Purple" },
  { token: "tc-10", name: "Slate" },
] as const;
export type ColorToken = (typeof TECH_PALETTE)[number]["token"];
const TOKENS = TECH_PALETTE.map((p) => p.token) as readonly string[];
export const isColorToken = (t: unknown): t is ColorToken => typeof t === "string" && TOKENS.includes(t);

/** Default token for the i-th technician (in stable list order) when the user hasn't chosen one. */
export function defaultToken(index: number): ColorToken {
  const n = TECH_PALETTE.length;
  return TECH_PALETTE[((index % n) + n) % n]!.token;
}

/** Resolve each tech's color: the user's own choice, else the palette default by position. */
export function resolveTechColors(techIds: string[], chosen: Record<string, string>): Record<string, ColorToken> {
  const out: Record<string, ColorToken> = {};
  techIds.forEach((id, i) => { const c = chosen[id]; out[id] = isColorToken(c) ? c : defaultToken(i); });
  return out;
}

/** CSS-variable styles for a token. */
export const tc = (t: ColorToken) => ({
  solid: `var(--${t})`,
  soft: `var(--${t}-soft)`,
  fg: `var(--${t}-fg)`,
});

export const colorsQuery = (uid: string | undefined) =>
  queryOptions({
    queryKey: ["tech-colors", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase.from("user_technician_colors").select("employee_id,color_token");
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((r) => [r.employee_id, r.color_token])) as Record<string, string>;
    },
  });

export function useTechColorChoices() {
  const { data: me } = useMe();
  return useQuery(colorsQuery(me?.userId));
}

export function useSetTechColor() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ employeeId, token }: { employeeId: string; token: ColorToken | null }) => {
      const q = supabase.from("user_technician_colors");
      const { error } = token
        ? await q.upsert({ user_id: me!.userId, employee_id: employeeId, color_token: token, updated_at: new Date().toISOString() })
        : await q.delete().eq("employee_id", employeeId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tech-colors"] }),
  });
}

export type BoardView = "all" | "single" | "multi";
export type ThemePref = "system" | "light" | "dark";
export type TextSize = "normal" | "large" | "xl";
export type Density = "auto" | "comfortable" | "compact";
export interface Prefs { default_board_view: BoardView; board_techs: string[]; theme: ThemePref; text_size: TextSize; high_contrast: boolean; reduce_motion: boolean; readable_font: boolean; density: Density }
export const DEFAULT_PREFS: Prefs = { default_board_view: "all", board_techs: [], theme: "system", text_size: "normal", high_contrast: false, reduce_motion: false, readable_font: false, density: "auto" };

/** "auto" = compact on phone-width screens, comfortable on desktop. */
export const resolveDensity = (d: Density) => d === "auto" ? (matchMedia("(max-width: 767px)").matches ? "compact" : "comfortable") : d;

export const prefsQuery = (uid: string | undefined) => queryOptions({
    queryKey: ["prefs", uid],
    enabled: !!uid,
    queryFn: async (): Promise<Prefs> => {
      const { data } = await supabase.from("user_preferences").select("default_board_view,board_techs,theme,text_size,high_contrast,reduce_motion,readable_font,density").maybeSingle();
      return data ? ({ ...DEFAULT_PREFS, ...data } as Prefs) : DEFAULT_PREFS;
    },
  });

export function usePrefs() {
  const { data: me } = useMe();
  return useQuery(prefsQuery(me?.userId));
}

export function useSavePrefs() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  return useMutation({
    onMutate: (p: Partial<Prefs>) => {
      const cur = (qc.getQueryData(["prefs", me?.userId]) as Prefs | undefined) ?? DEFAULT_PREFS;
      const next = { ...cur, ...p };
      qc.setQueryData(["prefs", me?.userId], next);
      applyDisplay(next);
    },
    mutationFn: async (p: Partial<Prefs>) => {
      const cur = (qc.getQueryData(["prefs", me?.userId]) as Prefs | undefined) ?? DEFAULT_PREFS;
      const { error } = await supabase.from("user_preferences").upsert({ user_id: me!.userId, ...cur, ...p, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["prefs"] }),
  });
}

export function applyTheme(t: ThemePref) {
  if (t === "system") localStorage.removeItem("fw-theme");
  else localStorage.setItem("fw-theme", t);
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

/** Applies display/accessibility prefs to <html> instantly and caches them for the next launch (before sign-in data loads). */
export function applyDisplay(p: Pick<Prefs, "theme" | "text_size" | "high_contrast" | "reduce_motion" | "readable_font"> & { density?: Density }) {
  applyTheme(p.theme);
  const el = document.documentElement;
  el.dataset["textSize"] = p.text_size;
  el.dataset["density"] = resolveDensity(p.density ?? "auto");
  el.classList.toggle("hc", p.high_contrast);
  el.classList.toggle("reduce-motion", p.reduce_motion);
  el.classList.toggle("readable", p.readable_font);
  try { localStorage.setItem("fw-display", JSON.stringify({ t: p.text_size, h: p.high_contrast, m: p.reduce_motion, r: p.readable_font, d: p.density ?? "auto" })); } catch { /* ignore */ }
}
