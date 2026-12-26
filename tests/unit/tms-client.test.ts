import { describe, expect, it, vi } from "vitest";
import { createMemoryRepository } from "@/lib/database/memory-repository";
import { TmsClient } from "@/services/tms/client";
import { CentralizedRateLimiter } from "@/services/tms/rate-limiter";
import { executeIdempotentTmsWrite } from "@/services/tms/reconciliation";
import { fetchAllNdrPages } from "@/services/tms/pagination";
import { TmsApiError, type TmsShipment } from "@/services/tms/types";

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("TMS Client: retry, rate limiting, pagination, and idempotency", () => {
  it("retries transient HTTP 500 errors and succeeds within 3 attempts", async () => {
    let calls = 0;
    const mockFetch = vi.fn(async () => {
      calls += 1;
      if (calls < 3) return jsonResponse({ error: "flaky 500" }, 500);
      return jsonResponse({ pincode: "560038", valid: true, serviceable: true }, 200);
    });

    const limiter = new CentralizedRateLimiter({ maxPerMinute: 100 });
    const client = new TmsClient(
      { apiKey: "tms_test_500", fetchImpl: mockFetch as unknown as typeof fetch, maxRetries: 3 },
      limiter
    );
    const res = await client.checkPincodeServiceability("560038");
    expect(res.serviceable).toBe(true);
    expect(calls).toBe(3);
  });

  it("handles HTTP 429 with Retry-After cooldown and retries", async () => {
    let calls = 0;
    const mockFetch = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return jsonResponse({ error: "rate limited" }, 429, { "Retry-After": "0" });
      }
      return jsonResponse({ pincode: "400021", valid: true, serviceable: true }, 200);
    });

    const limiter = new CentralizedRateLimiter({ maxPerMinute: 100 });
    const client = new TmsClient(
      { apiKey: "tms_test_429", fetchImpl: mockFetch as unknown as typeof fetch, maxRetries: 3 },
      limiter
    );
    const res = await client.checkPincodeServiceability("400021");
    expect(res.valid).toBe(true);
    expect(calls).toBe(2);
  });

  it("throws TmsApiError with isTimeout=true when request exceeds timeout", async () => {
    const mockFetch = vi.fn(
      async (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("This operation was aborted");
            err.name = "AbortError";
            reject(err);
          });
        })
    );

    const limiter = new CentralizedRateLimiter({ maxPerMinute: 100 });
    const client = new TmsClient(
      {
        apiKey: "tms_test_timeout",
        fetchImpl: mockFetch as unknown as typeof fetch,
        timeoutMs: 40,
        maxRetries: 1,
      },
      limiter
    );
    await expect(client.getShipment("DLV1")).rejects.toMatchObject({
      name: "TmsApiError",
      isTimeout: true,
    });
  });

  it("enforces centralized sliding-window rate limit across callers", async () => {
    let currentMs = 0;
    const sleeps: number[] = [];
    const limiter = new CentralizedRateLimiter({
      maxPerMinute: 2,
      windowMs: 60_000,
      nowFn: () => currentMs,
      sleepFn: async (ms) => {
        sleeps.push(ms);
        currentMs += ms;
      },
    });
    limiter.reset("tms_rl_key");

    await limiter.acquire("tms_rl_key");
    await limiter.acquire("tms_rl_key");
    await limiter.acquire("tms_rl_key"); // should sleep until window clears

    expect(sleeps.length).toBe(1);
    expect(sleeps[0]).toBeGreaterThanOrEqual(60_000);
  });

  it("walks paginated NDR responses and deduplicates overlapping ndr_id entries", async () => {
    const mkEvt = (id: string) => ({
      ndr_id: id,
      awb: `AWB_${id}`,
      brand: "Wakefit",
      reason_code: "CUSTOMER_NOT_REACHABLE",
      attempt_no: 1,
      attempted_at: new Date().toISOString(),
      payment_mode: "COD",
      cod_amount: 500,
      customer: { name: "Test", phone: "9000000000", preferred_language: "en" },
      address: { line1: "1 Main St", city: "Mumbai", pincode: "400013" },
    });

    const pages = new Map([
      [1, { data: [mkEvt("NDR1"), mkEvt("NDR2")], page: 1, per_page: 2, total: 3, next_page: 2 }],
      [2, { data: [mkEvt("NDR2"), mkEvt("NDR3")], page: 2, per_page: 2, total: 3, next_page: null }],
    ]);

    const res = await fetchAllNdrPages(async ({ page }) => pages.get(page)!, { perPage: 2 });
    expect(res.events.map((e) => e.ndr_id)).toEqual(["NDR1", "NDR2", "NDR3"]);
    expect(res.hasMore).toBe(false);
    expect(res.lastPage).toBe(2);
  });

  it("reconciles lost write response without sending duplicate POST", async () => {
    const repo = createMemoryRepository();
    const brand = await repo.upsertBrand("Wakefit");
    const shipment = await repo.upsertShipment({
      awb: "DLV_LOST_1",
      orderId: "ORD-1",
      customerName: "Asha",
      maskedPhone: "••••••1234",
      deliveryAddress: "12 MG Rd",
      pincode: "560038",
      city: "Bengaluru",
      brandId: brand.id,
      ndrReason: "CUSTOMER_NOT_REACHABLE",
    });

    let writeCalls = 0;
    const sendWrite = vi.fn(async () => {
      writeCalls += 1;
      // Simulate server applied write but dropped response (timeout!)
      throw new TmsApiError("timed out", { status: 0, isTimeout: true });
    });

    const getShipment = vi.fn(async (): Promise<TmsShipment> => ({
      awb: "DLV_LOST_1",
      brand: "Wakefit",
      status: "REATTEMPT_SCHEDULED",
      payment_mode: "COD",
      cod_amount: 499,
      address: { line1: "12 MG Rd", city: "Bengaluru", pincode: "560038" },
      next_attempt: { date: "2026-12-28", slot: "morning" },
      opted_out: false,
      timeline: [],
    }));

    const result = await executeIdempotentTmsWrite({
      repo,
      shipmentId: shipment.id,
      awb: shipment.awb,
      actionType: "reattempt",
      payload: { date: "2026-12-28", slot: "morning", note: "chat" },
      getShipment,
      sendWrite,
    });

    expect(result.success).toBe(true);
    expect(result.reconciled).toBe(true);
    expect(writeCalls).toBe(1); // Never re-POSTed!
    expect(getShipment).toHaveBeenCalledTimes(1);
    expect(result.action.status).toBe("succeeded");
  });

  it("prevents duplicate rescheduling even when called again with a different note", async () => {
    const repo = createMemoryRepository();
    const brand = await repo.upsertBrand("boAt");
    const shipment = await repo.upsertShipment({
      awb: "DLV_DUP_1",
      orderId: "ORD-2",
      customerName: "Ravi",
      maskedPhone: "••••••5678",
      deliveryAddress: "14 Park St",
      pincode: "110016",
      city: "Delhi",
      brandId: brand.id,
      ndrReason: "CUSTOMER_NOT_REACHABLE",
    });

    const sendWrite = vi.fn(async () => ({
      awb: "DLV_DUP_1",
      status: "REATTEMPT_SCHEDULED",
      next_attempt: { date: "2026-12-28", slot: "evening" as const },
    }));
    const getShipment = vi.fn();

    const first = await executeIdempotentTmsWrite({
      repo,
      shipmentId: shipment.id,
      awb: shipment.awb,
      actionType: "reattempt",
      payload: { date: "2026-12-28", slot: "evening", note: "first note" },
      getShipment,
      sendWrite,
    });

    const second = await executeIdempotentTmsWrite({
      repo,
      shipmentId: shipment.id,
      awb: shipment.awb,
      actionType: "reattempt",
      payload: { date: "2026-12-28", slot: "evening", note: "different note" },
      getShipment,
      sendWrite,
    });

    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
    expect(second.deduplicated).toBe(true);
    expect(sendWrite).toHaveBeenCalledTimes(1);
  });

  it("halts retry if reconciliation read fails on an uncertain write", async () => {
    const repo = createMemoryRepository();
    const brand = await repo.upsertBrand("Plum");
    const shipment = await repo.upsertShipment({
      awb: "DLV_UNCERTAIN_1",
      orderId: "ORD-3",
      customerName: "Meera",
      maskedPhone: "••••••9999",
      deliveryAddress: "5 Link Rd",
      pincode: "400021",
      city: "Mumbai",
      brandId: brand.id,
      ndrReason: "ADDRESS_ISSUE",
    });

    const sendWrite = vi.fn(async () => {
      throw new TmsApiError("network reset", { status: 0, isNetworkError: true });
    });
    const getShipment = vi.fn(async () => {
      throw new TmsApiError("503 down", { status: 503 });
    });

    const result = await executeIdempotentTmsWrite({
      repo,
      shipmentId: shipment.id,
      awb: shipment.awb,
      actionType: "address_update",
      payload: { line1: "Flat 9, Rose Apt", landmark: "Metro", city: "Mumbai", pincode: "400021" },
      getShipment,
      sendWrite,
    });

    expect(result.success).toBe(false);
    expect(result.status).toBe("uncertain");
    expect(sendWrite).toHaveBeenCalledTimes(1); // MUST NOT retry blindly!
  });
});
