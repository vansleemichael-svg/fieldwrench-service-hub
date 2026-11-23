/** Own-password change rules; length limits match adminCreateAccount (8–200). */
export const PW_MIN = 8;
export const PW_MAX = 200;
export function passwordChangeError(current: string, next: string, confirm: string): string | null {
  if (!current) return "Enter your current password";
  if (next.length < PW_MIN) return `New password must be at least ${PW_MIN} characters`;
  if (next.length > PW_MAX) return `New password must be at most ${PW_MAX} characters`;
  if (next !== confirm) return "New passwords don't match";
  if (next === current) return "New password must be different from the current one";
  return null;
}
