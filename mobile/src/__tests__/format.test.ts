import { describe, expect, it } from "@jest/globals";
import { fromPaise, money, toPaise, label, when } from "@/lib/format";

describe("money (paise → ₹, Indian grouping)", () => {
  it.each([
    [0, "₹0"], [5, "₹0.05"], [100, "₹1"], [14950, "₹149.50"], [100000, "₹1,000"],
    [12345678, "₹1,23,456.78"], [1000000000, "₹1,00,00,000"], [-2500, "-₹25"],
  ])("%p → %p", (p, out) => expect(money(p)).toBe(out));
  it("handles missing values", () => expect(money(null)).toBe("—"));
});

describe("toPaise (user input → integer paise)", () => {
  it.each([["250", 25000], ["249.5", 24950], ["249.50", 24950], ["0.99", 99], [" 1,200 ", 120000], ["7", 700]])(
    "%p → %p", (s, p) => expect(toPaise(s)).toBe(p));
  it.each(["", "abc", "1.234", "-5", "1e3", "12.", ".5", "₹100"])("rejects %p", (s) => expect(toPaise(s)).toBeNull());
  it("round-trips with fromPaise", () => {
    for (const p of [1, 99, 100, 24950, 123456]) expect(toPaise(fromPaise(p))).toBe(p);
  });
  it("avoids floating point errors", () => expect(toPaise("19.99")).toBe(1999)); // 19.99 * 100 = 1998.9999… in floats
});

describe("labels and dates", () => {
  it("humanises enum values", () => expect(label("ready_for_collection")).toBe("Ready for collection"));
  it("formats dates without locale APIs", () => expect(when("2026-12-15T05:07:00Z", false)).toMatch(/^1[45] Dec 2026$/));
});
