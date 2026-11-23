import { describe, it, expect, vi } from "vitest";
import { provisionOrRollback } from "./accountRollback";

describe("provisionOrRollback", () => {
  it("rolls back and rethrows when ensureWorker fails", async () => {
    const writeRole = vi.fn(async () => {});
    const ensureTechnician = vi.fn(async () => {});
    const ensureWorker = vi.fn(async () => { throw new Error("worker insert failed"); });
    const rollback = vi.fn(async () => {});
    await expect(provisionOrRollback([writeRole, ensureTechnician, ensureWorker], rollback)).rejects.toThrow("worker insert failed");
    expect(writeRole).toHaveBeenCalledOnce();
    expect(ensureTechnician).toHaveBeenCalledOnce();
    expect(rollback).toHaveBeenCalledOnce();
  });
  it("stops at the first failure and skips later steps", async () => {
    const later = vi.fn(async () => {});
    const rollback = vi.fn(async () => {});
    await expect(provisionOrRollback([async () => { throw new Error("role failed"); }, later], rollback)).rejects.toThrow("role failed");
    expect(later).not.toHaveBeenCalled();
    expect(rollback).toHaveBeenCalledOnce();
  });
  it("keeps the original error if rollback itself fails", async () => {
    await expect(provisionOrRollback([async () => { throw new Error("orig"); }], async () => { throw new Error("cleanup"); })).rejects.toThrow("orig");
  });
  it("does not roll back on success", async () => {
    const rollback = vi.fn(async () => {});
    await provisionOrRollback([async () => {}], rollback);
    expect(rollback).not.toHaveBeenCalled();
  });
});
