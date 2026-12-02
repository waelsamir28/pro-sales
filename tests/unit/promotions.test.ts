import { describe, expect, it } from "vitest";
import { priceLines, type PromotionRule } from "@/lib/promotions";
import { moveId, applyHomeOrder } from "@/components/extras/store";

const buyFree: PromotionRule = { id: 1, name: "عرض", productId: 7, kind: "buy_free", buyQty: 2, freeQty: 1, bundlePrice: 0, active: true };
const bundle: PromotionRule = { id: 2, name: "باقة", productId: 8, kind: "bundle", buyQty: 3, freeQty: 0, bundlePrice: 25, active: true };

describe("priceLines", () => {
  it("buy 2 get 1 free: 3 pieces cost 2", () => {
    const map = priceLines([{ productId: 7, quantity: 3, price: 10 }], [buyFree]);
    expect(map.get(7)?.total).toBe(20);
  });
  it("buy 2 get 1 free: 6 pieces cost 4 (two free)", () => {
    expect(priceLines([{ productId: 7, quantity: 6, price: 10 }], [buyFree]).get(7)?.total).toBe(40);
  });
  it("buy 2 get 1 free: 2 pieces give no discount", () => {
    expect(priceLines([{ productId: 7, quantity: 2, price: 10 }], [buyFree]).has(7)).toBe(false);
  });
  it("bundle: 3 for 25 with 4 pieces = 25 + 1 at full price", () => {
    expect(priceLines([{ productId: 8, quantity: 4, price: 10 }], [bundle]).get(8)?.total).toBe(35);
  });
  it("bundle not applied when it costs more than normal", () => {
    expect(priceLines([{ productId: 8, quantity: 3, price: 5 }], [bundle]).has(8)).toBe(false);
  });
  it("inactive rules and other products are ignored", () => {
    expect(priceLines([{ productId: 7, quantity: 3, price: 10 }], [{ ...buyFree, active: false }]).size).toBe(0);
    expect(priceLines([{ productId: 9, quantity: 3, price: 10 }], [buyFree]).size).toBe(0);
  });
});

describe("home order", () => {
  it("moveId places the dragged id before the target", () => {
    expect(moveId(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
    expect(moveId(["a", "b", "c"], "a", "c")).toEqual(["b", "a", "c"]);
  });
  it("applyHomeOrder keeps unknown items at the end", () => {
    const list = [{ id: "x" }, { id: "y" }, { id: "z" }];
    expect(applyHomeOrder(list, ["z", "x"]).map(i => i.id)).toEqual(["z", "x", "y"]);
  });
});
