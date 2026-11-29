import { describe, expect, it } from "vitest";
import { loadModuleSourceData } from "./ModuleSourceMappings";

describe("modül kaynak bağlantısı verileri", () => {
  it("etkin modüller alınamazsa kayıtlı bağlantıları korur ve nedeni bildirir", async () => {
    const request = async <T,>(path: string): Promise<T> => {
      if (path === "/studio/modules/active") throw new Error("İzin verilmedi (403)");
      return [{ id: "m1", moduleCode: "inventory", projectId: "p1" }] as T;
    };

    const result = await loadModuleSourceData("p1", "token", request);

    expect(result.mappings).toHaveLength(1);
    expect(result.moduleCodes).toEqual([]);
    expect(result.moduleError).toContain("İzin verilmedi (403)");
    expect(result.moduleError).toContain("Kayıtlı eşlemeler aşağıda gösteriliyor");
  });

  it("bağlantı listesi alınamazsa yükleme hatasını yukarı taşır", async () => {
    const request = async <T,>(path: string): Promise<T> => {
      if (path.includes("module-source-mappings")) throw new Error("Proje bulunamadı");
      return [] as T;
    };

    await expect(loadModuleSourceData("p1", "token", request)).rejects.toThrow("Proje bulunamadı");
  });
});
