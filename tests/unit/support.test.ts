import { describe, expect, it } from "vitest";
import { generateKeyPairSync, sign } from "node:crypto";
import { verifyActivationCode, verifySupportCode } from "@/lib/license";

const pair = generateKeyPairSync("ed25519");
const privatePem = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const publicPem = pair.publicKey.export({ type: "spki", format: "pem" }).toString();
function makeCode(payload: object, key = privatePem) {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${sign(null, Buffer.from(body, "utf8"), key).toString("base64url")}`;
}
const id = "ABCDEF0123456789XYZ";
const now = new Date("2026-12-01T10:00:00Z");

describe("support codes (technical settings)", () => {
  it("accepts a support code for this device", () => {
    expect(() => verifySupportCode(makeCode({ v: 1, id, purpose: "support", exp: null }), id, now, publicPem)).not.toThrow();
  });
  it("rejects a support code issued for another device", () => {
    expect(() => verifySupportCode(makeCode({ v: 1, id: "OTHER", purpose: "support", exp: null }), id, now, publicPem)).toThrow();
  });
  it("rejects an expired support code", () => {
    expect(() => verifySupportCode(makeCode({ v: 1, id, purpose: "support", exp: "2026-11-30" }), id, now, publicPem)).toThrow();
  });
  it("rejects a code signed by a different key", () => {
    const other = generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    expect(() => verifySupportCode(makeCode({ v: 1, id, purpose: "support", exp: null }, other), id, now, publicPem)).toThrow();
  });
  it("rejects a tampered code", () => {
    const code = makeCode({ v: 1, id, purpose: "support", exp: null });
    const tampered = Buffer.from(JSON.stringify({ v: 1, id, purpose: "support", exp: "2099-01-01" }), "utf8").toString("base64url") + code.slice(code.indexOf("."));
    expect(() => verifySupportCode(tampered, id, now, publicPem)).toThrow();
  });
  it("a support code cannot activate the license", () => {
    expect(() => verifyActivationCode(makeCode({ v: 1, id, purpose: "support", exp: null }), id, now, publicPem)).toThrow();
  });
  it("an activation code cannot unlock technical settings", () => {
    expect(() => verifySupportCode(makeCode({ v: 1, id, plan: "lifetime", exp: null }), id, now, publicPem)).toThrow();
  });
});
