import "server-only";

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

/**
 * Symmetric encryption for stored provider secrets (SMTP app passwords and
 * Brevo API keys). Values are never returned to the browser.
 *
 * Set TOOLS_ENCRYPTION_KEY to a long random string in production. When it is
 * absent the app still works locally with a fixed development key; that is
 * intentionally not suitable for a public deployment.
 */

const ENCRYPTION_KEY =
  process.env.TOOLS_ENCRYPTION_KEY?.trim() || "ai-automation-local-dev-key-change-me";

const KEY = scryptSync(ENCRYPTION_KEY, "ai-automation-tools-v1", 32);

export function toolsEncryptionReady() {
  return Boolean(process.env.TOOLS_ENCRYPTION_KEY?.trim());
}

export function encryptSecret(value: string): string {
  if (!value) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", KEY, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptSecret(value: string | null | undefined): string {
  if (!value) return "";
  if (!value.startsWith("v1:")) return value;

  try {
    const [, ivPart, tagPart, dataPart] = value.split(":");
    const decipher = createDecipheriv("aes-256-gcm", KEY, Buffer.from(ivPart, "base64url"));
    decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataPart, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return "";
  }
}
