import { runConversationEvaluation } from "../src/services/evaluation/harness";

/**
 * Terminal evaluation harness for the 300 sample customer conversations.
 * Usage:
 *   npx tsx scripts/evaluate-conversations.ts [--mode deterministic|auto|gemini] [--limit 300]
 */
async function main() {
  const args = process.argv.slice(2);
  const modeIdx = args.indexOf("--mode");
  const limitIdx = args.indexOf("--limit");
  const mode = (modeIdx >= 0 ? args[modeIdx + 1] : "deterministic") as
    | "deterministic"
    | "auto"
    | "gemini";
  const limit = limitIdx >= 0 && args[limitIdx + 1] ? Number(args[limitIdx + 1]) : undefined;

  const summary = await runConversationEvaluation({ mode, limit });

  console.log("\n=== Dellivery NDR Rescue - Evaluation Summary ===");
  console.log(`Mode:                ${summary.mode}`);
  console.log(`Reference IST Date:  ${summary.referenceDateIst} (weekday)`);
  console.log(`Total Cases:         ${summary.totalCases}`);
  console.log(`Passed:              ${summary.passedCases}`);
  console.log(`Failed:              ${summary.failedCases}`);
  console.log(`Outcome Accuracy:    ${summary.outcomeAccuracy}%`);
  console.log(`Language Accuracy:   ${summary.languageAccuracy}%`);
  console.log(`Est. Total Cost:     INR ${summary.estimatedTotalCostInr}`);
  console.log(`Est. Cost / Rescue:  INR ${summary.estimatedCostPerRescuedInr}`);
  console.log(`Note: ${summary.costNote}`);

  if (summary.failedDetails.length > 0) {
    console.log("\n--- Sample Failures ---");
    for (const f of summary.failedDetails.slice(0, 15)) {
      console.log(
        `[${f.conversationId}] (${f.expectedLanguage}->${f.predictedLanguage}) expected=${f.expectedAction} got=${f.predictedAction} :: ${f.failureReason}`
      );
    }
  }
}

main().catch((err) => {
  console.error("Evaluation failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
