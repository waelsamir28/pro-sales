import { describe, expect, it } from "vitest";
import { classifyCustomer, returnWithinPolicy, ageInDays, isDueBy, DAY_MS } from "@/lib/policies";

const now = new Date("2026-12-01T10:00:00Z");
const cfg = { vipThreshold: 10000, inactiveDays: 90 };

describe("classifyCustomer", () => {
  it("no sales means no segment", () => {
    expect(classifyCustomer({ yearNet: 0, lastSale: null }, cfg, now)).toBeNull();
  });
  it("bought long ago is inactive even with big spend", () => {
    expect(classifyCustomer({ yearNet: 50000, lastSale: new Date(now.getTime() - 120 * DAY_MS) }, cfg, now)).toBe("inactive");
  });
  it("recent and above threshold is vip", () => {
    expect(classifyCustomer({ yearNet: 10000, lastSale: new Date(now.getTime() - 5 * DAY_MS) }, cfg, now)).toBe("vip");
  });
  it("recent and below threshold is regular", () => {
    expect(classifyCustomer({ yearNet: 9999, lastSale: new Date(now.getTime() - 5 * DAY_MS) }, cfg, now)).toBe("regular");
  });
  it("threshold 0 disables vip", () => {
    expect(classifyCustomer({ yearNet: 1e9, lastSale: now }, { vipThreshold: 0, inactiveDays: 90 }, now)).toBe("regular");
  });
});

describe("returnWithinPolicy", () => {
  it("0 days means no limit", () => {
    expect(returnWithinPolicy(new Date(now.getTime() - 400 * DAY_MS), 0, now)).toBe(true);
  });
  it("inside the window is allowed", () => {
    expect(returnWithinPolicy(new Date(now.getTime() - 14 * DAY_MS), 14, now)).toBe(true);
  });
  it("after the window is not allowed", () => {
    expect(returnWithinPolicy(new Date(now.getTime() - 15 * DAY_MS), 14, now)).toBe(false);
  });
  it("age in days is floored", () => {
    expect(ageInDays(new Date(now.getTime() - 3.5 * DAY_MS), now)).toBe(3);
  });
});

describe("isDueBy", () => {
  it("empty date never shows", () => {
    expect(isDueBy("", "2026-12-08")).toBe(false);
  });
  it("due on or before horizon shows", () => {
    expect(isDueBy("2026-12-08", "2026-12-08")).toBe(true);
    expect(isDueBy("2026-11-20", "2026-12-08")).toBe(true);
  });
  it("later date does not show", () => {
    expect(isDueBy("2026-12-09", "2026-12-08")).toBe(false);
  });
});
