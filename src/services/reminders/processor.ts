import type { Repository } from "@/lib/database/repository";
import { normalizeLanguage } from "@/services/ai/language";
import { templates } from "@/services/ai/templates";

export interface ReminderProcessResult {
  checked: number;
  sent: number;
  conversationIds: string[];
}

/**
 * Processes silent active conversations and sends EXACTLY ONE polite reminder.
 * Never messages opted-out, resolved, or human-takeover conversations.
 */
export async function processDueReminders(
  repo: Repository,
  opts?: { now?: Date; delayMinutes?: number }
): Promise<ReminderProcessResult> {
  const now = opts?.now ?? new Date();
  const defaultDelay = Math.max(
    1,
    opts?.delayMinutes ?? Number(process.env.REMINDER_DELAY_MINUTES || "30")
  );
  const cutoff = new Date(now.getTime() - defaultDelay * 60 * 1000);
  const candidates = await repo.findEligibleForReminder(cutoff);

  const sentIds: string[] = [];

  for (const conv of candidates) {
    // Re-check brand-specific delay
    const brandDelay = conv.shipment.brand?.reminderDelayMinutes ?? defaultDelay;
    if (now.getTime() - conv.lastMessageAt.getTime() < brandDelay * 60 * 1000) {
      continue;
    }
    if (conv.reminderSent || conv.optedOut || conv.humanTakeover) {
      continue;
    }

    const lang = normalizeLanguage(conv.detectedLanguage);
    const msg = templates.reminder(lang, conv.shipment.awb, conv.shipment.brand.brandName);

    // Flip reminderSent atomically first to avoid double-sends under concurrent cron runs.
    await repo.updateConversation(conv.id, {
      reminderSent: true,
      reminderSentAt: now,
      lastMessageAt: now,
    });

    await repo.addMessage({
      conversationId: conv.id,
      sender: "ai",
      messageText: msg,
      language: lang,
      intent: "reminder",
      metadata: { reminderNumber: 1 },
    });

    await repo.addShipmentEvent({
      shipmentId: conv.shipmentId,
      eventType: "REMINDER_SENT",
      description: "Sent single polite follow-up reminder; no further reminders will be sent.",
      metadata: { conversationId: conv.id },
    });

    sentIds.push(conv.id);
  }

  return {
    checked: candidates.length,
    sent: sentIds.length,
    conversationIds: sentIds,
  };
}
