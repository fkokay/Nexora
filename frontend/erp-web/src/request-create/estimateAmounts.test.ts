import { describe, expect, it } from "vitest";
import { estimatedLineAmount, formatEstimateAmount } from "./estimateAmounts";

const amount = (quantity: string, price?: string, stockItemId = "s1", unitCode = "PAK") =>
  estimatedLineAmount({ stockItemId, unitCode, quantity, estimatedUnitPrice: price });

describe("purchase request estimate arithmetic", () => {
  it("preserves all entered quantity and unit price decimals with no float rounding", () => {
    expect(formatEstimateAmount(amount("0.1234", "0.1234")!, "tr")).toBe("0,01522756");
    expect(formatEstimateAmount(amount("10000000000000.9999", "10")!, "en")).toBe("100,000,000,000,009.999");
    expect(formatEstimateAmount(amount("0.1", "0.2")! + amount("0.2", "0.1")!, "en")).toBe("0.04");
  });
  it("shows an explicit zero but excludes blank, invalid, unselected and zero-quantity rows", () => {
    expect(amount("2", "0")).toBe(0n);
    expect(amount("2")).toBeNull();
    expect(amount("2", "")).toBeNull();
    expect(amount("2", "-1")).toBeNull();
    expect(amount("2", "0.00001")).toBeNull();
    expect(amount("0", "2")).toBeNull();
    expect(amount("2", "2", "")).toBeNull();
    expect(amount("2", "2", "s1", "")).toBeNull();
  });
});
