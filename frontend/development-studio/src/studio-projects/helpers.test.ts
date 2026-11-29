import { describe, expect, it } from "vitest";
import { projectAccessLabel } from "./helpers";

describe("proje erişim rolleri", () => {
  it("proje yetkilerini firma rollerinden ayıran adlarla gösterir", () => {
    expect(projectAccessLabel("Viewer")).toBe("Proje okuyucusu");
    expect(projectAccessLabel("Contributor")).toBe("Proje katkıcısı");
    expect(projectAccessLabel("Maintainer")).toBe("Proje yöneticisi");
    expect(projectAccessLabel("TenantAdmin")).toBe("Firma yöneticisi");
  });
});
