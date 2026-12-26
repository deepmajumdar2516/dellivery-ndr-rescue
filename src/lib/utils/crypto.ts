import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getEncryptionKey(): Buffer {
  const secret =
    process.env.KEY_ENCRYPTION_SECRET ||
    process.env.CRON_SECRET ||
    process.env.DATABASE_URL ||
    "dev-only-local-ephemeral-key-change-in-production";
  return crypto.createHash("sha256").update(secret).digest();
}

/**
 * Encrypts per-conversation evaluation TMS API keys at rest using AES-256-GCM.
 * Never returns or logs plaintext keys.
 */
export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSecret(ciphertext: string): string {
  const parts = ciphertext.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted secret format");
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(tagB64, "base64");
  const data = Buffer.from(dataB64, "base64");
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

/** Generate a stable SHA-256 idempotency key for a logical shipment action. */
export function buildIdempotencyKey(
  awb: string,
  actionType: string,
  payload: Record<string, unknown>
): string {
  const sorted = Object.keys(payload)
    .sort()
    .reduce<Record<string, unknown>>((acc, key) => {
      if (payload[key] !== undefined && payload[key] !== null) {
        acc[key] =
          typeof payload[key] === "string"
            ? (payload[key] as string).trim().toLowerCase()
            : payload[key];
      }
      return acc;
    }, {});
  const digest = crypto
    .createHash("sha256")
    .update(`${awb.trim().toUpperCase()}:${actionType}:${JSON.stringify(sorted)}`)
    .digest("hex")
    .slice(0, 24);
  return `ndr-${actionType}-${digest}`;
}
