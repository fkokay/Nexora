import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { CommandProvider } from '../commands/CommandProvider';
import { ConfirmDialogHost } from '../confirmDialog';
import { KeepAliveViews } from '../WorkspaceComponents';
import TenantCustomPage from '../TenantCustomPage';
import { OPEN_PAGE_EVENT, setPageParams, type WorkspaceOpenRequest } from '../pageNavigation';
import catalog from './inventoryStockOperations.fixture.json';
import journalCatalog from './financeJournalVouchersOperations.fixture.json';

// "Yeni stok kartı" standart tanımı (inventory-stock-create.json) gerçek çalışma zamanıyla çizilir; API sahte yanıtlar döner.
// Sayfa `{{sayfa.parametre.id}}` okur: boşsa yeni kart, doluysa o kart düzenlenir (Stok Kartları listesinin Aç komutu).

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));
vi.mock('../authApi', async (load) => ({ ...(await load<typeof import('../authApi')>()), authenticatedFetch: async () => new Response('image', { status: 200 }) }));

type Operation = (typeof catalog.operations)[number];
type Definition = { schemaVersion: number; components: { id: string; type: string; props?: Record<string, unknown> }[]; queries: { id: string; operation: string }[] };

const KEY = 'inventory-stock-create';
// Vitest runs from frontend/erp-web.
const standardPath = resolve(process.cwd(), `../../src/Hosts/AIERP.Api/SystemPages/Standards/${KEY}.json`);
const standard = JSON.parse(readFileSync(standardPath, 'utf8')) as { screenKey: string; title: string; definition: Definition };

const S1 = '11111111-0000-0000-0000-000000000001';
const S2 = '11111111-0000-0000-0000-000000000002';
const U1 = 'cccccccc-0000-0000-0000-000000000001';
const NEW = '11111111-0000-0000-0000-0000000000aa';
const LEDGER_ACCOUNTS = '/api/finance/general-ledger/accounts';
const ledgerChartOperation = journalCatalog.operations.find((operation) => operation.name === 'finans.muhasebe.hesap.listele')! as unknown as Operation;
const ledgerAccounts = [
  { id: 'ledger-01', code: '150.01', name: 'Hammadde hesabı', isActive: true },
  { id: 'ledger-02', code: '600.01', name: 'Yurt içi satışlar', isActive: true },
  { id: 'ledger-03', code: '620.01', name: 'Satışların maliyeti', isActive: true },
  { id: 'ledger-04', code: '600.99', name: 'Eski satış hesabı', isActive: false },
];

const jwt = (role: string) => `x.${btoa(JSON.stringify({ sub: 'u1', role })).replace(/=+$/, '')}.y`;

const card = (id: string, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, code, name, barcode: `869${code}`, unitCode: 'ADET', category: 'Kırtasiye', minimumStock: 10, isActive: true, createdAt: '2026-01-01T00:00:00Z',
  rowVersion: `rv-${code}`, trackingMode: 'None', procurementLeadTimeDays: 3, manufacturingLeadTimeDays: 0, purchaseListPrice: 5, salesListPrice: 8,
  priceCurrencyCode: 'TRY', purchaseVatPercent: 20, salesVatPercent: 20, exciseTaxPercent: 0, communicationTaxPercent: 0,
  purchaseDiscountPercent: 0, salesDiscountPercent: 0, maximumStock: 100, reorderPoint: 15, safetyStock: 5, netWeight: null, grossWeight: null,
  length: null, width: null, height: null, productImageUrl: null, purchaseAccountCode: null, salesAccountCode: null, costAccountCode: null,
  marketplaceProductId: null, parentStockItemId: null, isVariantParent: false, withholdingTaxPercent: 0, stampTaxPercent: 0, ...extra,
});

type Call = { url: string; method: string; body?: string };
let calls: Call[] = [];
let operations: Operation[] = catalog.operations;
/** Bir sonraki eşleşen isteği hataya çeviren kurallar (yöntem + yol öneki). */
let failures: { method: string; url: string; status: number; error: string; exact?: boolean }[] = [];
/** Verilirse kart özel alan değerleri okuması bu söz çözülene kadar bekler (kaynak okuması yükleniyor durumu). */
let valuesGate: Promise<void> | null = null;
let navigations: WorkspaceOpenRequest[] = [];
/** Kategoriler okuması (pencereden eklenen kategori sonraki okumada gelir). */
let categories: { id: string; name: string; isActive: boolean }[] = [];
const unit = (code: string, name: string) => ({ id: `u-${code}`, code, name, eInvoiceCode: null, decimalPlaces: 0, isActive: true, usageCount: 0 });
const rate = (percent: number, extra: Record<string, unknown> = {}) => ({ id: `v-${percent}`, code: `KDV${percent}`, name: `Oran ${percent}`, percent, isDefaultSales: false, isDefaultPurchase: false, defaultText: '—', isActive: true, usageCount: 0, ...extra });
/** Varsayılan oranlar bilerek listenin ilk satırı değildir. */
const standardRates = () => [rate(20), rate(18, { isDefaultSales: true }), rate(10, { isDefaultPurchase: true }), rate(8, { isActive: false })];
let vatRates = standardRates();
let unitConversions = [{ id: U1, unitCode: 'KOLI', factorToBase: 12 }];
/** Kayıtlı S1 kartına eklenen alanlar. */
let cardExtra: Record<string, unknown> = {};
const onNavigate = (event: Event) => { navigations.push((event as CustomEvent<WorkspaceOpenRequest>).detail); };

function respond(url: string, method: string, body?: string): unknown {
  if (method === 'GET' && /^\/api\/stock\/items\/[^/?]+\/images$/.test(url)) return [{ id: 'm1', contentType: 'image/png', isMain: true }];
  const [path] = url.split('?');
  if (method === 'GET') {
    if (path === LEDGER_ACCOUNTS) return ledgerAccounts;
    if (path === '/api/stock/categories') return categories;
    if (path === '/api/tenant-settings/operations') return { tenantId: 't1', allowNegativeStock: false, updatedByUserId: null, updatedAt: null, rowVersion: 'o1' };
    if (path === '/api/stock/items/custom-fields') {
      return [{ id: 'd1', code: 'RENK', label: 'Renk', dataType: 'Text', maxLength: 40, version: 1, isRequired: false, isActive: true }];
    }
    if (path === '/api/stock/units') return [unit('ADET', 'Adet'), unit('KOLI', 'Koli'), unit('PK', 'Paket')];
    if (path === '/api/stock/vat-rates') return vatRates;
    if (path === `/api/stock/items/${S1}`) return card(S1, 'KLM', 'Kalem', cardExtra);
    if (path === `/api/stock/items/${S2}`) return card(S2, 'DFT', 'Defter');
    if (/^\/api\/stock\/items\/[^/]+\/units$/.test(path)) return { baseUnitCode: 'ADET', conversions: unitConversions };
    if (/^\/api\/stock\/items\/[^/]+\/custom-fields$/.test(path)) {
      const value = path.includes(S2) ? 'Sarı' : 'Mavi';
      return [{ definitionId: 'd1', code: 'RENK', label: 'Renk', dataType: 'Text', maxLength: 40, definitionVersion: 1, isRequired: false, value }];
    }
    if (/^\/api\/stock\/items\/[^/]+\/variants$/.test(path)) return [];
    if (path === '/api/manufacturing/boms') return [{ id: 'b1', code: 'RC-1', name: 'Kalem reçetesi', productStockItemId: S1, productName: 'Kalem', productTrackingMode: 'None', outputQuantity: 1, isActive: true, orderCount: 2, rowVersion: 'b' }];
  } else {
    if (path === '/api/stock/items' && method === 'POST') return { ...card(S2, 'YENI', 'Yeni'), id: NEW };
    if (path === '/api/stock/categories' && method === 'POST') {
      const created = { id: `k${categories.length + 1}`, name: 'Hammadde', isActive: true, createdAt: '2026-11-29T00:00:00Z' };
      categories = [...categories, created];
      return created;
    }
    if (path === `/api/stock/items/${S1}` && method === 'PUT') return card(S1, 'KLM', 'Kalem');
    if (/^\/api\/stock\/items\/[^/]+\/units$/.test(path) && method === 'POST') {
      const created = { id: 'u-new', unitCode: 'PK', factorToBase: 6 };
      unitConversions = [...unitConversions, created];
      return created;
    }
    if (/^\/api\/stock\/items\/[^/]+\/units\/[^/]+$/.test(path) && method === 'PUT') {
      const id = path.split('/').at(-1);
      const values = JSON.parse(body ?? '{}');
      unitConversions = unitConversions.map((item) => item.id === id ? { ...item, ...values } : item);
      return unitConversions.find((item) => item.id === id);
    }
    if (/^\/api\/stock\/items\/[^/]+\/units\/[^/]+$/.test(path) && method === 'DELETE') {
      unitConversions = unitConversions.filter((item) => item.id !== path.split('/').at(-1));
      return null;
    }
    if (/^\/api\/stock\/items\/[^/]+\/custom-fields$/.test(path) && method === 'PUT') return [];
  }
  throw new Error(`unexpected ${method} ${url}`);
}

/** `id` verilirse sayfa o kartı düzenler (listenin Aç komutunun parametresi), verilmezse yeni kart açar. */
function setup(id?: string, role = 'TenantAdmin', source = 'standard', origin?: string) {
  setPageParams(KEY, { ...(id ? { id } : {}), ...(origin ? { stockList: origin } : {}) });
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    if (endpoint === `/api/system-pages/${KEY}/published`) {
      return {
        id: 'sp-create', code: `@${KEY}`, name: standard.title, description: null, revision: 1, forms: [],
        rights: { view: true, insert: true, update: true, delete: true }, screenKey: KEY, source, standardVersion: 1,
        definitionJson: JSON.stringify(definition),
      };
    }
    if (endpoint === '/api/custom-pages/erp-operations') return { operations };
    const method = init?.method ?? 'GET';
    calls.push({ url: endpoint, method, body: typeof init?.body === 'string' ? init.body : undefined });
    const failure = failures.find((rule) => rule.method === method && (rule.exact ? endpoint.split('?')[0] === rule.url : endpoint.startsWith(rule.url)));
    if (failure) {
      failures = failures.filter((rule) => rule !== failure);
      throw Object.assign(new Error(failure.error), { status: failure.status, serverError: failure.error });
    }
    if (valuesGate && method === 'GET' && /^\/api\/stock\/items\/[^/]+\/custom-fields$/.test(endpoint)) await valuesGate;
    return respond(endpoint, method, typeof init?.body === 'string' ? init.body : undefined);
  });
  return render(
    <CommandProvider>
      <ActionBar locale="tr" />
      <KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey={KEY} token={jwt(role)} onOpenLegacy={() => {}} /></KeepAliveViews>
      <ConfirmDialogHost />
    </CommandProvider>,
  );
}

const T = { timeout: 10000 };
const command = (id: string) => screen.getByRole('toolbar').querySelector<HTMLElement>('[data-command="' + id + '"]')!;
const ready = (id: string) => waitFor(() => expect(command(id).getAttribute('aria-disabled')).not.toBe('true'), T);
const writes = () => calls.filter((call) => call.method !== 'GET');
const gets = (path: string) => calls.filter((call) => call.method === 'GET' && call.url.split('?')[0] === path);
const input = (id: string) => document.getElementById(`page-input-${id}`) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.change(input(id), { target: { value } });
const settle = (ms = 30) => new Promise((done) => setTimeout(done, ms));
const selector = (id: string) => document.getElementById(`page-input-${id}`) as HTMLButtonElement;
const openOptions = async (id: string) => {
  const trigger = await waitFor(() => {
    const element = selector(id);
    expect(element?.tagName).toBe('BUTTON');
    expect(element.getAttribute('aria-haspopup')).toBe('listbox');
    expect(element.disabled).toBe(false);
    return element;
  }, T);
  fireEvent.click(trigger);
  return screen.findByRole('listbox', { name: trigger.getAttribute('aria-label')! }, T);
};
const choose = async (id: string, option: RegExp | string) => {
  const list = await openOptions(id);
  fireEvent.click(await within(list).findByRole('option', { name: option }, T));
  expect(selector(id).getAttribute('aria-expanded')).toBe('false');
};
const selectedLabel = (id: string) => document.getElementById(selector(id).getAttribute('aria-describedby')!.split(' ')[0])?.textContent;
const tab = (name: string) => screen.getByRole('tab', { name: new RegExp(`^${name}`) });
const ctrlS = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 's', ctrlKey: true });
const title = () => document.querySelector('.page-shell-sr-title, .list-v2-title h1')?.textContent;
const renk = () => screen.getByLabelText('Renk') as HTMLInputElement;
/** Yeni kart: sayfa yüklenir, Kaydet hazır olur. */
const openNew = async (origin?: string) => {
  setup(undefined, 'TenantAdmin', 'standard', origin);
  await waitFor(() => expect(input('kod')).toBeTruthy(), T);
  await ready('save');
  // Readiness is observable in the actual dropdown, not through a native select's options.
  const list = await openOptions('anaBirim');
  expect(await within(list).findByRole('option', { name: /^ADET/ }, T)).toBeTruthy();
  fireEvent.keyDown(screen.getByRole('combobox', { name: 'Ana birim ara' }), { key: 'Escape' });
  expect(selector('anaBirim').getAttribute('aria-expanded')).toBe('false');
};
/** Kayıtlı kart: kaynak okumaları (kart, özel alan değerleri) yüklenir. */
const openCard = async (id = S1, role = 'TenantAdmin') => {
  setup(id, role);
  await waitFor(() => expect(input('ad').value).toBe(id === S1 ? 'Kalem' : 'Defter'), T);
  fireEvent.click(tab('Özel alanlar'));
  await waitFor(() => expect(renk().value).toBe(id === S1 ? 'Mavi' : 'Sarı'), T);
  fireEvent.click(tab('Genel'));
  await ready('save');
};

/** Eski biçim: kayıttan sonra gizli "Sayfa aç" düğmesi (afterSaveButton) listeye döner; aynen çalışmalıdır. */
function legacyDefinition(): Definition {
  const legacy = structuredClone(standard.definition);
  const bar = legacy.components.find((component) => component.type === 'actionBar')!;
  const props = { ...bar.props };
  for (const key of ['afterSaveAction', 'afterSavePageCode', 'afterSaveTarget', 'afterSaveRefresh']) delete props[key];
  bar.props = { ...props, afterSaveButton: 'listeyeDon' };
  legacy.components.push({ id: 'listeyeDon', type: 'button', props: { text: 'Stok kartları listesi', actionType: 'page', pageCode: '@inventory-stock', target: 'sameTab' } });
  return legacy;
}
let definition: Definition = standard.definition;

beforeEach(() => {
  definition = standard.definition;
  calls = []; failures = []; valuesGate = null; operations = catalog.operations; navigations = []; api.mockReset();
  vatRates = standardRates(); cardExtra = {};
  unitConversions = [{ id: U1, unitCode: 'KOLI', factorToBase: 12 }];
  categories = [{ id: 'k1', name: 'Kırtasiye', isActive: true }, { id: 'k0', name: 'Eski', isActive: false }];
  window.addEventListener(OPEN_PAGE_EVENT, onNavigate);
});
afterEach(() => {
  for (let open = screen.queryByRole('alertdialog'); open; open = screen.queryByRole('alertdialog')) fireEvent.click(within(open).getAllByRole('button')[0]);
  cleanup();
  window.removeEventListener(OPEN_PAGE_EVENT, onNavigate);
  setPageParams(KEY, {});
});

describe("Stock editor visual states", () => {
  it("keeps the saved card title and code without repeating header facts", async () => {
    await openCard();
    const heading = screen.getByRole("region", { name: "Kalem" });
    expect(heading.textContent).toContain("KLM");
    expect(heading.querySelector(".tenant-page-record-header-fields")).toBeNull();
    expect(screen.getByRole("button", { name: "Kategori" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ana birim" })).toBeTruthy();
  });

  it.each(["Goods", "Service"])("adapts the published %s editor without dropping custom facts or exposing Seçin as an option", async (itemKind) => {
    cardExtra = { itemKind, category: null };
    definition = {
      ...standard.definition, components: standard.definition.components.map((component) =>
        component.id === "kartOzeti" ? {
          ...component, props: { ...component.props, fields: [...((component.props?.fields as string[] | undefined) ?? []), "Özel not=Korunacak"] },
        } : component),
    };
    setup(S1, "TenantAdmin", "override");
    const heading = await screen.findByRole("region", { name: "Kalem" }, T);
    await waitFor(() => expect(input("ad").value).toBe("Kalem"), T);
    expect(heading.textContent).toContain("KLM");
    expect(within(heading).getByText("Korunacak")).toBeTruthy();
    expect(heading.querySelectorAll("dt")).toHaveLength(1);
    const plus = screen.getByRole("button", { name: "Yeni kategori" });
    expect(plus.closest(".stock-category-field")?.contains(selector("kategori"))).toBe(true);
    expect(plus.textContent).toBe("");
    expect(selector("kategori").textContent).toBe("Seçin");
    const options = await openOptions("kategori");
    expect(within(options).queryByRole("option", { name: "Seçin" })).toBeNull();
    expect(within(options).getByRole("option", { name: "Kırtasiye" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Kategori ara" }), { key: "Escape" });
    expect(selector("anaBirim").textContent).toBe("ADET · Adet");
    fireEvent.click(plus);
    expect(await screen.findByRole("dialog", { name: "Yeni kategori" }, T)).toBeTruthy();
    expect(writes()).toEqual([]);
  });

  it("keeps default choices, puts category creation beside the field, and explains unavailable sections", async () => {
    await openNew();
    expect(input("kartTuru").value).toBe("Mal");
    expect(input("kartTuru").readOnly).toBe(true);
    for (const [name, label, labels, selected] of [
      ["takipTuru", "Lot / seri takibi", ["Yok", "Lot", "Seri"], "Yok"],
    ] as const) {
      const field = input(name);
      expect(field.textContent).toBe(selected);
      fireEvent.click(field);
      expect(within(screen.getByRole("listbox", { name: label })).getAllByRole("option").map((option) => option.textContent)).toEqual(labels);
      expect(screen.queryByRole("button", { name: /seçimini temizle/ })).toBeNull();
      fireEvent.keyDown(screen.getByRole("combobox", { name: label + " ara" }), { key: "Escape" });
    }
    for (const [id, label] of [["kategori", "Kategori"], ["anaBirim", "Ana birim"]]) {
      expect(selector(id).textContent).toBe("Seçin");
      const menu = await openOptions(id);
      expect(within(menu).queryByRole("option", { name: "Seçin" })).toBeNull();
      fireEvent.keyDown(screen.getByRole("combobox", { name: label + " ara" }), { key: "Escape" });
    }
    const plus = screen.getByRole("button", { name: "Yeni kategori" });
    expect(plus.closest(".stock-category-field")).not.toBeNull();
    expect(plus.textContent).toBe("");
    fireEvent.click(tab("Birimler"));
    expect(screen.getByRole("region", { name: "Birim dönüşümleri" }).textContent).toContain("ana birim katsayısı");
    fireEvent.click(tab("Varyantlar ve reçeteler"));
    expect(within(screen.getByRole("tabpanel", { name: "Varyantlar ve reçeteler" })).getByText(/Stok kartını kaydettikten sonra/)).toBeTruthy();
    expect(writes()).toEqual([]);
  });
});

describe("Stock price and tax input layout", () => {
  it("keeps all five logistics values numeric with existing units, nullable zero, and four decimals", async () => {
    await openCard();
    fireEvent.click(tab("Lojistik ve muhasebe"));
    const panel = screen.getByRole("tabpanel", { name: "Lojistik ve muhasebe" });
    expect(panel.querySelectorAll(".has-side-labels")).toHaveLength(0);
    expect(panel.querySelectorAll(".tenant-page-form-card-grid.is-cols-3")).toHaveLength(2);
    for (const [id, unit] of [
      ["netAgirlik", "kg"], ["brutAgirlik", "kg"], ["uzunluk", "cm"], ["genislik", "cm"], ["yukseklik", "cm"],
    ]) {
      const field = input(id);
      expect(field.type).toBe("number");
      expect(field.min).toBe("0");
      expect(field.step).toBe("0.0001");
      expect(field.closest(".stock-price-amount")?.textContent).toBe(unit);
      expect(field.getAttribute("aria-description")).toBe(unit);
      type(id, "0");
      expect(field.value).toBe("0");
      type(id, "12.3456");
      expect(field.value).toBe("12.3456");
      type(id, "");
      expect(field.value).toBe("");
    }
    expect(writes()).toEqual([]);
  });

  it("keeps the standard bindings, four decimal steps, and validation in the opt-in editor layout", async () => {
    await openCard();
    fireEvent.click(tab("Fiyat ve vergi"));
    const panel = screen.getByRole("tabpanel", { name: "Fiyat ve vergi" });
    expect(panel.querySelectorAll(".has-side-labels")).toHaveLength(0);
    expect(panel.querySelectorAll(".tenant-page-form-card-grid.is-cols-3")).toHaveLength(2);
    const sale = input("satisFiyati");
    expect(sale.type).toBe("number");
    expect(sale.step).toBe("0.0001");
    expect(sale.min).toBe("0");
    expect(sale.value).toBe("8");
    expect(sale.closest(".stock-price-amount")?.textContent).toBe("TRY");
    expect(input("satisKdv").classList.contains("nx-find-select-trigger")).toBe(true);
    type("fiyatParaBirimi", "eur");
    expect(input("fiyatParaBirimi").value).toBe("EUR");
    expect(sale.closest(".stock-price-amount")?.textContent).toBe("EUR");
    type("satisFiyati", "12.3405");
    expect(sale.value).toBe("12.3405");
    type("satisIndirimi", "101");
    fireEvent.blur(input("satisIndirimi"));
    expect(input("satisIndirimi").getAttribute("aria-invalid")).toBe("true");
    expect(writes()).toEqual([]);
  });
});

describe('Yeni stok kartı standart tanımı', { timeout: 30000 }, () => {
  it('uses only operations from the catalog fixture', () => {
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
  });

  it('header says Yeni stok kartı for a new card and Stok kartı <code> for a saved one', async () => {
    await openNew();
    expect(title()).toBe('Stok kart\u0131');
    expect(screen.getByRole('region', { name: 'Yeni Stok kart\u0131' })).toBeTruthy();
    expect(gets(`/api/stock/items/${S1}`)).toEqual([]);
    // Başlık bileşenleri gövdede tekrarlanmaz.
    expect(screen.queryByRole('heading', { level: 2, name: 'Yeni Stok kart\u0131' })).toBeNull();
    cleanup();
    await openCard();
    await waitFor(() => expect(title()).toBe('Stok kartı'), T);
    expect(screen.queryByRole('heading', { level: 2, name: 'Stok kartı' })).toBeNull();
  });

  // Düz özellikli standart (afterSaveAction) ve eski düğmeli tanım (afterSaveButton) aynı gezinmeyi verir.
  for (const [variant, make] of [['', () => standard.definition], [' (legacy afterSaveButton)', legacyDefinition]] as const) {
  it(`yeni then save posts exactly one card and returns to the list${variant}`, async () => {
    definition = make();
    await openNew();
    await waitFor(() => expect(tab('Genel').getAttribute('aria-selected')).toBe('true'), T);
    expect(input('kod').value).toBe('');
    type('kod', 'yeni-1');
    type('ad', 'Yeni kart');
    await choose('anaBirim', /^ADET/);
    ctrlS();
    await waitFor(() => expect(writes().length).toBeGreaterThan(0), T);
    await settle(100);
    expect(writes().filter((call) => call.method === 'PUT')).toEqual([]);
    const posts = writes().filter((call) => call.url === '/api/stock/items' && call.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0].body!)).toMatchObject({ code: 'YENI-1', name: 'Yeni kart', unitCode: 'ADET', customFields: {} });
    // Eski ekran gibi: kayıttan sonra Stok Kartları listesine dönülür ve liste yenilenir; form bir sonraki kart için boşalır.
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toEqual({ page: 'inventory-stock', params: {}, replace: true, from: KEY, refresh: true, keepParams: true });
    await waitFor(() => expect(input('kod').value).toBe(''), T);
    expect(input('ad').value).toBe('');
    // Aynı değerlerle ikinci bir kart oluşturulmaz: boş form kaydedilmez.
    ctrlS();
    await settle(100);
    expect(writes().filter((call) => call.url === '/api/stock/items' && call.method === 'POST')).toHaveLength(1);
  });
  }

  it('opened card saves PUT with source rowVersion and custom field PUT', async () => {
    await openCard();
    type('ad', 'Kalem (mavi)');
    fireEvent.click(tab('Özel alanlar'));
    fireEvent.change(renk(), { target: { value: 'Kırmızı' } });
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes()).toHaveLength(2), T);
    const put = writes()[0];
    expect(put).toMatchObject({ method: 'PUT', url: `/api/stock/items/${S1}` });
    expect(JSON.parse(put.body!)).toMatchObject({ id: S1, code: 'KLM', name: 'Kalem (mavi)', barcode: '869KLM', rowVersion: 'rv-KLM', maximumStock: 100 });
    expect(writes()[1]).toEqual({ method: 'PUT', url: `/api/stock/items/${S1}/custom-fields`, body: '{"values":{"RENK":"Kırmızı"}}' });
    await waitFor(() => expect(navigations.map((request) => request.page)).toEqual(['inventory-stock']), T);
    expect(writes().filter((call) => call.method === 'POST')).toEqual([]);
  });

  it('save while a source read loads writes nothing', async () => {
    let release = () => {};
    valuesGate = new Promise((done) => { release = done; });
    setup(S1);
    await waitFor(() => expect(input('ad').value).toBe('Kalem'), T);
    await waitFor(() => expect(gets(`/api/stock/items/${S1}/custom-fields`)).toHaveLength(1), T);
    type('ad', 'Kalem (mavi)');
    ctrlS();
    await screen.findByText('Kaynak kayıt yükleniyor; biraz sonra yeniden deneyin.', {}, T);
    expect(writes()).toEqual([]);
    release();
    fireEvent.click(tab('Özel alanlar'));
    await waitFor(() => expect(renk().value).toBe('Mavi'), T);
    ctrlS();
    await waitFor(() => expect(writes()).toHaveLength(2), T);
    expect(writes().map((call) => `${call.method} ${call.url}`)).toEqual([`PUT /api/stock/items/${S1}`, `PUT /api/stock/items/${S1}/custom-fields`]);
  });

  it('unit table adds and deletes conversions through the unit window', async () => {
    await openCard();
    fireEvent.click(tab('Birimler'));
    const grid = await screen.findByRole('table', { name: 'Birim dönüşümleri' }, T);
    expect(grid.closest('.tenant-page-embedded-grid')).not.toBeNull();
    await within(grid).findByText('KOLI', {}, T);
    fireEvent.click(within(screen.getByRole('group', { name: 'Birim dönüşümü işlemleri' })).getByRole('button', { name: 'Yeni' }));
    const dialog = await screen.findByRole('dialog', { name: 'Birim ekle' }, T);
    await choose('yeniBirimKodu', /^PK/);
    type('yeniBirimKatsayisi', '6');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Birim ekle' }));
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    expect(writes()[0]).toMatchObject({ method: 'POST', url: `/api/stock/items/${S1}/units` });
    expect(JSON.parse(writes()[0].body!)).toEqual({ unitCode: 'PK', factorToBase: 6 });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Birim ekle' })).toBeNull(), T);
    await within(grid).findByText('PK', {}, T);
    const conversionRow = within(grid).getByText('KOLI').closest('tr')!;
    fireEvent.click(within(conversionRow).getByRole('button', { name: 'Sil' }));
    fireEvent.click(within(await screen.findByRole('alertdialog', {}, T)).getByRole('button', { name: 'Onayla' }));
    await waitFor(() => expect(writes()).toHaveLength(2), T);
    expect(writes()[1]).toMatchObject({ method: 'DELETE', url: `/api/stock/items/${S1}/units/${U1}` });
    await waitFor(() => expect(within(grid).queryByText('KOLI')).toBeNull(), T);
    expect(within(grid).getByText('PK')).toBeTruthy();
  });

  it('tenant user gating', async () => {
    operations = catalog.operations.map((operation) => ['stok.kart.sil', 'stok.kart.birimEkle', 'stok.kart.birimSil'].includes(operation.name)
      ? { ...operation, allowed: false } : operation);
    await openCard(S1, 'TenantUser');
    fireEvent.click(tab('Birimler'));
    const tools = await screen.findByRole('group', { name: 'Birim dönüşümü işlemleri' }, T);
    const addUnit = within(tools).getByRole('button', { name: 'Yeni' });
    expect(addUnit.hasAttribute('disabled') || addUnit.getAttribute('aria-disabled') === 'true').toBe(true);
    expect(screen.queryByRole('button', { name: 'Satır ekle' })?.hasAttribute('disabled') ?? true).toBe(true);
    expect(command('save').getAttribute('aria-disabled')).not.toBe('true');
    fireEvent.click(tab('Genel'));
    type('ad', 'Kalem 2');
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes().some((call) => call.method === 'PUT' && call.url === `/api/stock/items/${S1}`)).toBe(true), T);
    expect(writes().filter((call) => call.url.includes('/units'))).toEqual([]);
  });

  it('recipes are read only with product filter', async () => {
    await openNew();
    await settle(400);
    // Yeni kartın reçetesi yoktur: süzgeçsiz reçete listesi hiç okunmaz.
    expect(gets('/api/manufacturing/boms')).toEqual([]);
    cleanup();
    await openCard();
    await waitFor(() => expect(gets('/api/manufacturing/boms')).toHaveLength(1), T);
    expect(gets('/api/manufacturing/boms')[0].url).toBe(`/api/manufacturing/boms?productStockItemId=${S1}`);
    fireEvent.click(tab('Varyantlar ve re\u00e7eteler'));
    expect(await screen.findByText('Kalem reçetesi', {}, T)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Satır ekle' })).toBeNull();
  });

  it('renders the two standard child grids with independent compact controls and read-only refresh', async () => {
    await openCard();
    fireEvent.click(tab('Varyantlar ve re\u00e7eteler'));
    const variants = await screen.findByRole('region', { name: /^Varyantlar$/ }, T);
    const recipes = await screen.findByRole('region', { name: /^Reçeteler$/ }, T);
    expect(await within(variants).findByText('Bu kartın varyantı yok.', {}, T)).toBeTruthy();
    expect(await within(recipes).findByText('Kalem reçetesi', {}, T)).toBeTruthy();
    expect(within(variants).queryByText('Pivot görünümü')).toBeNull();
    expect(within(recipes).getByRole('button', { name: /^Excel$/ })).toBeTruthy();
    expect(within(recipes).getByLabelText('Görünüm ayarları')).toBeTruthy();
    expect(document.querySelectorAll('.tenant-page-embedded-grid .advanced-grid-count')).toHaveLength(0);
    const variantReads = gets(`/api/stock/items/${S1}/variants`).length;
    const recipeReads = gets('/api/manufacturing/boms').length;
    fireEvent.click(within(recipes).getByRole('button', { name: 'Yenile' }));
    await waitFor(() => expect(gets('/api/manufacturing/boms')).toHaveLength(recipeReads + 1), T);
    expect(gets(`/api/stock/items/${S1}/variants`)).toHaveLength(variantReads);
    expect(writes()).toEqual([]);
  });

  it('preserves customized stock grid controls and applies only the record frame', async () => {
    setup(S1, 'TenantAdmin', 'tenant');
    fireEvent.click(await screen.findByRole('tab', { name: 'Varyantlar ve reçeteler' }, T));
    expect(await screen.findByText('Kalem reçetesi', {}, T)).toBeTruthy();
    const panel = screen.getByRole('tabpanel', { name: 'Varyantlar ve reçeteler' });
    expect(panel.querySelector('.tenant-page-embedded-grid')).toBeNull();
    expect(panel.querySelectorAll('.tenant-page-data-grid.nx-record-grid-frame')).toHaveLength(2);
    // UI defaults must not convert a published firm's own form fields to new standard-only dropdowns.
    expect(input('anaBirim').tagName).toBe('SELECT');
    expect(input('kategori').tagName).toBe('SELECT');
  });

  it.each(['standard', 'legacyButton'])('opens a locked Hizmet draft and saves back to its list (%s)', async (variant) => {
    if (variant === 'legacyButton') definition = legacyDefinition();
    await openNew('inventory-services');
    expect(input('kartTuru').value).toBe('Hizmet');
    expect(input('kartTuru').readOnly).toBe(true);
    expect(screen.queryByRole('combobox', { name: /Kart türü/ })).toBeNull();
    expect(input('takipTuru')).toBeNull();
    expect(input('barkod')).toBeNull();
    expect(input('minimumStok')).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Genel' })).toBeNull();
    expect(screen.queryByText('Negatif stok kuralı')).toBeNull();
    expect(screen.getByRole('region', { name: 'Yeni hizmet kartı' })).toBeTruthy();
    type('kod', 'HZM-1');
    type('ad', 'Montaj');
    await choose('anaBirim', /^ADET/);
    await ready('save');
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes().length).toBeGreaterThan(0), T);
    const posted = JSON.parse(writes()[0].body!);
    expect(posted).toMatchObject({ itemKind: 'Service', trackingMode: 'None' });
    expect(posted.barcode ?? null).toBeNull();
    await waitFor(() => expect(navigations).toContainEqual(expect.objectContaining({ page: 'inventory-services', refresh: true, keepParams: true })), T);
  });

  it('keeps the service origin for Yeni and Kaydet ve yeni', async () => {
    await openNew('inventory-services');
    fireEvent.click(command('new'));
    await waitFor(() => expect(navigations).toContainEqual(expect.objectContaining({ page: KEY, params: { stockList: 'inventory-services' } })), T);
    type('kod', 'HZM-2'); type('ad', 'Saha bakımı');
    await choose('anaBirim', /^ADET/);
    await ready('save');
    fireEvent.keyDown(input('ad'), { key: 'F2', ctrlKey: true });
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    await waitFor(() => expect(input('ad').value).toBe(''), T);
    expect(input('kartTuru').value).toBe('Hizmet');
    expect(navigations.some(({ page }) => page === 'inventory-services')).toBe(false);
  });

  it('falls back to a locked Mal for an unknown origin and leaves without writing on Vazgeç', async () => {
    await openNew('https://external.invalid');
    expect(input('kartTuru').value).toBe('Mal');
    expect(input('kartTuru').readOnly).toBe(true);
    expect(input('barkod')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Vazgeç' }));
    await waitFor(() => expect(navigations).toContainEqual(expect.objectContaining({ page: 'inventory-stock', keepParams: true })), T);
    expect(writes()).toEqual([]);
  });

  it.each(['standard', 'override'])('hides the persisted service barcode without clearing it (%s)', async (source) => {
    cardExtra = { itemKind: 'Service', barcode: '8690000000999', minimumStock: 0, maximumStock: null, reorderPoint: null, safetyStock: 0 };
    setup(S1, 'TenantAdmin', source, 'inventory-stock');
    await waitFor(() => {
      expect(input('ad')?.value).toBe('Kalem');
      expect(input('barkod')).toBeNull();
      expect(input('kartTuru').value).toBe('Hizmet');
      expect(input('kartTuru').readOnly).toBe(true);
    }, T);
    type('ad', 'Periyodik bakım hizmeti');
    await ready('save');
    fireEvent.click(command('save'));
    await waitFor(() => {
      const put = writes().find((call) => call.method === 'PUT' && call.url === `/api/stock/items/${S1}`);
      expect(JSON.parse(put?.body ?? '{}')).toMatchObject({
        itemKind: 'Service', barcode: '8690000000999', rowVersion: 'rv-KLM', name: 'Periyodik bakım hizmeti',
      });
    }, T);
  });

  it('clearing an optional field on edit', async () => {
    await openCard();
    expect(input('barkod').value).toBe('869KLM');
    expect(input('maksimumStok').value).toBe('100');
    type('barkod', '');
    type('maksimumStok', '');
    ctrlS();
    await waitFor(() => expect(writes().some((call) => call.method === 'PUT' && call.url === `/api/stock/items/${S1}`)).toBe(true), T);
    const body = JSON.parse(writes().find((call) => call.method === 'PUT' && call.url === `/api/stock/items/${S1}`)!.body!) as Record<string, unknown>;
    // Boşaltılan isteğe bağlı metin (null kabul eden üye) null gider ve kaynaktaki değeri temizler.
    expect({ barcode: body.barcode, maximumStock: body.maximumStock }).toEqual({ barcode: null, maximumStock: null });
    expect({ reorderPoint: body.reorderPoint, minimumStock: body.minimumStock }).toEqual({ reorderPoint: 15, minimumStock: 10 });
  });

  const postedCard = async () => {
    // Açılış okumaları sürerken Ctrl+S yazma başlatmaz; yazma görülene kadar aralıklarla yeniden basılır. Basış waitFor içine
    // konmaz: waitFor her DOM değişiminde yeniden çağırır ve sonu gelmeyen bir döngü olur.
    for (let attempt = 0; attempt < 40 && writes().length === 0; attempt += 1) { ctrlS(); await settle(250); }
    expect(writes().length).toBeGreaterThan(0);
    return JSON.parse(writes()[0].body!);
  };

  it('a new card starts with the default VAT rates, not the first of the list', async () => {
    await openNew();
    type('kod', 'yeni-1');
    type('ad', 'Yeni kart');
    await choose('anaBirim', /^ADET/);
    fireEvent.click(tab('Fiyat ve vergi'));
    await waitFor(() => expect([input('alisKdv').textContent, input('satisKdv').textContent]).toEqual(['10 · Oran 10', '18 · Oran 18']), T);
    expect(await postedCard()).toMatchObject({ unitCode: 'ADET', purchaseVatPercent: '10', salesVatPercent: '18' });
  });

  it('a new card without a default rate leaves VAT to the server', async () => {
    vatRates = [rate(20), rate(10)];
    await openNew();
    type('kod', 'yeni-1');
    type('ad', 'Yeni kart');
    await choose('anaBirim', /^ADET/);
    const body = await postedCard();
    // Null kabul etmeyen boş sayı alanları hiç gitmez (sunucu null'u 400 ile reddeder); takip türü ve döviz dolu başlar.
    for (const key of ['purchaseVatPercent', 'salesVatPercent', 'minimumStock', 'safetyStock', 'procurementLeadTimeDays', 'withholdingTaxPercent']) expect(body).not.toHaveProperty(key);
    expect(body).toMatchObject({ trackingMode: 'None', priceCurrencyCode: 'TRY' });
  });

  it('keeps a unit and VAT values that the lists do not offer', async () => {
    cardExtra = { unitCode: 'KUTU', purchaseVatPercent: 8.5, salesVatPercent: 8 };
    await openCard();
    expect(selectedLabel('anaBirim')).toBe('KUTU');
    const units = await openOptions('anaBirim');
    expect(within(units).getByRole('option', { name: 'KUTU', selected: true })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Ana birim ara' }), { key: 'Escape' });
    fireEvent.click(tab('Fiyat ve vergi'));
    await waitFor(() => expect([input('alisKdv').textContent, input('satisKdv').textContent]).toEqual(['8.5', '8 · Oran 8']), T);
    fireEvent.click(tab('Genel'));
    type('ad', 'Kalem 2');
    expect(await postedCard()).toMatchObject({ name: 'Kalem 2', unitCode: 'KUTU', purchaseVatPercent: '8.5', salesVatPercent: '8' });
  });

  it('clearing a non-nullable number on edit is required', async () => {
    await openCard();
    fireEvent.click(tab('Fiyat ve vergi'));
    fireEvent.click(tab('Genel'));
    type('minimumStok', '');
    ctrlS();
    await waitFor(() => expect(input('minimumStok').closest('.tenant-page-input')?.querySelector('.tenant-page-input-error')?.textContent).toBe('Bu alan zorunludur.'), T);
    await settle(100);
    expect(writes()).toEqual([]);
    expect(navigations).toEqual([]);
  });

  it('kart read failure blocks save and never creates a card', async () => {
    // Aç ile gelen kart okunamazsa sayfa onu yeni kart sanmaz: kayıt hiçbir şey yazmaz.
    failures = [{ method: 'GET', url: `/api/stock/items/${S1}`, status: 500, error: 'Sunucu hatası', exact: true }];
    setup(S1);
    await waitFor(() => expect(gets(`/api/stock/items/${S1}`)).toHaveLength(1), T);
    await waitFor(() => expect(input('kod')).toBeTruthy(), T);
    type('kod', 'yeni-1');
    type('ad', 'Yeni kart');
    await choose('anaBirim', /^ADET/);
    ctrlS();
    await screen.findByText('Kayıt okunamadı; hiçbir değişiklik kaydedilmedi. Kaydı yeniden açıp deneyin.', {}, T);
    ctrlS();
    await settle(100);
    expect(writes()).toEqual([]);
    expect(navigations).toEqual([]);
  });

  it('custom field values read failure writes nothing', async () => {
    failures = [{ method: 'GET', url: `/api/stock/items/${S1}/custom-fields`, status: 500, error: 'Sunucu hatası', exact: true }];
    setup(S1);
    await waitFor(() => expect(input('ad').value).toBe('Kalem'), T);
    await waitFor(() => expect(gets(`/api/stock/items/${S1}/custom-fields`)).toHaveLength(1), T);
    await settle(50);
    type('ad', 'Kalem (mavi)');
    ctrlS();
    await screen.findByText('Kayıt okunamadı; hiçbir değişiklik kaydedilmedi. Kaydı yeniden açıp deneyin.', {}, T);
    await settle(100);
    expect(writes()).toEqual([]);
  });

  it('without custom field right a scalar edit still saves', async () => {
    operations = catalog.operations.map((operation) => operation.name === 'stok.kart.ozelAlanKaydet' ? { ...operation, allowed: false } : operation);
    await openCard(S1, 'TenantUser');
    type('ad', 'Kalem 2');
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    await settle(100);
    expect(writes().map((call) => `${call.method} ${call.url}`)).toEqual([`PUT /api/stock/items/${S1}`]);
    expect(JSON.parse(writes()[0].body!)).toMatchObject({ name: 'Kalem 2' });
  });

  it('without custom field right a custom field change is refused before any write', async () => {
    operations = catalog.operations.map((operation) => operation.name === 'stok.kart.ozelAlanKaydet' ? { ...operation, allowed: false } : operation);
    await openCard(S1, 'TenantUser');
    type('ad', 'Kalem 2');
    fireEvent.click(tab('Özel alanlar'));
    fireEvent.change(renk(), { target: { value: 'Kırmızı' } });
    fireEvent.click(command('save'));
    await screen.findByText('Stok kartı özel alanlarını kaydet için yetkiniz yok; bu değişiklik kaydedilemez. Hiçbir değişiklik kaydedilmedi.', {}, T);
    await settle(100);
    expect(writes()).toEqual([]);
  });

  it('refresh with the card open keeps updating the same card', async () => {
    await openCard();
    const before = gets(`/api/stock/items/${S1}`).length;
    fireEvent.click(command('refresh'));
    await waitFor(() => expect(gets(`/api/stock/items/${S1}`).length).toBeGreaterThan(before), T);
    await settle(400);
    expect(input('ad').value).toBe('Kalem');
    type('ad', 'Kalem (yenilendi)');
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes()).toHaveLength(2), T);
    expect(writes().map((call) => `${call.method} ${call.url}`)).toEqual([`PUT /api/stock/items/${S1}`, `PUT /api/stock/items/${S1}/custom-fields`]);
    expect(JSON.parse(writes()[0].body!)).toMatchObject({ id: S1, name: 'Kalem (yenilendi)', rowVersion: 'rv-KLM' });
  });

  it('yeni on an opened card starts a fresh card that does not carry the old values', async () => {
    await openCard();
    fireEvent.keyDown(document.body, { key: 'F2' });
    // Yeni, aynı ekranı parametresiz açar: sayfa yeni kartla baştan kurulur.
    await waitFor(() => expect(navigations.map((request) => [request.page, request.params])).toEqual([[KEY, { stockList: 'inventory-stock' }]]), T);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Yeni Stok kartı' })).toBeTruthy(), T);
    await waitFor(() => expect(input('kod').value).toBe(''), T);
    fireEvent.click(tab('Özel alanlar'));
    expect(renk().value).toBe('');
    fireEvent.change(renk(), { target: { value: 'Yeşil' } });
    fireEvent.click(tab('Genel'));
    type('kod', 'yeni-2');
    type('ad', 'Yeni kart');
    await choose('anaBirim', /^ADET/);
    await settle(450);
    fireEvent.click(tab('Özel alanlar'));
    expect(renk().value).toBe('Yeşil');
    expect(input('kod').value).toBe('YENI-2');
    ctrlS();
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    expect(writes()[0]).toMatchObject({ method: 'POST', url: '/api/stock/items' });
    expect(JSON.parse(writes()[0].body!)).toMatchObject({ code: 'YENI-2', name: 'Yeni kart', customFields: { RENK: 'Yeşil' } });
    expect(writes()[0].body).not.toContain('Mavi');
  });

  it('yeni on a dirty card asks before clearing', async () => {
    await openNew();
    type('ad', 'Kirli');
    fireEvent.keyDown(document.body, { key: 'F2' });
    const confirm = await screen.findByRole('alertdialog', {}, T);
    expect(confirm.textContent).toContain('Kaydedilmemiş değişiklikler kaybolacak');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Vazgeç' }));
    await settle(50);
    expect(input('ad').value).toBe('Kirli');
    fireEvent.keyDown(document.body, { key: 'F2' });
    fireEvent.click(within(await screen.findByRole('alertdialog', {}, T)).getByRole('button', { name: 'Devam' }));
    await waitFor(() => expect(input('ad').value).toBe(''), T);
    expect(writes()).toEqual([]);
  });

  it('opening another card starts fresh instead of carrying typed values', async () => {
    await openCard();
    type('ad', 'Kalem (yazıldı)');
    // Liste aynı sekmede başka bir kartı açar (Aç → id değişir).
    act(() => setPageParams(KEY, { id: S2 }));
    await waitFor(() => expect(input('ad').value).toBe('Defter'), T);
    await waitFor(() => expect(title()).toBe('Stok kartı'), T);
    fireEvent.click(tab('Özel alanlar'));
    await waitFor(() => expect(renk().value).toBe('Sarı'), T);
    expect(writes()).toEqual([]);
  });

  it('Yeni kategori window posts the category and the Kategori select re-reads its options', async () => {
    await openNew();
    const categoriesMenu = await openOptions('kategori');
    expect(await within(categoriesMenu).findByRole('option', { name: 'Kırtasiye' }, T)).toBeTruthy();
    // Pasif kategori seçicide çıkmaz.
    expect(within(categoriesMenu).queryByRole('option', { name: 'Eski' })).toBeNull();
    expect(within(categoriesMenu).queryByRole('option', { name: 'Hammadde' })).toBeNull();
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Kategori ara' }), { key: 'Escape' });
    const before = gets('/api/stock/categories').length;
    type('ad', 'Yarım kalan kart');
    fireEvent.click(screen.getByRole('button', { name: /Yeni kategori/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Yeni kategori' }, T);
    type('yeniKategoriAdi', 'Hammadde');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    expect(writes()[0]).toEqual({ method: 'POST', url: '/api/stock/categories', body: '{"name":"Hammadde"}' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Yeni kategori' })).toBeNull(), T);
    await waitFor(() => expect(gets('/api/stock/categories').length).toBeGreaterThan(before), T);
    await waitFor(() => expect(selectedLabel('kategori')).toBe('Hammadde'), T);
    const refreshedMenu = await openOptions('kategori');
    expect(within(refreshedMenu).getByRole('option', { name: 'Hammadde', selected: true })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Kategori ara' }), { key: 'Escape' });
    // The form stays open with what was typed; no card is saved by the window.
    expect(input('ad').value).toBe('Yarım kalan kart');
    expect(writes().filter((call) => call.url.startsWith('/api/stock/items'))).toEqual([]);
    expect(navigations).toEqual([]);
  });

  it('Yeni kategori is disabled for a tenant user', async () => {
    operations = catalog.operations.map((operation) => operation.name === 'stok.kategori.ekle' ? { ...operation, allowed: false } : operation);
    await openCard(S1, 'TenantUser');
    const button = await screen.findByRole('button', { name: /Yeni kategori/ }, T);
    expect(button.hasAttribute('disabled') || button.getAttribute('aria-disabled') === 'true').toBe(true);
    fireEvent.click(button);
    await settle(50);
    expect(screen.queryByRole('dialog', { name: 'Yeni kategori' })).toBeNull();
    expect(writes()).toEqual([]);
  });

  it('creates the card before a conversion can be added in its own window', async () => {
    await openNew();
    type('kod', 'yeni-3');
    type('ad', 'Yeni kart');
    await choose('anaBirim', /^ADET/);
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes()).toHaveLength(1), T);
    expect(writes()[0].url).toBe('/api/stock/items');
    expect(navigations).toHaveLength(1);
    expect(navigations[0]).toMatchObject({ page: 'inventory-stock', replace: true, refresh: true });
  });
});

describe('Birim dönüşümü işlemleri', { timeout: 30000 }, () => {
  it.each([false, true])('edits just the selected existing conversion and rejects a stale selection (%s)', async (stale) => {
    await openCard();
    fireEvent.click(tab('Birimler'));
    const grid = await screen.findByRole('table', { name: 'Birim dönüşümleri' }, T);
    const row = (await within(grid).findByText('KOLI', {}, T)).closest('tr')!;
    const tools = within(screen.getByRole('group', { name: 'Birim dönüşümü işlemleri' }));
    const edit = tools.getByRole<HTMLButtonElement>('button', { name: 'Düzenle' });
    expect(edit.disabled).toBe(true);
    expect(tools.getAllByRole('button', { name: 'Yeni' })).toHaveLength(1);
    expect(tools.getByRole('button', { name: 'Excel' })).toBeTruthy();
    expect(tools.queryByRole('button', { name: 'CSV' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Birim ekle' })).toBeNull();
    fireEvent.click(tools.getByRole('button', { name: 'Birim dönüşümü diğer işlemleri' }));
    expect(await screen.findByRole('menuitem', { name: 'CSV' }, T)).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    fireEvent.click(row);
    await waitFor(() => expect(edit.disabled).toBe(false), T);
    fireEvent.click(edit);
    const dialog = within(screen.getByRole('dialog', { name: 'Birim dönüşümünü düzenle' }));
    expect(dialog.getByLabelText<HTMLInputElement>('Birim').readOnly).toBe(true);
    expect(dialog.getByLabelText<HTMLInputElement>('Birim').value).toBe('KOLI');
    fireEvent.change(dialog.getByLabelText('Ana birim katsayısı'), { target: { value: '18,25' } });
    if (stale) unitConversions = [{ id: U1, unitCode: 'KOLI', factorToBase: 23 }];
    fireEvent.click(dialog.getByRole('button', { name: 'Kaydet' }));
    if (stale) {
      expect(await dialog.findByText(/değişmiş veya artık mevcut değil/, {}, T)).toBeTruthy();
      expect(writes()).toEqual([]);
    } else {
      await waitFor(() => expect(writes()).toHaveLength(1), T);
      expect(writes()[0]).toMatchObject({ method: 'PUT', url: `/api/stock/items/${S1}/units/${U1}` });
      expect(JSON.parse(writes()[0].body!)).toEqual({ unitCode: 'KOLI', factorToBase: 18.25 });
      expect(await within(grid).findByText(/18[,.]25/, {}, T)).toBeTruthy();
    }
  });
});

describe('Hizmet kartı muhasebe ve stok sekmeleri', { timeout: 30000 }, () => {
  it.each(['edit', 'view'])('keeps the old accounting route for an existing service, without stock variants or recipes (%s)', async (mode) => {
    cardExtra = { itemKind: 'Service', minimumStock: 0, maximumStock: null, reorderPoint: null, safetyStock: 0 };
    setup(S1);
    act(() => setPageParams(KEY, { id: S1, mode, tab: 'Lojistik ve muhasebe' }));
    const accounting = await screen.findByRole('tab', { name: 'Muhasebe' }, T);
    await waitFor(() => expect(accounting.getAttribute('aria-selected')).toBe('true'), T);
    expect(screen.getByRole('tabpanel', { name: 'Muhasebe' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: /Lojistik|Varyant|Reçete/ })).toBeNull();
    fireEvent.keyDown(accounting, { key: 'ArrowRight' });
    expect(tab('Birimler').getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(tab('Birimler'), { key: 'ArrowRight' });
    expect(tab('Özel alanlar').getAttribute('aria-selected')).toBe('true');
    expect(writes()).toEqual([]);
  });
});

describe('Stok kartı: Resimler sekmesi', { timeout: 30000 }, () => {
  it('saved card shows the main image, the header image and the upload tile', async () => {
    URL.createObjectURL = () => 'blob:main'; URL.revokeObjectURL = () => {};
    await openCard();
    fireEvent.click(tab('Resimler'));
    expect(await screen.findByRole('img', { name: 'Stok kartı ana resmi' }, T)).toBeTruthy();
    expect(screen.getByLabelText('Resim ekle')).toBeTruthy();
    await waitFor(() => expect(document.querySelector('.tenant-page-record-header .stock-image-header')).toBeTruthy(), T);
  });

  it('view mode shows the images without write controls', async () => {
    URL.createObjectURL = () => 'blob:main'; URL.revokeObjectURL = () => {};
    setup(S1);
    act(() => setPageParams(KEY, { id: S1, mode: 'view' }));
    await waitFor(() => expect(document.querySelector('.tenant-page-view-mode')).toBeTruthy(), T);
    await waitFor(() => expect(input('ad').value).toBe('Kalem'), T);
    // Yeni kayıt penceresi açan düğmeler görüntüleme kipinde pasiftir.
    expect(screen.getByRole('button', { name: 'Yeni kategori' }).hasAttribute('disabled') || screen.getByRole('button', { name: 'Yeni kategori' }).getAttribute('aria-disabled') === 'true').toBe(true);
    fireEvent.click(tab('Birimler'));
    const tools = await screen.findByRole('group', { name: 'Birim dönüşümü işlemleri' }, T);
    const addUnit = within(tools).getByRole('button', { name: 'Yeni' });
    fireEvent.click(addUnit);
    expect(screen.queryByRole('dialog', { name: 'Birim ekle' })).toBeNull();
    fireEvent.click(tab('Resimler'));
    expect(await screen.findByRole('img', { name: 'Stok kartı ana resmi' }, T)).toBeTruthy();
    expect(screen.queryByLabelText('Resim ekle')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sil' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ana resmi sil' })).toBeNull();
    expect(writes()).toEqual([]);
  });

  it('new card says images come after saving', async () => {
    await openNew();
    fireEvent.click(tab('Resimler'));
    expect(await screen.findByText(/Resimler kart kaydedildikten sonra eklenebilir/, {}, T)).toBeTruthy();
    expect(screen.queryByLabelText('Resim ekle')).toBeNull();
  });
});

describe('Stok kartı muhasebe hesap kodları', () => {
  async function openLedger(id: string, name: string) {
    const trigger = selector(id);
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger.querySelector('.lucide-ellipsis')).not.toBeNull();
    fireEvent.click(trigger);
    return screen.findByRole('dialog', { name }, T);
  }
  async function pickLedger(id: string, name: string, search: string, match: RegExp) {
    const dialog = await openLedger(id, name);
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: search } });
    fireEvent.click(await within(dialog).findByRole('option', { name: match }, T));
  }

  it('sends the three chosen account codes, not ledger IDs, on explicit create', async () => {
    operations = [...operations, ledgerChartOperation];
    await openNew();
    type('kod', 'QA-LEDGER'); type('ad', 'Sentetik stok');
    await choose('anaBirim', /^ADET/);
    fireEvent.click(tab('Lojistik ve muhasebe'));
    expect(gets(LEDGER_ACCOUNTS)).toEqual([]);
    await pickLedger('alisHesabi', 'Alış hesap kodu', 'Hammadde', /150\.01/);
    await pickLedger('satisHesabi', 'Satış hesap kodu', '600.01', /Yurt içi/);
    await pickLedger('maliyetHesabi', 'Maliyet hesap kodu', '620', /Satışların maliyeti/);
    expect(writes()).toEqual([]);
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes().some((call) => call.method === 'POST' && call.url === '/api/stock/items')).toBe(true), T);
    const payload = JSON.parse(writes().find((call) => call.method === 'POST' && call.url === '/api/stock/items')!.body!);
    expect(payload).toMatchObject({ purchaseAccountCode: '150.01', salesAccountCode: '600.01', costAccountCode: '620.01' });
  });

  it('keeps the existing inactive code and clears another optional code on edit', async () => {
    operations = [...operations, ledgerChartOperation];
    cardExtra = { salesAccountCode: '600.99', costAccountCode: '620.01' };
    await openCard();
    fireEvent.click(tab('Lojistik ve muhasebe'));
    expect(selector('satisHesabi').textContent).toContain('600.99');
    const sales = await openLedger('satisHesabi', 'Satış hesap kodu');
    await within(sales).findByRole('option', { name: /600\.01/ }, T);
    expect(within(sales).queryByRole('option', { name: /600\.99/ })).toBeNull();
    fireEvent.keyDown(within(sales).getByRole('searchbox'), { key: 'Escape' });
    await pickLedger('alisHesabi', 'Alış hesap kodu', '150', /150\.01/);
    const cost = await openLedger('maliyetHesabi', 'Maliyet hesap kodu');
    fireEvent.click(within(cost).getByRole('option', { name: 'Hesap seçimini kaldır' }));
    expect(selector('maliyetHesabi').textContent).toContain('Hesap seçin');
    expect(writes()).toEqual([]);
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes().some((call) => call.method === 'PUT' && call.url === `/api/stock/items/${S1}`)).toBe(true), T);
    const payload = JSON.parse(writes().find((call) => call.method === 'PUT' && call.url === `/api/stock/items/${S1}`)!.body!);
    expect(payload).toMatchObject({ purchaseAccountCode: '150.01', salesAccountCode: '600.99', costAccountCode: null });
  });

  it('does not read the chart without permission and leaves current codes intact', async () => {
    operations = [...operations, { ...ledgerChartOperation, allowed: false }];
    cardExtra = { purchaseAccountCode: '150.98' };
    await openCard();
    fireEvent.click(tab('Lojistik ve muhasebe'));
    expect(selector('alisHesabi').textContent).toContain('150.98');
    expect(selector('alisHesabi').disabled).toBe(true);
    fireEvent.click(selector('alisHesabi'));
    expect(gets(LEDGER_ACCOUNTS)).toEqual([]);
    expect(writes()).toEqual([]);
  });

  it('locks the picker in requested view mode even with chart and update rights', async () => {
    operations = [...operations, ledgerChartOperation];
    cardExtra = { salesAccountCode: '600.99' };
    setup(S1);
    act(() => setPageParams(KEY, { id: S1, mode: 'view' }));
    await screen.findByDisplayValue('Kalem', {}, T);
    fireEvent.click(tab('Lojistik ve muhasebe'));
    expect(selector('satisHesabi').textContent).toContain('600.99');
    expect(selector('satisHesabi').disabled).toBe(true);
    fireEvent.click(selector('satisHesabi'));
    expect(gets(LEDGER_ACCOUNTS)).toEqual([]);
    expect(writes()).toEqual([]);
  });
});
