import fs from "fs";
import path from "path";
import { getRepository } from "../src/lib/database";
import { ingestNdrEvent } from "../src/services/tms/ingestion";
import type { TmsNdrEvent } from "../src/services/tms/types";

/**
 * CLI importer for the pilot NDR JSONL dataset.
 * Masks phone numbers on the fly before writing to PostgreSQL.
 *
 * Usage:
 *   npx tsx scripts/import-dataset.ts [--file data/ndr_events.jsonl] [--limit 200]
 */
async function main() {
  const args = process.argv.slice(2);
  const fileIdx = args.indexOf("--file");
  const limitIdx = args.indexOf("--limit");
  const filePath =
    fileIdx >= 0 && args[fileIdx + 1]
      ? path.resolve(args[fileIdx + 1])
      : path.resolve(process.cwd(), "data", "ndr_events.jsonl");
  const limit = limitIdx >= 0 && args[limitIdx + 1] ? Number(args[limitIdx + 1]) : Infinity;

  if (!fs.existsSync(filePath)) {
    console.error(`Dataset file not found: ${filePath}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(filePath, "utf-8");
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, limit);
  const repo = getRepository();

  let created = 0;
  let updated = 0;
  for (let i = 0; i < lines.length; i++) {
    const evt = JSON.parse(lines[i]) as TmsNdrEvent;
    const res = await ingestNdrEvent(repo, evt, "pilot_import");
    if (res.created) created += 1;
    else updated += 1;
    if ((i + 1) % 200 === 0) {
      console.log(`Processed ${i + 1}/${lines.length} records...`);
    }
  }

  console.log(
    JSON.stringify({
      ok: true,
      file: path.basename(filePath),
      totalProcessed: lines.length,
      created,
      updated,
    })
  );
}

main().catch((err) => {
  console.error("Import failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
