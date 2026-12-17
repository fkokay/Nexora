import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../erpApi";
import { DocumentTemplate } from "./DocumentTemplate";
import { layoutDocumentTemplate, type BelgeComponent } from "./documentTemplateModel";

vi.mock("../erpApi", () => ({ api: vi.fn() }));
vi.mock("../authApi", () => ({ authenticatedFetch: vi.fn() }));
const mockedApi = vi.mocked(api);
const DOC = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CUSTOMER = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ITEM = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const PROJECT = { id: "dddddddd-dddd-dddd-dddd-dddddddddddd", code: "QA-PRJ-9041", name: "Paketleme Hattı & Montaj" };
const EARLIER = { id: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee", code: "QA-PRJ-0001", name: "Önceki proje" };
const fields = [{ code: "projectId", label: "Proje", type: "lookup", required: false, optionsOperation: "proje.listele" }];
const lineColumns = [
  { code: "stockItemId", label: "Stok", type: "lookup", required: true, optionsOperation: "stok.kart.listele" },
  { code: "description", label: "Açıklama", type: "text", required: true },
  { code: "quantity", label: "Miktar", type: "number", required: true },
  { code: "unitPrice", label: "Birim fiyat", type: "number", required: true },
];
const totals = { currencyCode: "TRY", subtotal: 250, discountTotal: 0, taxTotal: 0, grandTotal: 250, vat: [] };
const cases = [
  { document: "satis.siparis", standard: "sales-order-document", base: "/api/sales/orders", entity: "order", actor: "customer", date: "orderDate" },
  { document: "satinalma.siparis", standard: "purchase-order-document", base: "/api/purchasing/orders", entity: "order", actor: "supplier", date: "orderDate" },
  { document: "satis.teklif", standard: "sales-quote-document", base: "/api/sales/quotes", entity: "quote", actor: "customer", date: "quoteDate" },
  { document: "satinalma.fatura", standard: "purchase-invoice-document", base: "/api/purchasing/standalone-invoices", entity: "invoice", actor: "supplier", date: "invoiceDate" },
] as const;

afterEach(() => { cleanup(); vi.resetAllMocks(); });

function arrange(config: typeof cases[number], delayedInitial = false, forceError = false) {
  const raw = { [config.entity]: {
    id: DOC, code: "QA-BELGE", invoiceNumber: "QA-BELGE", [config.actor + "Id"]: CUSTOMER, [config.actor + "Name"]: "QA Cari",
    [config.date]: "2026-12-11", currencyCode: "TRY", status: "Draft", rowVersion: "AAAA",
    projectId: EARLIER.id, projectCode: EARLIER.code, projectName: EARLIER.name,
    lines: [{ lineNumber: 1, stockItemId: ITEM, stockItemCode: "QA-STOK", description: "QA hizmet", expenseAccountId: ITEM, quantity: 2, unitCode: "EA", unitPrice: 125, subtotal: 250, lineSubtotal: 250, discountAmount: 0, taxAmount: 0, vatRate: 0, lineTotal: 250, total: 250 }],
  }, amounts: totals, allowedTransitions: [], activity: [], activityStartedLate: false };
  let finishInitial: (rows: typeof PROJECT[]) => void = () => {};
  let initialWaiting = delayedInitial;
  const initial = new Promise<typeof PROJECT[]>((resolvePromise) => { finishInitial = resolvePromise; });
  let denied = forceError;
  mockedApi.mockImplementation((async (path: string, _token?: string, init?: RequestInit) => {
    if (path === "/api/document-models/" + config.document) return { code: config.document, fields, lineColumns, states: [], transitions: [], fills: {} };
    if (path === config.base + "/" + DOC + "/document") return raw;
    if (path.endsWith("/custom-fields")) return [];
    if (path.includes("/preview") || path.endsWith("/calculate")) return { ...totals, lines: [], amounts: totals, taxes: [] };
    if (path === config.base + "/" + DOC && init?.method === "PUT") return { id: DOC };
    if (path.startsWith("/api/projects/lookup?")) {
      const q = new URL(path, "http://fixture.invalid").searchParams.get("q");
      if (denied) { denied = false; throw new Error("Proje okuma yetkisi gerekli."); }
      if (q === "" && initialWaiting) { initialWaiting = false; return initial; }
      // The initial 100-code-capped list deliberately doesn't contain the target.
      if (q === PROJECT.code || q === PROJECT.name) return [PROJECT];
      return q === "" ? [EARLIER] : [];
    }
    throw new Error("Unexpected fixture request: " + path);
  }) as never);
  const standardPath = resolve(process.cwd(), "../../src/Hosts/AIERP.Api/SystemPages/Standards", config.standard + ".json");
  const standard = JSON.parse(readFileSync(standardPath, "utf8")) as { definition: { components: BelgeComponent[] } };
  render(<DocumentTemplate document={config.document} layout={layoutDocumentTemplate(standard.definition.components)}
    orderId={DOC} token="company-token" isPreview={false} title={config.standard} />);
  return finishInitial;
}

const getProject = () => screen.findByRole("combobox", { name: "Proje" }) as Promise<HTMLInputElement>;

describe("project selection in official document layouts", () => {
  it.each(cases)("finds and persists the exact project in $standard", async (config) => {
    arrange(config);
    const picker = await getProject();
    expect(picker.value).toBe(EARLIER.name);
    fireEvent.click(picker);
    fireEvent.change(picker, { target: { value: config.actor === "supplier" ? PROJECT.name : PROJECT.code } });
    const option = await screen.findByRole("option", { name: PROJECT.code + " · " + PROJECT.name });
    fireEvent.click(option);
    expect(picker.value).toBe(PROJECT.code + " · " + PROJECT.name);
    expect(mockedApi).toHaveBeenCalledWith(
      "/api/projects/lookup?q=" + encodeURIComponent(config.actor === "supplier" ? PROJECT.name : PROJECT.code) + "&page=1&pageSize=20",
      "company-token",
    );
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(mockedApi.mock.calls.some(([path, , init]) => path === config.base + "/" + DOC && init?.method === "PUT")).toBe(true));
    const write = mockedApi.mock.calls.find(([path, , init]) => path === config.base + "/" + DOC && init?.method === "PUT");
    expect(JSON.parse(String(write?.[2]?.body))).toMatchObject({ projectId: PROJECT.id });
  });

  it.each([cases[2], cases[3]])("preserves or explicitly clears the prior $standard assignment", async (config) => {
    arrange(config);
    const picker = await getProject();
    expect(picker.value).toBe(EARLIER.name);
    const posted = () => mockedApi.mock.calls.filter(([path, , init]) => path === config.base + "/" + DOC && init?.method === "PUT");
    fireEvent.change(screen.getByLabelText("Miktar (satır 1)"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(JSON.parse(String(posted()[0][2]?.body))).toMatchObject({ projectId: EARLIER.id });
    await waitFor(() => expect(mockedApi.mock.calls.filter(([path]) => path === config.base + "/" + DOC + "/document")).toHaveLength(2));
    const reopened = await getProject();
    expect(reopened.value).toBe(EARLIER.name);
    fireEvent.click(screen.getByRole("button", { name: "Temizle" }));
    expect(reopened.value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(posted()).toHaveLength(2));
    expect(JSON.parse(String(posted()[1][2]?.body))).toMatchObject({ projectId: null });
  });

  it("keeps the remote project match when an earlier unfiltered response arrives late", async () => {
    const finishInitial = arrange(cases[0], true);
    const picker = await getProject();
    fireEvent.click(picker);
    fireEvent.change(picker, { target: { value: PROJECT.code } });
    const option = await screen.findByRole("option", { name: PROJECT.code + " · " + PROJECT.name });
    await act(async () => { finishInitial([EARLIER]); });
    expect(screen.queryByRole("option", { name: EARLIER.code + " · " + EARLIER.name })).toBeNull();
    fireEvent.click(option);
    expect(picker.value).toBe(PROJECT.code + " · " + PROJECT.name);
  });

  it("does not clear the saved project if the lookup is denied", async () => {
    arrange(cases[1], false, true);
    const picker = await getProject();
    fireEvent.click(picker);
    expect(await screen.findByText("Proje okuma yetkisi gerekli.")).toBeTruthy();
    expect(picker.value).toBe(EARLIER.name);
    fireEvent.keyDown(picker, { key: "Escape" });
    expect(picker.value).toBe(EARLIER.name);
  });
});
