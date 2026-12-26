import { logger } from "@/lib/utils/logger";
import { fetchAllNdrPages, type PaginationOptions } from "./pagination";
import { CentralizedRateLimiter, sharedTmsRateLimiter } from "./rate-limiter";
import { parseRetryAfterMs, withRetry } from "./retry";
import {
  TmsApiError,
  type TmsAddressPayload,
  type TmsClientConfig,
  type TmsNdrEvent,
  type TmsPaginatedNdrResponse,
  type TmsPincodeResponse,
  type TmsReattemptPayload,
  type TmsRtoPayload,
  type TmsShipment,
  type TmsTenantResponse,
  type TmsWriteResponse,
} from "./types";

const DEFAULT_BASE_URL = "https://em6eedf3kv.ap-south-1.awsapprunner.com";

export class TmsClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetchImpl: typeof fetch;
  private readonly rateLimiter: CentralizedRateLimiter;

  constructor(config: TmsClientConfig, rateLimiter?: CentralizedRateLimiter) {
    this.baseUrl = (config.baseUrl ?? process.env.TMS_API_BASE_URL ?? DEFAULT_BASE_URL).replace(
      /\/+$/,
      ""
    );
    this.apiKey = config.apiKey;
    this.timeoutMs =
      config.timeoutMs ?? Math.max(2000, Number(process.env.TMS_REQUEST_TIMEOUT_MS || "10000"));
    this.maxRetries = Math.min(3, Math.max(1, config.maxRetries ?? 3));
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.rateLimiter = rateLimiter ?? sharedTmsRateLimiter;
  }

  /** Create a new sandbox tenant and return its tenant_id & api_key. */
  public static async createSandboxTenant(
    name: string,
    opts?: { baseUrl?: string; fetchImpl?: typeof fetch }
  ): Promise<TmsTenantResponse> {
    const baseUrl = (opts?.baseUrl ?? process.env.TMS_API_BASE_URL ?? DEFAULT_BASE_URL).replace(
      /\/+$/,
      ""
    );
    const fetchImpl = opts?.fetchImpl ?? fetch;
    const res = await fetchImpl(`${baseUrl}/v1/sandbox/tenants`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new TmsApiError(`Failed to create TMS tenant (${res.status})`, {
        status: res.status,
        body,
      });
    }
    return (await res.json()) as TmsTenantResponse;
  }

  private async requestOnce<T>(
    path: string,
    init: {
      method: "GET" | "POST";
      body?: Record<string, unknown>;
      idempotencyKey?: string;
    }
  ): Promise<T> {
    await this.rateLimiter.acquire(this.apiKey);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
    };
    if (init.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (init.idempotencyKey) {
      headers["Idempotency-Key"] = init.idempotencyKey;
    }

    try {
      const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: init.method,
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        signal: controller.signal,
      });

      if (!res.ok) {
        const retryAfterMs = parseRetryAfterMs(res.headers.get("retry-after"));
        if (res.status === 429) {
          this.rateLimiter.applyCooldown(this.apiKey, retryAfterMs ?? 2000);
        }
        const text = await res.text().catch(() => "");
        logger.warn("TMS API non-OK response", {
          method: init.method,
          path,
          status: res.status,
          retryAfterMs,
        });
        throw new TmsApiError(`TMS ${init.method} ${path} failed with HTTP ${res.status}`, {
          status: res.status,
          retryAfterMs,
          body: text,
        });
      }

      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof TmsApiError) throw err;
      const isAbort =
        err instanceof Error && (err.name === "AbortError" || /aborted|timeout/i.test(err.message));
      logger.warn("TMS API transport error", {
        method: init.method,
        path,
        isAbort,
        error: err instanceof Error ? err.message : String(err),
      });
      throw new TmsApiError(
        isAbort
          ? `TMS request timed out after ${this.timeoutMs}ms`
          : `TMS network error: ${err instanceof Error ? err.message : String(err)}`,
        {
          status: 0,
          isTimeout: isAbort,
          isNetworkError: !isAbort,
        }
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /** GET /v1/ndr with pagination. */
  public async getNdrPage(params?: {
    status?: "open" | "closed";
    page?: number;
    perPage?: number;
    awb?: string;
  }): Promise<TmsPaginatedNdrResponse> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.perPage) qs.set("per_page", String(params.perPage));
    if (params?.awb) qs.set("awb", params.awb);
    const query = qs.toString() ? `?${qs.toString()}` : "";

    return withRetry(
      () => this.requestOnce<TmsPaginatedNdrResponse>(`/v1/ndr${query}`, { method: "GET" }),
      {
        maxAttempts: this.maxRetries,
        onRetry: (attempt, delayMs, err) => {
          logger.info("Retrying TMS NDR read", {
            attempt,
            delayMs,
            status: err instanceof TmsApiError ? err.status : 0,
          });
        },
      }
    );
  }

  /** Retrieve a single NDR event by AWB. */
  public async getNdrByAwb(awb: string): Promise<TmsNdrEvent | null> {
    const page = await this.getNdrPage({ awb, page: 1, perPage: 5 });
    const match = page.data.find((e) => e.awb === awb);
    if (match) return match;
    // Also check closed NDRs if not found in default open listing.
    const closed = await this.getNdrPage({ status: "closed", awb, page: 1, perPage: 5 });
    return closed.data.find((e) => e.awb === awb) ?? null;
  }

  /** Walk all paginated NDR records respecting rate limits. */
  public async getAllNdrEvents(opts?: PaginationOptions) {
    return fetchAllNdrPages((params) => this.getNdrPage(params), opts);
  }

  /** GET /v1/shipments/{awb} */
  public async getShipment(awb: string): Promise<TmsShipment> {
    return withRetry(
      () =>
        this.requestOnce<TmsShipment>(`/v1/shipments/${encodeURIComponent(awb)}`, {
          method: "GET",
        }),
      { maxAttempts: this.maxRetries }
    );
  }

  /** GET /v1/pincodes/{pincode} */
  public async checkPincodeServiceability(pincode: string): Promise<TmsPincodeResponse> {
    return withRetry(
      () =>
        this.requestOnce<TmsPincodeResponse>(`/v1/pincodes/${encodeURIComponent(pincode)}`, {
          method: "GET",
        }),
      { maxAttempts: this.maxRetries }
    );
  }

  /**
   * Single-shot write helpers. Caller should wrap these in `executeIdempotentTmsWrite`
   * so timeouts / 5xx responses are reconciled via `getShipment` before any retry.
   */
  public async scheduleReattempt(
    awb: string,
    payload: TmsReattemptPayload,
    idempotencyKey: string
  ): Promise<TmsWriteResponse> {
    return this.requestOnce<TmsWriteResponse>(
      `/v1/shipments/${encodeURIComponent(awb)}/reattempt`,
      {
        method: "POST",
        body: { ...payload },
        idempotencyKey,
      }
    );
  }

  public async updateAddress(
    awb: string,
    payload: TmsAddressPayload,
    idempotencyKey: string
  ): Promise<TmsWriteResponse> {
    return this.requestOnce<TmsWriteResponse>(
      `/v1/shipments/${encodeURIComponent(awb)}/address`,
      {
        method: "POST",
        body: { ...payload },
        idempotencyKey,
      }
    );
  }

  public async switchToPrepaid(
    awb: string,
    idempotencyKey: string
  ): Promise<TmsWriteResponse> {
    return this.requestOnce<TmsWriteResponse>(
      `/v1/shipments/${encodeURIComponent(awb)}/payment-mode`,
      {
        method: "POST",
        body: { mode: "prepaid" },
        idempotencyKey,
      }
    );
  }

  public async markRto(
    awb: string,
    payload: TmsRtoPayload,
    idempotencyKey: string
  ): Promise<TmsWriteResponse> {
    return this.requestOnce<TmsWriteResponse>(
      `/v1/shipments/${encodeURIComponent(awb)}/rto`,
      {
        method: "POST",
        body: { ...payload },
        idempotencyKey,
      }
    );
  }

  public async markOptOut(awb: string, idempotencyKey: string): Promise<TmsWriteResponse> {
    return this.requestOnce<TmsWriteResponse>(
      `/v1/shipments/${encodeURIComponent(awb)}/opt-out`,
      {
        method: "POST",
        body: {},
        idempotencyKey,
      }
    );
  }

  public async registerWebhook(url: string): Promise<Record<string, unknown>> {
    return this.requestOnce<Record<string, unknown>>("/v1/webhooks", {
      method: "POST",
      body: { url },
    });
  }

  public async createSandboxNdr(input: {
    reason_code: string;
    language: string;
    customer_name: string;
  }): Promise<TmsNdrEvent> {
    return this.requestOnce<TmsNdrEvent>("/v1/sandbox/ndr", {
      method: "POST",
      body: input,
    });
  }
}

export function createDefaultTmsClient(apiKeyOverride?: string): TmsClient | null {
  const apiKey = apiKeyOverride ?? process.env.TMS_API_KEY;
  if (!apiKey) return null;
  return new TmsClient({ apiKey });
}
