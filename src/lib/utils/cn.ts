import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrencyInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: amount >= 10 ? 0 : 2,
  }).format(amount);
}

export function formatRelativeTime(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const diffSec = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "just now";
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  return `${diffDays}d ago`;
}

export function deriveOrderId(ndrId: string | null | undefined, awb: string): string {
  if (ndrId) return `ORD-${ndrId.replace(/^NDR/i, "")}`;
  return `ORD-${awb.replace(/^DLV/i, "")}`;
}

export function humanizeReason(reason: string): string {
  const map: Record<string, string> = {
    CUSTOMER_NOT_REACHABLE: "Customer Unreachable",
    ADDRESS_ISSUE: "Address Issue",
    FUTURE_DELIVERY_REQUESTED: "Reschedule Requested",
    CUSTOMER_REFUSED: "Delivery Refused",
    COD_NOT_READY: "COD Cash Unavailable",
  };
  return map[reason] || reason.replace(/_/g, " ");
}

export function humanizeStatus(status: string): string {
  const map: Record<string, string> = {
    NDR: "NDR Open",
    REATTEMPT_SCHEDULED: "Rescheduled",
    ADDRESS_UPDATED: "Address Updated",
    PREPAID_PENDING: "Prepaid Link Sent",
    RTO_CONFIRMED: "RTO Confirmed",
    OPTED_OUT: "Opted Out",
    pending: "Pending",
    active: "Active",
    awaiting_confirmation: "Awaiting Confirm",
    resolved: "Resolved",
    rto_confirmed: "RTO Confirmed",
    opted_out: "Opted Out",
    closed_abusive: "Closed (Abuse)",
    human_required: "Human Required",
  };
  return map[status] || status.replace(/_/g, " ");
}
