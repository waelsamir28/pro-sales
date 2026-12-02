import { describe, expect, it } from "vitest";
import { generateKeyPairSync, sign, createPublicKey } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { LICENSE_PUBLIC_KEY_PEM, licenseLocked, verifyActivationCode } from "@/lib/license";

const pair = generateKeyPairSync("ed25519");
const testPrivatePem = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const testPublicPem = pair.publicKey.export({ type: "spki", format: "pem" }).toString();

function makeCode(payload: object, privatePem = testPrivatePem) {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = sign(null, Buffer.from(body, "utf8"), privatePem).toString("base64url");
  return `${body}.${sig}`;
}
const id = "ABCDEF0123456789XYZ";
const now = new Date("2026-12-01T10:00:00Z");

describe("license codes", () => {
  it("accepts a valid 1-year code for this device", () => {
    const code = makeCode({ v: 1, id, plan: "1y", exp: "2027-12-01" });
    expect(verifyActivationCode(code, id, now, testPublicPem)).toEqual({ plan: "سنة واحدة", expires: "2027-12-01" });
  });
  it("accepts a lifetime code with no expiry", () => {
    const code = makeCode({ v: 1, id, plan: "lifetime", exp: null });
    expect(verifyActivationCode(code, id.toLowerCase(), now, testPublicPem)).toEqual({ plan: "مدى الحياة", expires: null });
  });
  it("rejects a code issued for another device", () => {
    const code = makeCode({ v: 1, id: "OTHERDEVICE0000000", plan: "2y", exp: "2028-12-01" });
    expect(() => verifyActivationCode(code, id, now, testPublicPem)).toThrow("لجهاز آخر");
  });
  it("rejects a tampered payload", () => {
    const good = makeCode({ v: 1, id, plan: "1y", exp: "2027-12-01" });
    const [, sig] = good.split(".");
    const forged = Buffer.from(JSON.stringify({ v: 1, id, plan: "lifetime", exp: null }), "utf8").toString("base64url");
    expect(() => verifyActivationCode(`${forged}.${sig}`, id, now, testPublicPem)).toThrow("غير صحيح");
  });
  it("rejects a code signed by another key", () => {
    const other = generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const code = makeCode({ v: 1, id, plan: "lifetime", exp: null }, other);
    expect(() => verifyActivationCode(code, id, now, testPublicPem)).toThrow("غير صحيح");
  });
  it("rejects an expired code", () => {
    const code = makeCode({ v: 1, id, plan: "1y", exp: "2026-11-30" });
    expect(() => verifyActivationCode(code, id, now, testPublicPem)).toThrow("انتهت صلاحية");
  });
  it("rejects malformed input", () => {
    expect(() => verifyActivationCode("", id, now, testPublicPem)).toThrow("غير صحيح");
    expect(() => verifyActivationCode("abc.def.ghi", id, now, testPublicPem)).toThrow("غير صحيح");
  });
  it("the shipped public key is a valid Ed25519 key and matches the support page", () => {
    expect(createPublicKey(LICENSE_PUBLIC_KEY_PEM).asymmetricKeyType).toBe("ed25519");
    const html = readFileSync("public/support/activate.html", "utf8");
    expect(html).toContain(LICENSE_PUBLIC_KEY_PEM.trim());
  });
});

describe("support page signer (round trip)", () => {
  it("issues three codes that the app accepts for the same device", async () => {
    const html = readFileSync("public/support/activate.html", "utf8");
    const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] || "";
    expect(script.length).toBeGreaterThan(0);
    // نشغّل سكربت الصفحة كما هو داخل سياق معزول، مع Web Crypto الحقيقي من Node
    const context = vm.createContext({ crypto: globalThis.crypto, TextEncoder, btoa, atob, Uint8Array, Date, JSON, Error, Promise });
    const createActivationCodes = vm.runInContext(`${script}\n;createActivationCodes`, context);
    const deviceId = "ab12-cd34-ef56-gh78";
    const issuedAt = new Date("2026-12-01T09:00:00Z");
    // اختبار بزوج مفاتيح مؤقت: الصفحة تتحقق من المفتاح العام الذي تمرّره، والتطبيق يتحقق بالمفتاح نفسه
    const codes = await createActivationCodes({ privateKeyPem: testPrivatePem, publicKeyPem: testPublicPem, deviceId, issuedAt });
    expect(codes.map((c: { plan: string }) => c.plan)).toEqual(["سنة واحدة", "سنتان", "مدى الحياة"]);
    expect(codes[0].expires).toBe("2027-12-01");
    expect(codes[1].expires).toBe("2028-12-01");
    expect(codes[2].expires).toBeNull();
    for (const item of codes) {
      expect(verifyActivationCode(item.code, deviceId, now, testPublicPem).plan).toBe(item.plan);
    }
    // كود مصدّر لجهاز لا يُقبل على جهاز آخر
    expect(() => verifyActivationCode(codes[0].code, "OTHER-DEVICE-0000", now, testPublicPem)).toThrow("لجهاز آخر");
  });
});

describe("subscription lock", () => {
  const day = (d: string) => new Date(`${d}T12:00:00Z`);
  it("locks an activated subscription after its last day", () => {
    expect(licenseLocked({ license: "active", licenseExpires: "2026-11-30" }, day("2026-12-01"))).toBe(true);
  });
  it("keeps the last day of the subscription open until 23:59:59 UTC", () => {
    expect(licenseLocked({ license: "active", licenseExpires: "2026-12-01" }, day("2026-12-01"))).toBe(false);
    expect(licenseLocked({ license: "active", licenseExpires: "2026-12-01" }, new Date("2026-12-02T00:00:00Z"))).toBe(true);
  });
  it("does not lock lifetime licenses (no expiry date)", () => {
    expect(licenseLocked({ license: "active", licenseExpires: "" }, day("2099-01-01"))).toBe(false);
  });
  it("does not lock an unactivated (trial) install", () => {
    expect(licenseLocked({ license: "", licenseExpires: "" }, day("2099-01-01"))).toBe(false);
    expect(licenseLocked(undefined, day("2099-01-01"))).toBe(false);
  });
  it("does not lock a subscription that is still running", () => {
    expect(licenseLocked({ license: "active", licenseExpires: "2027-06-01" }, day("2026-12-01"))).toBe(false);
  });
});
