import crypto from "crypto";

// Default key for fallback/dev if no env variable is provided. Must be a 32-byte hex string (64 characters).
const ENCRYPTION_KEY = process.env.DB_TOKEN_CRYPTO_KEY || "d3b90fb19f72b9a764d1f2e62a1c0d4e9f78310c14a2754659b8d234c8c22d71";
const IV_LENGTH = 16;

export function encryptToken(text: string): string {
  if (!text) return "";
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv("aes-256-cbc", Buffer.from(ENCRYPTION_KEY, "hex"), iv);
  let encrypted = cipher.update(text);
  encrypted = Buffer.concat([encrypted, cipher.final()]);
  return iv.toString("hex") + ":" + encrypted.toString("hex");
}

export function decryptToken(encryptedText: string): string {
  if (!encryptedText) return "";
  try {
    const textParts = encryptedText.split(":");
    const ivHex = textParts.shift();
    if (!ivHex) return "";
    const iv = Buffer.from(ivHex, "hex");
    const encrypted = Buffer.from(textParts.join(":"), "hex");
    const decipher = crypto.createDecipheriv("aes-256-cbc", Buffer.from(ENCRYPTION_KEY, "hex"), iv);
    let decrypted = decipher.update(encrypted);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString();
  } catch (error) {
    console.error("[Crypto Helper] Decryption failed:", error);
    return "";
  }
}
