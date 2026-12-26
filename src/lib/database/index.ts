import type { Repository } from "./repository";
import { createPrismaRepository } from "./prisma-repository";
import { createMemoryRepository } from "./memory-repository";

const globalForRepo = globalThis as unknown as {
  __delliveryRepo?: Repository;
};

/**
 * Returns the configured database repository.
 * Production always uses Supabase PostgreSQL via Prisma.
 * Memory repository is allowed only in unit tests or when explicitly opted in via ALLOW_MEMORY_STORE=true.
 */
export function getRepository(): Repository {
  if (globalForRepo.__delliveryRepo) return globalForRepo.__delliveryRepo;

  if (process.env.DATABASE_URL) {
    globalForRepo.__delliveryRepo = createPrismaRepository();
    return globalForRepo.__delliveryRepo;
  }

  if (process.env.NODE_ENV === "test" || process.env.ALLOW_MEMORY_STORE === "true") {
    globalForRepo.__delliveryRepo = createMemoryRepository();
    return globalForRepo.__delliveryRepo;
  }

  throw new Error(
    "DATABASE_URL is missing. Configure Supabase PostgreSQL (DATABASE_URL and DIRECT_URL) in .env.local or Vercel environment variables."
  );
}

/** Test helper to swap repository explicitly inside test suites. */
export function setRepositoryForTesting(repo: Repository | undefined): void {
  globalForRepo.__delliveryRepo = repo;
}
