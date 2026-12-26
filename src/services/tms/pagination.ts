import type { TmsNdrEvent, TmsPaginatedNdrResponse } from "./types";

export interface PaginationOptions {
  status?: "open" | "closed";
  perPage?: number;
  startPage?: number;
  maxPages?: number;
  onPage?: (page: TmsPaginatedNdrResponse) => Promise<void> | void;
}

/**
 * Fetches paginated NDR events following `next_page` until null or maxPages reached.
 * Deduplicates by `ndr_id` across pages to guard against shifting server cursors.
 */
export async function fetchAllNdrPages(
  fetchPage: (params: {
    status: "open" | "closed";
    page: number;
    perPage: number;
  }) => Promise<TmsPaginatedNdrResponse>,
  opts?: PaginationOptions
): Promise<{
  events: TmsNdrEvent[];
  lastPage: number;
  totalReported: number;
  hasMore: boolean;
}> {
  const status = opts?.status ?? "open";
  const perPage = Math.min(100, Math.max(1, opts?.perPage ?? 50));
  const maxPages = opts?.maxPages ?? 50;
  let currentPage: number | null = Math.max(1, opts?.startPage ?? 1);
  let lastPage = currentPage - 1;
  let totalReported = 0;
  let pagesFetched = 0;

  const seen = new Set<string>();
  const events: TmsNdrEvent[] = [];

  while (currentPage !== null && pagesFetched < maxPages) {
    const res = await fetchPage({ status, page: currentPage, perPage });
    pagesFetched += 1;
    lastPage = res.page;
    totalReported = res.total;

    for (const item of res.data) {
      if (!seen.has(item.ndr_id)) {
        seen.add(item.ndr_id);
        events.push(item);
      }
    }

    if (opts?.onPage) {
      await opts.onPage(res);
    }

    // Stop cleanly on null next_page or empty page (defends against buggy infinite loops)
    if (res.next_page === null || res.next_page === undefined || res.data.length === 0) {
      currentPage = null;
      break;
    }
    if (res.next_page <= currentPage) {
      currentPage = null;
      break;
    }
    currentPage = res.next_page;
  }

  return {
    events,
    lastPage,
    totalReported,
    hasMore: currentPage !== null,
  };
}
