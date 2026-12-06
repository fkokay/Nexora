import { describe, expect, it, vi } from "vitest";
import { api } from "../erpApi";
import { bindingOf, runTransition } from "./documentApi";

vi.mock("../erpApi", () => ({ api: vi.fn() }));

describe("satinalma.siparis Belge bağı", () => {
  it("onayla ve iptal düğmeleri sunucudaki approve ve cancel uçlarına gider", async () => {
    const binding = bindingOf("satinalma.siparis")!;
    vi.mocked(api).mockResolvedValue({} as never);
    await runTransition(binding, "o-1", "onayla", null, "t");
    await runTransition(binding, "o-1", "iptal", "Yanlış tedarikçi", "t");
    expect(vi.mocked(api).mock.calls.map(([url, , init]) => `${init?.method} ${url}`)).toEqual([
      "POST /api/purchasing/orders/o-1/approve", "POST /api/purchasing/orders/o-1/cancel"]);
    expect(JSON.parse(String(vi.mocked(api).mock.calls[1][2]?.body))).toMatchObject({ reason: "Yanlış tedarikçi" });
  });
});
