/**
 * Runs account-provisioning steps all-or-nothing: if any step throws, `rollback`
 * runs (best effort) and the original error is rethrown so the admin sees it.
 */
export async function provisionOrRollback(steps: Array<() => Promise<unknown>>, rollback: () => Promise<void>): Promise<void> {
  try {
    for (const step of steps) await step();
  } catch (err) {
    try { await rollback(); } catch { /* keep the original error */ }
    throw err instanceof Error ? err : new Error(String(err));
  }
}
