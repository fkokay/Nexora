import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { INSPECTOR_SECTIONS, InspectorShell } from "./InspectorShell";

describe("InspectorShell", () => {
  it("renders the shared sections in the documented order", () => {
    const html = renderToString(<InspectorShell label="Miktar" type="Alan" what={<span>Seçili satır › Miktar</span>}
      behavior={<span>Görünürlük</span>} appearance={<span>Normal</span>} advanced={<span>Ham ifade</span>}/>);
    const order = [...html.matchAll(/data-inspector-section="([^"]+)"/g)].map((match) => match[1]);
    expect(order).toEqual(["what", "behavior", "appearance", "advanced"]);
    expect(INSPECTOR_SECTIONS).toEqual(["Ne gösterir", "Davranış", "Görünüm", "Gelişmiş"]);
  });

  it("keeps raw expressions inside the collapsed advanced section", () => {
    const html = renderToString(<InspectorShell label="Miktar" type="Alan" what={<span>Seçili satır › Miktar</span>}
      advanced={<code>{"{{satir.miktar}}"}</code>}/>);
    const advancedAt = html.indexOf("Gelişmiş");
    expect(advancedAt).toBeGreaterThan(-1);
    expect(html.indexOf("{{satir.miktar}}" )).toBeGreaterThan(advancedAt);
    expect(html).toContain("<details>");
  });
});
