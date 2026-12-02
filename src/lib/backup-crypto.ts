// اقتراح 4: تشفير النسخ الاحتياطي AES-256-GCM + بصمة SHA-256
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export interface EncryptedBackup { algorithm: "AES-256-GCM"; iv: string; data: string; checksum: string }

export function checksumOf(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function encryptBackup(plainText: string, key: string): EncryptedBackup {
  const keyBuffer = createHash("sha256").update(key).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyBuffer, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    algorithm: "AES-256-GCM",
    iv: iv.toString("base64"),
    data: Buffer.concat([encrypted, tag]).toString("base64"),
    checksum: checksumOf(plainText),
  };
}

export function decryptBackup(payload: EncryptedBackup, key: string): string {
  const keyBuffer = createHash("sha256").update(key).digest();
  const iv = Buffer.from(payload.iv, "base64");
  const combined = Buffer.from(payload.data, "base64");
  const tag = combined.subarray(combined.length - 16);
  const encrypted = combined.subarray(0, combined.length - 16);
  const decipher = createDecipheriv("aes-256-gcm", keyBuffer, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  if (checksumOf(plain) !== payload.checksum) throw new Error("بصمة النسخة المشفرة غير متطابقة");
  return plain;
}
