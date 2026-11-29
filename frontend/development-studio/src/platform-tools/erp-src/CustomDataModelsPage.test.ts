import { describe, expect, it } from "vitest";
import { toCode } from "./CustomDataModelsPage";

describe("veri modeli kodu", () => {
  it("Türkçe karakterleri ASCII snake_case biçimine çevirir", () => {
    expect(toCode("İş Emri Çağrısı" )).toBe("is_emri_cagrisi");
  });

  it("ad boşken kodu boş bırakır", () => {
    expect(toCode("   ")).toBe("");
  });
});
