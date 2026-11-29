import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ModelComponent, ModelDefinition } from "./listPanelModel";
import { IMAGE_ADDRESS_INVALID } from "./imagePanelModel";
import { ImagePanel } from "./ImagePanel";

const def = (component: ModelComponent): ModelDefinition => ({ schemaVersion: 2, queries: [], components: [component] });
const render = (component: ModelComponent) => renderToString(<ImagePanel component={component} definition={def(component)} tokens={[]}
  onChange={() => {}} onRename={() => {}}/>);

describe("ImagePanel", () => {
  it("edits an address without offering an unavailable upload or data source", () => {
    const html = render({ id: "i1", type: "image", props: { value: "https://ornek.com/logo.png" } });
    expect(html).toContain('aria-label="Görselin adresi"');
    expect(html).not.toContain("dosya yükleme");
    expect(html).not.toContain("Kayıttaki resim");
    expect(html).not.toContain("Hangi alan?");
  });

  it("reports invalid legacy bindings and preserves them in the address field", () => {
    const html = render({ id: "i1", type: "image", props: { value: "{{kaynak.rows[0].resim}}" } });
    expect(html).toContain('value="{{kaynak.rows[0].resim}}"');
    expect(html).toContain(IMAGE_ADDRESS_INVALID);
  });

  it("shows Görsel for a nameless image", () => {
    expect(render({ id: "i1", type: "image", props: { value: "" } })).toContain("Görsel");
  });
});
