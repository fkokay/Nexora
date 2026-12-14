import { describe, expect, it } from "vitest";
import { loadStandard } from "./purchasingStandardHarness";
import { restoreStandardPaymentTermRowActions } from "./paymentTermsPresentation";

describe("deployed payment term standard compatibility", () => {
  const original = loadStandard("customer-payment-terms").definition;
  function deployedV3() {
    const result = structuredClone(original);
    delete result.components.find(c => c.id === "liste")?.props?.rowActions;
    const edit = result.components.find(c => c.id === "duzenleDugmesi")!;
    edit.props = { ...edit.props, text: "Aç" };
    return result;
  }

  it("reuses the existing actions for v3, without replacing queries or explicit row actions", () => {
    const { components, queries } = deployedV3();
    const updated = restoreStandardPaymentTermRowActions(components, queries);
    expect(updated.find(c => c.id === "liste")?.props?.rowActions).toEqual(["duzenleDugmesi", "pasifDugmesi", "etkinDugmesi", "silDugmesi"]);
    expect(updated.find(c => c.id === "duzenleDugmesi")?.props?.text).toBe("Düzenle");
    expect(updated.find(c => c.id === "silDugmesi")).toBe(components.find(c => c.id === "silDugmesi"));
    expect(components.find(c => c.id === "liste")?.props?.rowActions).toBeUndefined();
    const explicit = original.components.map(c => c.id === "liste"
      ? { ...c, props: { ...c.props, rowActions: ["silDugmesi"] } } : c);
    const next = restoreStandardPaymentTermRowActions(explicit, original.queries);
    expect(next.find(c => c.id === "liste")).toBe(explicit.find(c => c.id === "liste"));
    expect(next.find(c => c.id === "komutlar")?.props?.hiddenCommands).toContain("open");
    expect(next.find(c => c.id === "liste")?.props?.rowOpenAction).toBe("duzenleDugmesi");
  });

  it("does not manufacture actions when a binding or confirmation is missing", () => {
    const { components, queries } = deployedV3();
    expect(restoreStandardPaymentTermRowActions(components, queries.filter(q => q.operation !== "tanim.vade.sil"))).toBe(components);
    const malformed = components.map(c => c.id === "silDugmesi" ? { ...c, props: { ...c.props, confirmEnabled: false } } : c);
    expect(restoreStandardPaymentTermRowActions(malformed, queries)).toBe(malformed);
  });
});
