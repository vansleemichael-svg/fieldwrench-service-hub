import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from } }));
import { boardQuery, fetchWo, woPaymentsQuery } from "./data";

function response(data: unknown, error: Error | null = null) {
  const result = Promise.resolve({ data, error });
  const chain = { select: vi.fn(), eq: vi.fn(), neq: vi.fn(), order: vi.fn(), maybeSingle: vi.fn(), then: result.then.bind(result) };
  for (const method of [chain.select, chain.eq, chain.neq, chain.order, chain.maybeSingle]) method.mockReturnValue(chain);
  return chain;
}

beforeEach(() => vi.clearAllMocks());

describe("split work-order reads", () => {
  it("preserves invoice totals and loads payments separately under the same job ID", async () => {
    const job = response({ id: "job-1", work_order_line_items: [{ qty: 2, unit_price: 125 }] });
    const invoices = response([{ id: "invoice-1", total: 267.5, amount_paid: 100 }]);
    const payments = response([{ id: "payment-1", amount: 100 }]);
    mocks.from.mockImplementation((table: string) => table === "work_orders" ? job : table === "invoices" ? invoices : payments);
    const detail = await fetchWo("job-1");
    expect(detail?.invoices).toEqual([{ id: "invoice-1", total: 267.5, amount_paid: 100 }]);
    expect(mocks.from.mock.calls.map((call) => call[0])).toEqual(["work_orders", "invoices"]);
    expect(job.eq).toHaveBeenCalledWith("id", "job-1");
    expect(invoices.eq).toHaveBeenCalledWith("work_order_id", "job-1");
    const qc = new QueryClient();
    expect(await qc.fetchQuery(woPaymentsQuery("job-1"))).toEqual([{ id: "payment-1", amount: 100 }]);
    expect(payments.eq).toHaveBeenCalledWith("work_order_id", "job-1");
    qc.clear();
  });

  it("does not treat a failed invoice read as a zero balance", async () => {
    mocks.from.mockImplementation((table: string) => table === "work_orders" ? response({ id: "job-1" }) : response(null, new Error("Invoice access failed")));
    await expect(fetchWo("job-1")).rejects.toThrow("Invoice access failed");
  });

  it("does not attach invoice data to a job hidden by RLS", async () => {
    mocks.from.mockImplementation((table: string) => response(table === "work_orders" ? null : []));
    expect(await fetchWo("hidden-job")).toBeNull();
  });
});

describe("dispatch cache", () => {
  it("reuses loader data briefly but refreshes immediately after dispatch invalidation", async () => {
    mocks.from.mockImplementation(() => response([]));
    const qc = new QueryClient();
    const query = boardQuery("2026-11-20");
    await qc.ensureQueryData(query);
    await qc.fetchQuery(query);
    expect(mocks.from).toHaveBeenCalledTimes(2);
    await qc.invalidateQueries({ queryKey: ["board"] });
    await qc.fetchQuery(query);
    expect(mocks.from).toHaveBeenCalledTimes(4);
    qc.clear();
  });
});