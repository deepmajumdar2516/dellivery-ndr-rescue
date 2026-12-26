import { getRepository } from "../src/lib/database";

const DEFAULT_BRANDS = [
  "Wakefit",
  "Plum",
  "boAt",
  "Bewakoof",
  "Mamaearth",
  "Snitch",
  "Sugar Cosmetics",
  "The Souled Store",
  "Bombay Shaving Co",
  "Lenskart Lite",
];

/**
 * Seeds default pilot D2C brand configurations into PostgreSQL.
 * Safe to run repeatedly (idempotent upsert).
 */
async function main() {
  const repo = getRepository();
  for (const name of DEFAULT_BRANDS) {
    await repo.upsertBrand(name);
  }
  console.log(`Seeded ${DEFAULT_BRANDS.length} pilot brand configurations.`);
}

main().catch((err) => {
  console.error("Seed failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
