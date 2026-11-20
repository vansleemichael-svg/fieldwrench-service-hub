/** Build a search-params object containing only the non-empty string keys requested. */
export function pickStrings<K extends string>(s: Record<string, unknown>, keys: readonly K[]): Partial<Record<K, string>> {
  const o: Partial<Record<K, string>> = {};
  for (const k of keys) {
    const v = s[k];
    if (typeof v === "string" && v) o[k] = v;
  }
  return o;
}
