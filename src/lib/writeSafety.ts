export function requireWritten<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (!result.data || (Array.isArray(result.data) && result.data.length === 0)) {
    throw new Error("Save blocked: this job may have been moved off your schedule. Your notes are kept on this device.");
  }
  return result.data;
}