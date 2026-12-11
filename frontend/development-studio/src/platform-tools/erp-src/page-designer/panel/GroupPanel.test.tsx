// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newFreeTemplateDefinition, newRecordTemplateDefinition, newListTemplateDefinition } from "../pageTemplates";
import { moveInGroup, removeFromGroup } from "./dialogsModel";
import { GROUP_NOTE, GroupPanel } from "./GroupPanel";
import type { ModelComponent, ModelDefinition } from "./listPanelModel";
import { TemplateInspector } from "./TemplateInspector";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const c = (id: string, type: string, props: ModelComponent["props"] = {}, children?: ModelComponent[]): ModelComponent =>
  ({ id, type, name: id, props, ...(children ? { children } : {}) });
const group = () => c("durum", "section", { slot: "dialog" }, [c("rozetTaslak", "badge", { text: "Taslak" }), c("rozetAcik", "badge", { text: "Onaylı" }),
  c("belgeZinciri", "text", { text: "Zincir metni" })]);
const page = (base = newListTemplateDefinition() as unknown as ModelDefinition): ModelDefinition => ({ ...base, components: [...base.components,
  c("pencere", "dialog", { slot: "dialogs", presentation: "dialog", title: "Sipariş", contains: ["durum", "islemler"] }), group(),
  c("islemler", "card", { slot: "dialog", title: "İşlemler", description: "Siparişin işlemleri", visibleWhen: "x == 1" }, [c("yenile", "button", { text: "Yenile" })])] });

let mounted: { root: Root; host: HTMLElement }[] = [];
afterEach(() => { mounted.forEach(({ root, host }) => { act(() => root.unmount()); host.remove(); }); mounted = []; });
function Harness({ initial, onChange }: { initial: ModelDefinition; onChange: (def: ModelDefinition) => void }) {
  const [def, setDef] = useState(initial);
  return <GroupPanel def={def} groupId="durum" onChange={(next) => { onChange(next); setDef(next); }}/>;
}
function mount(onChange: (def: ModelDefinition) => void) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted.push({ root, host });
  act(() => root.render(<Harness initial={page()} onChange={onChange}/>));
  return host;
}
const members = (host: HTMLElement) => [...host.querySelectorAll("[data-part='group-members'] li > span:first-child")].map((item) => item.textContent);

describe("GroupPanel (taslak 12)", () => {
  it("shows title, description, when, members in order and the allowed-types note", () => {
    const html = renderToString(<GroupPanel def={page()} groupId="durum" onChange={() => {}}/>);
    for (const label of ["Grup", "Başlık", "Açıklama", "Ne zaman görünsün", "Her zaman", "Üyeler"]) expect(html).toContain(label);
    expect(GROUP_NOTE).toBe("Grup içine eklenebilenler: rozet, başlık, metin, gösterge, uyarı, düğme, form, tablo, detay paneli, sekmeler.");
    expect(html).toContain(GROUP_NOTE);
    const host = mount(() => {});
    expect(members(host)).toEqual(["Taslak", "Onaylı", "Zincir metni"]);
  });

  it("edits customer detail fields and actions as ordered arrays through the template inspector", () => {
    const initial = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../../../../../../src/Hosts/AIERP.Api/SystemPages/Standards/customers.json"), "utf8")).definition as ModelDefinition;
    const card = initial.components.find((item) => item.id === "detayKarti")!;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    mounted.push({ root, host });
    const onChange = vi.fn<(def: ModelDefinition) => void>();
    const Harness = () => {
      const [def, setDef] = useState(initial);
      return <TemplateInspector component={def.components.find((item) => item.id === card.id)!} legacy={null}
        list={{ definition: def, catalog: null, catalogStatus: "ready", operationOf: () => undefined, isTenantAdmin: true, onChange: (next) => { onChange(next); setDef(next); } }} tokens={[]} onPlace={() => {}}/>;
    };
    act(() => root.render(<Harness/>));
    const fields = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Alt başlık alanları"]')!;
    const actions = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="Alt eylem düğmeleri"]')!;
    expect(fields.value).toBe((card.props.subtitleFields as string[]).join("\n"));
    expect(actions.value).toBe((card.props.actionIds as string[]).join("\n"));
    const write = (field: HTMLTextAreaElement, value: string) => act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    write(fields, "groupName\ncode");
    expect(onChange.mock.lastCall![0].components.find((item) => item.id === card.id)!.props.subtitleFields).toEqual(["groupName", "code"]);
    write(actions, "yeniSiparis\nyeniTeklif");
    expect(onChange.mock.lastCall![0].components.find((item) => item.id === card.id)!.props.actionIds).toEqual(["yeniSiparis", "yeniTeklif"]);
    write(actions, "geçersiz kod");
    expect(actions.getAttribute("aria-invalid")).toBe("true");
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("uses the given condition editor instead of Her zaman", () => {
    const html = renderToString(<GroupPanel def={page()} groupId="islemler" onChange={() => {}} visibility={<i className="kosul">koşul</i>}/>);
    expect(html).toContain("kosul");
    expect(html).not.toContain("Her zaman");
    expect(html).toContain("Siparişin işlemleri");
  });

  it("+ ekle offers only members that are valid on their own (no section, card, dialog; no empty form, tabs or detail panel)", () => {
    const options = (def: ModelDefinition) => {
      const html = renderToString(<GroupPanel def={def} groupId="durum" onChange={() => {}}/>);
      return [...html.matchAll(/<option value="([^"]+)"/g)].map((match) => match[1]);
    };
    expect(options(page())).toEqual(["badge", "heading", "text", "metric", "alert", "button"]);
    const withRead = { ...page(), queries: [{ id: "siparis", name: "siparis", kind: "read" as const, parameters: [], runOn: "load" as const }] };
    expect(options(withRead)).toEqual(["badge", "heading", "text", "metric", "alert", "button", "dataTable"]);
  });

  it("add, remove and move members through dialogsModel", () => {
    const onChange = vi.fn();
    const host = mount(onChange);
    // Sıralama sürükleyerek yapılır; klavyede Alt + ↑/↓ aynı işi görür.
    const row = [...host.querySelectorAll("[data-part='group-members'] li")].find((item) => item.textContent?.startsWith("Onaylı"))!;
    act(() => { row.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", altKey: true, bubbles: true })); });
    expect(onChange.mock.lastCall![0]).toEqual({ ...page(), components: moveInGroup(page().components, "durum", "rozetAcik", -1) });
    expect(members(host)).toEqual(["Onaylı", "Taslak", "Zincir metni"]);
    act(() => host.querySelector<HTMLButtonElement>("button[aria-label='Taslak kaldır']")!.click());
    expect(members(host)).toEqual(["Onaylı", "Zincir metni"]);
    expect(onChange.mock.lastCall![0].components).toEqual(removeFromGroup(moveInGroup(page().components, "durum", "rozetAcik", -1), "durum", "rozetTaslak"));
    const select = host.querySelector<HTMLSelectElement>("select[aria-label='Üye ekle']")!;
    act(() => { select.value = "alert"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    const kids = (onChange.mock.lastCall![0] as ModelDefinition).components.find((item) => item.id === "durum")!.children as ModelComponent[];
    expect(kids.map((item) => item.type)).toEqual(["badge", "text", "alert"]);
  });

  it("writes title and description", () => {
    const onChange = vi.fn();
    const host = mount(onChange);
    const input = [...host.querySelectorAll<HTMLLabelElement>("label")].find((label) => label.textContent?.startsWith("Başlık"))!.querySelector("input")!;
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Durum"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    expect((onChange.mock.lastCall![0] as ModelDefinition).components.find((item) => item.id === "durum")!.props.title).toBe("Durum");
  });

  it("TemplateInspector opens the group panel for a group in a window (list and record card)", () => {
    for (const def of [page(), page(newRecordTemplateDefinition() as unknown as ModelDefinition)]) {
      const component = def.components.find((item) => item.id === "durum")!;
      const record = def.template && (def.template as { name: string }).name === "record"
        ? { def, catalog: null, onChange: () => {}, onSelect: () => {} } : null;
      const html = renderToString(<TemplateInspector component={component} legacy={null} tokens={[]} onPlace={() => {}} record={record}
        list={{ definition: def, catalog: null, catalogStatus: "ready", onChange: () => {} } as never}/>);
      expect(html).toContain(GROUP_NOTE);
    }
  });

  it("TemplateInspector opens the group panel on a free page's window with its visibility editor; a disabled list makes it read-only", () => {
    const def = page(newFreeTemplateDefinition() as unknown as ModelDefinition);
    const component = def.components.find((item) => item.id === "durum")!;
    const free = { def, catalog: null, onChange: () => {}, onSelect: () => {}, visibility: (id: string) => <i className="kosul">{`koşul ${id}`}</i> };
    const html = renderToString(<TemplateInspector component={component} legacy={null} tokens={[]} onPlace={() => {}} free={free}
      list={{ definition: def, catalog: null, catalogStatus: "ready", onChange: () => {} } as never}/>);
    expect(html).toContain(GROUP_NOTE);
    expect(html).toContain("koşul durum");
    const listPage = page();
    const locked = renderToString(<TemplateInspector component={listPage.components.find((item) => item.id === "durum")!} legacy={null} tokens={[]} onPlace={() => {}}
      list={{ definition: listPage, catalog: null, catalogStatus: "ready", disabled: true, onChange: () => {} } as never}/>);
    expect(locked).toMatch(/<select[^>]*aria-label="Üye ekle"[^>]*disabled/);
  });
});
