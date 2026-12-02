import { describe, expect, it } from "vitest";
import { validatePasswordStrength, validatePin, MIN_PASSWORD_LENGTH } from "@/lib/password";
import { checksumOf, encryptBackup, decryptBackup } from "@/lib/backup-crypto";
import { normalizePhone, buildMessage } from "@/lib/notifications";
import { parsePageParams, paginate } from "@/lib/pagination";
import { hashPassword, verifyPassword, hashPin, verifyPin } from "@/lib/auth";
import { MAX_ATTEMPTS, LOCK_MS, attemptKey } from "@/lib/rate-limit";

describe("password policy", () => {
  it("يرفض كلمات المرور القصيرة أو الضعيفة", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
    expect(validatePasswordStrength("abc12")).not.toBeNull();
    expect(validatePasswordStrength("abcdefgh")).not.toBeNull();
    expect(validatePasswordStrength("password")).not.toBeNull();
    expect(validatePasswordStrength("12345678")).not.toBeNull();
    expect(validatePasswordStrength("cashyou123")).not.toBeNull();
  });

  it("يقبل كلمة مرور قوية تحوي حروفاً وأرقاماً", () => {
    expect(validatePasswordStrength("Shop2026secure")).toBeNull();
  });

  it("يتحقق من الرقم السري السريع (4-6 أرقام)", () => {
    expect(validatePin("1234")).toBeNull();
    expect(validatePin("123456")).toBeNull();
    expect(validatePin("123")).not.toBeNull();
    expect(validatePin("12a4")).not.toBeNull();
  });
});

describe("hashing", () => {
  it("يتحقق من كلمة المرور والرقم السري بعد التجزئة", () => {
    const hash = hashPassword("Shop2026secure");
    expect(verifyPassword("Shop2026secure", hash)).toBe(true);
    expect(verifyPassword("wrong", hash)).toBe(false);
    const pin = hashPin("4321");
    expect(verifyPin("4321", pin)).toBe(true);
    expect(verifyPin("0000", pin)).toBe(false);
    expect(verifyPin("4321", null)).toBe(false);
  });
});

describe("rate limit keys", () => {
  it("يضبط الحد وزمن القفل", () => {
    expect(MAX_ATTEMPTS).toBe(5);
    expect(LOCK_MS).toBe(15 * 60 * 1000);
    expect(attemptKey("1.2.3.4", "Admin")).toBe(attemptKey("1.2.3.4", "admin"));
  });
});

describe("backup encryption", () => {
  const key = "a-test-backup-key-with-enough-length";

  it("يشفّر ثم يفك التشفير إلى النص الأصلي", () => {
    const plain = JSON.stringify({ products: [{ name: "شاي" }], total: 1250.5 });
    const encrypted = encryptBackup(plain, key);
    expect(encrypted.algorithm).toBe("AES-256-GCM");
    expect(encrypted.data).not.toContain("شاي");
    expect(decryptBackup(encrypted, key)).toBe(plain);
  });

  it("يفشل فك التشفير بمفتاح خاطئ أو عند التلاعب بالبيانات", () => {
    const encrypted = encryptBackup("secret", key);
    expect(() => decryptBackup(encrypted, "wrong-key-value-that-is-long-enough")).toThrow();
    const tampered = { ...encrypted, data: encrypted.data.slice(0, -2) + (encrypted.data.endsWith("AA") ? "BB" : "AA") };
    expect(() => decryptBackup(tampered, key)).toThrow();
  });

  it("يحسب بصمة SHA-256 ثابتة", () => {
    expect(checksumOf("abc")).toBe(checksumOf("abc"));
    expect(checksumOf("abc")).not.toBe(checksumOf("abd"));
    expect(checksumOf("abc")).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe("notifications", () => {
  it("يطبّع أرقام الهاتف المصرية إلى صيغة دولية", () => {
    expect(normalizePhone("01222355769")).toBe("201222355769");
    expect(normalizePhone("+20 122 235 5769")).toBe("201222355769");
  });

  it("يبني نص رسالة القسط بالبيانات", () => {
    const message = buildMessage("installmentReminder", { amount: 500, dueDate: "2026-12-10", number: 42, storeName: "PRO SALES" });
    expect(message).toContain("500");
    expect(message).toContain("2026-12-10");
  });
});

describe("pagination", () => {
  it("يقرأ الصفحة ويحدّ حجمها", () => {
    const params = parsePageParams(new URLSearchParams("page=3&pageSize=1000"), 25, 200);
    expect(params.page).toBe(3);
    expect(params.pageSize).toBe(200);
    expect(params.offset).toBe(400);
  });

  it("يقسم الصفوف إلى صفحات", () => {
    const result = paginate([1, 2, 3, 4, 5], 2, 2);
    expect(result.rows).toEqual([3, 4]);
    expect(result.total).toBe(5);
    expect(result.pageCount).toBe(3);
  });
});
