// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.hoisted(() => vi.fn());
vi.mock("../erp-src/authApi", () => ({ authenticatedFetch: fetchMock }));
import AutomaticRules from "./AutomaticRules";
import type { Trigger } from "../erp-src/business-rules/types";
import type { WorkflowDefinition } from "../erp-src/workflows/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const catalog: Trigger[] = [{ code: "project.task-completed", label: "Proje görevi tamamlandı", description: "", fields: [{ code: "plannedHours", label: "Planlanan saat", type: "number" }] }];
const flow = (status: string): WorkflowDefinition => ({ id: "wf1", code: "gorev-onayi", name: "Görev onayı", description: null, version: 1, status, steps: [{ name: "Yönetici onayı", approverRole: "TenantAdmin" }], createdAt: "", updatedAt: "" });
let definitions: WorkflowDefinition[];
let calls: { url: string; method: string; body?: unknown }[];
let root: Root | null = null;
let host: HTMLDivElement | null = null;

beforeEach(() => {
  definitions = [];
  calls = [];
  fetchMock.mockImplementation(async (url: string, _token: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method, body });
    if (url === "/api/workflows/definitions" && method === "GET") return new Response(JSON.stringify(definitions));
    if (url === "/api/workflows/definitions" && method === "POST") {
      const created = { ...flow("Draft"), ...(body as object) } as WorkflowDefinition;
      definitions = [created];
      return new Response(JSON.stringify(created), { status: 201 });
    }
    if (url.endsWith("/wf1/publish") && method === "POST") {
      definitions = [flow("Published")];
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  });
});
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });

async function mount(canPublishWorkflows: boolean, canWriteWorkflows = true) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  function Harness() {
    const [workflows, setWorkflows] = useState<WorkflowDefinition[]>([]);
    const reload = async () => { const fresh = [...definitions]; setWorkflows(fresh); return { rules: [], workflows: fresh }; };
    return <AutomaticRules token="t" document="Genel" rules={[]} workflows={workflows} catalog={catalog} canWrite canPublish canWriteWorkflows={canWriteWorkflows} canPublishWorkflows={canPublishWorkflows} reload={reload}/>;
  }
  await act(async () => { root!.render(<Harness/>); });
  return host;
}
const button = (el: HTMLElement, text: string) => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;
const click = async (element: Element) => act(async () => { (element as HTMLElement).click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
const setInput = async (el: HTMLElement, label: string, value: string) => {
  const input = [...el.querySelectorAll("label")].find((item) => item.textContent?.includes(label))?.querySelector("input") as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
};

describe("AutomaticRules inline workflow path", () => {
  it("creates and publishes a workflow, then selects it in the rule form", async () => {
    const el = await mount(true);
    await click(button(el, "Kural ekle"));
    expect(el.textContent).toContain("Yayımlanmış akış yok");
    expect(el.textContent).toContain("Planlanan saat En az “8” ise");
    expect(el.textContent).not.toContain("GreaterThanOrEqual");
    await click(button(el, "Yeni akış"));
    await setInput(el, "Akış kodu", "gorev-onayi");
    await setInput(el, "Ad", "Görev onayı");
    await click(button(el, "Taslağı kaydet"));
    expect(calls.map((call) => [call.url, call.method])).toEqual([
      ["/api/workflows/definitions", "POST"], ["/api/workflows/definitions/wf1/publish", "POST"],
    ]);
    expect((el.querySelector('select[aria-label="Başlatılacak akış"]') as HTMLSelectElement).value).toBe("gorev-onayi");
    expect(el.textContent).toContain("Yeni akış oluşturuldu, yayımlandı ve kurala seçildi.");
  });

  it("keeps a created workflow as a selected draft when the user cannot publish it", async () => {
    const el = await mount(false);
    await click(button(el, "Kural ekle"));
    await click(button(el, "Yeni akış"));
    await setInput(el, "Akış kodu", "gorev-onayi");
    await setInput(el, "Ad", "Görev onayı");
    await click(button(el, "Taslağı kaydet"));
    expect(calls.map((call) => call.url)).toEqual(["/api/workflows/definitions"]);
    expect((el.querySelector('select[aria-label="Başlatılacak akış"]') as HTMLSelectElement).value).toBe("gorev-onayi");
    expect(el.textContent).toContain("kuralı yayımlamak için önce iş akışını yayımlama yetkisi olan bir kullanıcı");
    await setInput(el, "Kural kodu", "gorev-kontrolu");
    await setInput(el, "Ad", "Görev kontrolü");
    await click(button(el, "Taslağı kaydet"));
    expect(calls.find((call) => call.url === "/api/business-rules/" && call.method === "POST")?.body).toMatchObject({ code: "gorev-kontrolu", workflowCode: "gorev-onayi" });
  });

  it("explains when workflow creation permission is missing", async () => {
    const el = await mount(false, false);
    await click(button(el, "Kural ekle"));
    const create = button(el, "Yeni akış");
    expect(create.disabled).toBe(true);
    expect(el.textContent).toContain("Yeni akış oluşturmak için iş akışları yazma izni gerekir");
  });
});
