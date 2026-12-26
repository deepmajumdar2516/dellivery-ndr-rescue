import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { createMemoryRepository } from "@/lib/database/memory-repository";
import { setRepositoryForTesting } from "@/lib/database";
import { POST as evalCreate } from "@/app/api/eval/conversations/route";
import { POST as evalSend } from "@/app/api/eval/conversations/[id]/messages/route";

describe("Evaluation API contract tests", () => {
  beforeEach(() => {
    process.env.ENABLE_EVAL_API = "true";
    setRepositoryForTesting(createMemoryRepository());
  });

  it("creates conversation from TMS lookup and processes multi-turn prepaid write-back synchronously", async () => {
    const realFetch = global.fetch;
    const mockFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/v1/ndr")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                ndr_id: "NDREVAL1",
                awb: "DLVEVAL999",
                brand: "boAt",
                reason_code: "COD_NOT_READY",
                courier_remark: "Customer did not have cash",
                attempt_no: 1,
                attempted_at: "2026-12-28T04:00:00.000Z",
                payment_mode: "COD",
                cod_amount: 899,
                customer: { name: "Test Eval", phone: "9988776655", preferred_language: "en" },
                address: { line1: "22 MG Rd", city: "Bengaluru", pincode: "560038" },
              },
            ],
            page: 1,
            per_page: 5,
            total: 1,
            next_page: null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/payment-mode") && init?.method === "POST") {
        expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
        return new Response(
          JSON.stringify({
            awb: "DLVEVAL999",
            status: "NDR",
            payment_mode: "PREPAID_PENDING",
            payment_link: "https://pay.dellivery.example/DLVEVAL999",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return realFetch(input, init);
    });

    global.fetch = mockFetch as unknown as typeof fetch;
    try {
      // Endpoint 1: exact contract { awb, tms_api_key } -> { conversation_id, messages: [{ text }] }
      const req1 = new NextRequest("http://localhost/api/eval/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ awb: "DLVEVAL999", tms_api_key: "tms_eval_key_123" }),
      });
      const res1 = await evalCreate(req1);
      expect(res1.status).toBe(200);
      const body1 = (await res1.json()) as {
        conversation_id: string;
        messages: Array<{ text: string }>;
      };
      expect(body1.conversation_id).toBeTruthy();
      expect(Array.isArray(body1.messages)).toBe(true);
      expect(body1.messages[0].text.length).toBeGreaterThan(10);

      // Endpoint 2 turn 1: propose prepaid switch
      const req2 = new NextRequest(
        `http://localhost/api/eval/conversations/${body1.conversation_id}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: "Send me a UPI link, I will pay online" }),
        }
      );
      const res2 = await evalSend(req2, {
        params: Promise.resolve({ id: body1.conversation_id }),
      });
      expect(res2.status).toBe(200);
      const body2 = (await res2.json()) as { messages: Array<{ text: string }> };
      expect(body2.messages[0].text.toLowerCase()).toContain("confirm");

      // Endpoint 2 turn 2: confirm -> executes TMS write-back synchronously before returning!
      const req3 = new NextRequest(
        `http://localhost/api/eval/conversations/${body1.conversation_id}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: "Yes, correct" }),
        }
      );
      const res3 = await evalSend(req3, {
        params: Promise.resolve({ id: body1.conversation_id }),
      });
      expect(res3.status).toBe(200);
      const body3 = (await res3.json()) as { messages: Array<{ text: string }> };
      expect(body3.messages[0].text).toContain("https://pay.dellivery.example/DLVEVAL999");
    } finally {
      global.fetch = realFetch;
    }
  });

  it("rejects eval endpoints with 403 when ENABLE_EVAL_API is not true", async () => {
    process.env.ENABLE_EVAL_API = "false";
    const req = new NextRequest("http://localhost/api/eval/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ awb: "DLV1", tms_api_key: "tms_12345" }),
    });
    const res = await evalCreate(req);
    expect(res.status).toBe(403);
  });
});
