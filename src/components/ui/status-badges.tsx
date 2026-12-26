import { Badge } from "./badge";
import { humanizeStatus } from "@/lib/utils/cn";

export function StatusBadge({ status }: { status: string }) {
  let variant: "default" | "navy" | "success" | "warning" | "danger" | "blue" = "default";
  if (
    [
      "REATTEMPT_SCHEDULED",
      "ADDRESS_UPDATED",
      "PREPAID_PENDING",
      "resolved",
      "RESOLVED_MANUAL",
      "succeeded",
    ].includes(status)
  ) {
    variant = "success";
  } else if (["RTO_CONFIRMED", "rto_confirmed", "closed_abusive", "failed"].includes(status)) {
    variant = "danger";
  } else if (
    ["human_required", "uncertain", "awaiting_confirmation", "processing"].includes(status)
  ) {
    variant = "warning";
  } else if (["active", "NDR"].includes(status)) {
    variant = "blue";
  } else if (["opted_out", "OPTED_OUT"].includes(status)) {
    variant = "navy";
  }
  return <Badge variant={variant}>{humanizeStatus(status)}</Badge>;
}

export function LanguageBadge({ lang }: { lang: string }) {
  const labels: Record<string, string> = {
    en: "English",
    hi: "Hindi",
    hinglish: "Hinglish",
    ta: "Tamil",
    unknown: "Not specified",
  };
  return <Badge variant="default">{labels[lang] || lang.toUpperCase()}</Badge>;
}

export function SourceBadge({ source }: { source: string }) {
  const map: Record<string, { label: string; variant: "default" | "blue" | "warning" | "navy" }> = {
    tms_sync: { label: "Live TMS", variant: "blue" },
    webhook: { label: "TMS Webhook", variant: "blue" },
    pilot_import: { label: "Pilot Dataset", variant: "navy" },
    eval_api: { label: "Eval Test", variant: "warning" },
  };
  const cfg = map[source] ?? { label: source, variant: "default" as const };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}
