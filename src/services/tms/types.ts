export interface TmsCustomer {
  name: string;
  phone: string;
  preferred_language: string | null;
}

export interface TmsAddress {
  line1: string;
  landmark?: string | null;
  city: string;
  pincode: string;
}

export interface TmsItem {
  sku: string;
  name: string;
  qty: number;
}

export interface TmsNdrEvent {
  ndr_id: string;
  awb: string;
  brand: string;
  reason_code: string;
  courier_remark?: string | null;
  attempt_no: number;
  attempted_at: string;
  payment_mode: string;
  cod_amount: number;
  customer: TmsCustomer;
  address: TmsAddress;
  items?: TmsItem[];
  status?: "open" | "closed" | string;
}

export interface TmsPaginatedNdrResponse {
  data: TmsNdrEvent[];
  page: number;
  per_page: number;
  total: number;
  next_page: number | null;
}

export interface TmsTimelineEntry {
  at: string;
  event: string;
  detail: string;
}

export interface TmsShipment {
  awb: string;
  brand: string;
  status: string;
  payment_mode: string;
  cod_amount: number;
  address: TmsAddress;
  next_attempt: { date: string; slot: "morning" | "afternoon" | "evening" } | null;
  opted_out: boolean;
  payment_link?: string | null;
  timeline: TmsTimelineEntry[];
}

export interface TmsPincodeResponse {
  pincode: string;
  valid: boolean;
  serviceable: boolean;
}

export interface TmsWriteResponse {
  awb: string;
  status: string;
  next_attempt?: { date: string; slot: "morning" | "afternoon" | "evening" } | null;
  address?: TmsAddress;
  payment_mode?: string;
  payment_link?: string | null;
  opted_out?: boolean;
}

export interface TmsReattemptPayload {
  date: string;
  slot: "morning" | "afternoon" | "evening";
  note: string;
}

export interface TmsAddressPayload {
  line1: string;
  landmark: string;
  city: string;
  pincode: string;
}

export interface TmsRtoPayload {
  reason: string;
}

export interface TmsTenantResponse {
  tenant_id: string;
  api_key: string;
  ndr_events: number;
}

export class TmsApiError extends Error {
  public readonly status: number;
  public readonly retryAfterMs?: number;
  public readonly isTimeout: boolean;
  public readonly isNetworkError: boolean;
  public readonly body?: string;

  constructor(
    message: string,
    opts: {
      status: number;
      retryAfterMs?: number;
      isTimeout?: boolean;
      isNetworkError?: boolean;
      body?: string;
    }
  ) {
    super(message);
    this.name = "TmsApiError";
    this.status = opts.status;
    this.retryAfterMs = opts.retryAfterMs;
    this.isTimeout = Boolean(opts.isTimeout);
    this.isNetworkError = Boolean(opts.isNetworkError);
    this.body = opts.body;
  }

  get isRetryable(): boolean {
    return (
      this.status === 429 ||
      this.status >= 500 ||
      this.isTimeout ||
      this.isNetworkError
    );
  }

  get isUncertainWriteOutcome(): boolean {
    return this.isTimeout || this.isNetworkError || this.status >= 500;
  }
}

export interface TmsClientConfig {
  baseUrl?: string;
  apiKey: string;
  rateLimitPerMinute?: number;
  timeoutMs?: number;
  maxRetries?: number;
  fetchImpl?: typeof fetch;
}
