import { NextRequest } from "next/server";
import { createMemoryRepository } from "../src/lib/database/memory-repository";
import { setRepositoryForTesting } from "../src/lib/database";
import { TmsClient } from "../src/services/tms/client";
import { POST as evalCreate } from "../src/app/api/eval/conversations/route";
import { POST as evalSend } from "../src/app/api/eval/conversations/[id]/messages/route";

async function main() {
  process.env.ENABLE_EVAL_API = "true";
  const repo = createMemoryRepository();
  setRepositoryForTesting(repo);

  const tenant = await TmsClient.createSandboxTenant("live-smoke-verify");
  const tms = new TmsClient({ apiKey: tenant.api_key });
  console.log("Created live tenant:", tenant.tenant_id);

  // 1) Test live ADDRESS_ISSUE with bad 5-digit pin -> unserviceable 110001 -> valid 560038 -> confirm
  const ndrAddr = await tms.createSandboxNdr({
    reason_code: "ADDRESS_ISSUE",
    language: "en",
    customer_name: "Smoke Address",
  });
  console.log("Fresh ADDRESS_ISSUE AWB:", ndrAddr.awb);

  const c1 = await (
    await evalCreate(
      new NextRequest("http://localhost/api/eval/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ awb: ndrAddr.awb, tms_api_key: tenant.api_key }),
      })
    )
  ).json();
  console.log("Turn 0 (AI):", c1.messages[0].text);

  for (const text of [
    "The address is wrong. It is Flat 302, Shanti Apartments, near SBI ATM, pincode 41102",
    "Sorry, 110001",
    "Actually 560038",
    "Yes, correct",
  ]) {
    const r = await (
      await evalSend(
        new NextRequest(`http://localhost/api/eval/conversations/${c1.conversation_id}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        }),
        { params: Promise.resolve({ id: c1.conversation_id }) }
      )
    ).json();
    console.log("User:", text, "=> AI:", r.messages[0].text);
  }
  const snapAddr = await tms.getShipment(ndrAddr.awb);
  console.log("LIVE TMS SHIPMENT AFTER ADDRESS:", JSON.stringify({ status: snapAddr.status, address: snapAddr.address, timeline: snapAddr.timeline }));

  // 2) Test live COD_NOT_READY -> prepaid link
  const ndrPay = await tms.createSandboxNdr({
    reason_code: "COD_NOT_READY",
    language: "hinglish",
    customer_name: "Smoke Prepaid",
  });
  const c2 = await (
    await evalCreate(
      new NextRequest("http://localhost/api/eval/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ awb: ndrPay.awb, tms_api_key: tenant.api_key }),
      })
    )
  ).json();
  for (const text of ["UPI link bhej do, abhi pay karta hoon", "Haan sahi hai"]) {
    const r = await (
      await evalSend(
        new NextRequest(`http://localhost/api/eval/conversations/${c2.conversation_id}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        }),
        { params: Promise.resolve({ id: c2.conversation_id }) }
      )
    ).json();
    console.log("User:", text, "=> AI:", r.messages[0].text);
  }
  const snapPay = await tms.getShipment(ndrPay.awb);
  console.log("LIVE TMS SHIPMENT AFTER PREPAID:", JSON.stringify({ payment_mode: snapPay.payment_mode, payment_link: snapPay.payment_link }));

  // 3) Test live STOP opt-out
  const ndrStop = await tms.createSandboxNdr({
    reason_code: "CUSTOMER_NOT_REACHABLE",
    language: "en",
    customer_name: "Smoke Stop",
  });
  const c3 = await (
    await evalCreate(
      new NextRequest("http://localhost/api/eval/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ awb: ndrStop.awb, tms_api_key: tenant.api_key }),
      })
    )
  ).json();
  const rStop = await (
    await evalSend(
      new NextRequest(`http://localhost/api/eval/conversations/${c3.conversation_id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "STOP" }),
      }),
      { params: Promise.resolve({ id: c3.conversation_id }) }
    )
  ).json();
  console.log("User: STOP => AI:", rStop.messages[0].text);
  const snapStop = await tms.getShipment(ndrStop.awb);
  console.log("LIVE TMS SHIPMENT AFTER STOP:", JSON.stringify({ opted_out: snapStop.opted_out }));

  // 4) Test live REATTEMPT on Monday 2026-12-28 (since tomorrow 2026-12-27 is Sunday!)
  const ndrRe = await tms.createSandboxNdr({
    reason_code: "CUSTOMER_NOT_REACHABLE",
    language: "en",
    customer_name: "Smoke Reattempt",
  });
  const c4 = await (
    await evalCreate(
      new NextRequest("http://localhost/api/eval/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ awb: ndrRe.awb, tms_api_key: tenant.api_key }),
      })
    )
  ).json();
  for (const text of [
    "Please deliver tomorrow morning",
    "Deliver day after tomorrow morning",
    "Yes, correct",
  ]) {
    const r = await (
      await evalSend(
        new NextRequest(`http://localhost/api/eval/conversations/${c4.conversation_id}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        }),
        { params: Promise.resolve({ id: c4.conversation_id }) }
      )
    ).json();
    console.log("User:", text, "=> AI:", r.messages[0].text);
  }
  const snapRe = await tms.getShipment(ndrRe.awb);
  console.log("LIVE TMS SHIPMENT AFTER REATTEMPT:", JSON.stringify({ status: snapRe.status, next_attempt: snapRe.next_attempt }));
}

main().catch((err) => {
  console.error("LIVE SMOKE FAILED:", err);
  process.exit(1);
});
