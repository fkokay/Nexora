import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { CommandProvider } from '../commands/CommandProvider';
import { ConfirmDialogHost } from '../confirmDialog';
import { KeepAliveViews } from '../WorkspaceComponents';
import TenantCustomPage from '../TenantCustomPage';
import { OPEN_PAGE_EVENT, setPageParams, type WorkspaceOpenRequest } from '../pageNavigation';
import { workspacePageTitles } from '../workspacePageTitles';
import catalog from './customerCreateOperations.fixture.json';

// "Cari kart" standart tanımı (customer-create.json): yeni ve düzenleme tek tanım. `{{sayfa.parametre.customerId}}` boşsa yeni
// kart (cari.olustur), doluysa o kart düzenlenir (cari.getir + cari.guncelle). Birincil adres noktalı gövde parametreleriyle
// kartla aynı istekte gider.

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));

type Definition = { schemaVersion: number; components: { id: string; type: string; props?: Record<string, unknown> }[]; queries: { id: string; operation: string }[] };
const KEY = 'customer-create';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), `../../src/Hosts/AIERP.Api/SystemPages/Standards/${KEY}.json`), 'utf8')) as { title: string; definition: Definition };

const C1 = '22222222-0000-0000-0000-000000000001';
const GROUP = '44444444-0000-0000-0000-0000000000b1';
const PARENT = '44444444-0000-0000-0000-0000000000b2';
const OLD_PARENT = '44444444-0000-0000-0000-0000000000b3';
const NEW = '22222222-0000-0000-0000-0000000000aa';
const A1 = '44444444-0000-0000-0000-0000000000a1';
const jwt = (role: string) => `x.${btoa(JSON.stringify({ sub: 'u1', role })).replace(/=+$/, '')}.y`;

const card = (extra: Record<string, unknown> = {}) => ({
  id: C1, code: 'C-1001', name: 'FATİH KOKAY', type: 'Both', taxNumber: '1234567890', isActive: true, createdAt: '2026-01-01T00:00:00Z', rowVersion: 'rv-1',
  groupId: null, groupName: null, currencyCode: 'TRY', riskLimit: 250000, paymentTermDays: 30, identityNumber: null, taxOffice: 'Konya VD',
  parentCompanyId: null, parentCompanyName: null, subsidiaryCount: 0, customFields: {}, isEInvoiceRegistered: false, eInvoiceRecipientAlias: null,
  phone: null, email: null, website: null, contactName: null, contactPhone: null, contactEmail: null, priceListCode: null,
  receivableAccountCode: null, payableAccountCode: null, bankName: null, bankBranchCode: null, iban: null,
  defaultAddressId: 'a1', defaultAddressLabel: 'Merkez', defaultAddressLine: 'Feritpaşa Mah.', defaultAddressCity: 'Konya', defaultAddressDistrict: 'Selçuklu',
  defaultAddressPostalCode: '42000', defaultAddressCountryCode: 'TR', defaultAddressLatitude: null, defaultAddressLongitude: null, ...extra,
});

type Call = { url: string; method: string; body?: string };
let calls: Call[] = [];
let navigations: WorkspaceOpenRequest[] = [];
let failures: { method: string; url: string; status: number; error: string; fieldErrors?: Record<string, string[]> }[] = [];
let cardExtra: Record<string, unknown> = {};
let bankRows: unknown[] | null = null;
const onNavigate = (event: Event) => { navigations.push((event as CustomEvent<WorkspaceOpenRequest>).detail); };

function respond(url: string, method: string): unknown {
  const [path] = url.split('?');
  if (method === 'GET' && path === '/api/customers/payment-terms') {
    return [[0, 'Peşin'], [30, '30 gün'], [60, '60 gün']].map(([days, name]) => ({ id: `t${days}`, code: `V${days}`, name, days, isActive: true, usageCount: 0 }));
  }
  if (method === 'GET') {
    if (path === '/api/customer-groups') return [{ id: GROUP, code: 'BAY', name: 'Bayiler', isActive: true }, { id: 'inactive', code: 'PAS', name: 'Pasif Bayiler', isActive: false }];
    if (path === '/api/location-definitions/provinces') return [{ id: 42, name: 'Konya', isActive: true }, { id: 6, name: 'Ankara', isActive: true }];
    if (path === '/api/location-definitions/districts') {
      return new URLSearchParams(url.split('?')[1] ?? '').get('provinceName') === 'Konya'
        ? [{ id: 1, provinceId: 42, name: 'Meram', isActive: true }, { id: 2, provinceId: 42, name: 'Selçuklu', isActive: true }] : [];
    }
    if (path === '/api/customers/company-options') return [{ id: PARENT, code: 'QA-P01', name: 'Örnek Holding' }, { id: C1, code: 'QA-SELF', name: 'Geçerli cari' }].filter((item) => {
      const search = new URLSearchParams(url.split('?')[1] ?? '');
      return item.id !== search.get('excludeId') && (item.code + ' ' + item.name).includes(search.get('q') ?? '');
    });
    if (path === '/api/customers/currency-options') {
      return [{ code: 'TRY', label: 'TRY · Türk lirası', isBase: true }, { code: 'EUR', label: 'EUR · Euro', isBase: false }, { code: 'USD', label: 'USD · ABD doları', isBase: false }];
    }
    if (path === '/api/customers/price-list-options') return [{ code: 'BAYI-2026' }, { code: 'PERAKENDE' }];
    if (path === '/api/customers/custom-fields') return [];
    if (path === `/api/customers/${C1}`) return card(cardExtra);
    if (path === `/api/customers/${C1}/bank-accounts`) {
      if (bankRows !== null) return bankRows;
      throw Object.assign(new Error("Not found"), { status: 404 });
    }
    if (path === `/api/customers/${C1}/custom-fields`) return [];
    if (path === `/api/customers/${C1}/ledger`) return { items: [] };
    if (path === `/api/customers/${C1}/balance`) {
      return { currencyCode: 'TRY', balance: 186242, balanceSide: 'Debit', riskLimit: 250000, balanceAmount: 186242, balanceSideCode: 'B', limitUsagePercent: 74.5 };
    }
    if (path === `/api/customers/${C1}/addresses`) {
      return [{ id: A1, kind: 'General', label: 'Merkez', addressLine: 'Feritpaşa Mah.', city: 'Konya', district: 'Selçuklu', postalCode: '42000', countryCode: 'TR', isDefault: true, isActive: true, latitude: null, longitude: null }];
    }
  } else {
    if (path === '/api/customers/code-series/preview' && method === 'POST') return { series: '120', code: '120.01.046' };
    if (path === '/api/customers' && method === 'POST') return { ...card(), id: NEW };
    if (path === `/api/customers/${C1}` && method === 'PUT') return card();
    if (path === `/api/customers/${C1}/addresses/${A1}` && method === 'PUT') return {};
    if (path === `/api/customers/${C1}/addresses` && method === 'POST') return {};
    if (path === `/api/customers/${C1}/custom-fields` && method === 'PUT') return [];
  }
  throw new Error(`unexpected ${method} ${url}`);
}

function setup(customerId?: string) {
  setPageParams(KEY, customerId ? { customerId } : {});
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    if (endpoint === `/api/system-pages/${KEY}/published`) {
      return { id: 'sp', code: `@${KEY}`, name: standard.title, description: null, revision: 1, forms: [], rights: { view: true, insert: true, update: true, delete: true },
        screenKey: KEY, source: 'standard', standardVersion: 1, definitionJson: JSON.stringify(standard.definition) };
    }
    if (endpoint === '/api/custom-pages/erp-operations') return catalog;
    const method = init?.method ?? 'GET';
    calls.push({ url: endpoint, method, body: typeof init?.body === 'string' ? init.body : undefined });
    const failure = failures.find((rule) => rule.method === method && endpoint.split('?')[0] === rule.url);
    if (failure) {
      failures = failures.filter((rule) => rule !== failure);
      throw Object.assign(new Error(failure.error), { status: failure.status, serverError: failure.error, fieldErrors: failure.fieldErrors });
    }
    return respond(endpoint, method);
  });
  return render(
    <CommandProvider>
      <ActionBar locale="tr" />
      <KeepAliveViews activeKey="v" openKeys={['v']}><TenantCustomPage systemScreenKey={KEY} token={jwt('TenantAdmin')} onOpenLegacy={() => {}} /></KeepAliveViews>
      <ConfirmDialogHost />
    </CommandProvider>,
  );
}

const T = { timeout: 10000 };
// Kayıt kartı kalıbı: komutlar kabuğun "İşlemler" çubuğundadır; "⋯" = "Diğer işlemler".
const command = (id: string) => {
  const shell = screen.getByRole('toolbar', { name: 'İşlemler' });
  return (id === 'more' ? within(shell).queryByRole('button', { name: 'Diğer işlemler' }) : shell.querySelector<HTMLElement>(`[data-command="${id}"]`))!;
};
const ready = (id: string) => waitFor(() => expect(command(id).getAttribute('aria-disabled')).not.toBe('true'), T);
const writes = () => calls.filter((call) => call.method !== 'GET');
const posts = () => writes().filter((call) => call.method === 'POST' && call.url === '/api/customers');
const input = (id: string) => document.getElementById(`page-input-${id}`) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.change(input(id), { target: { value } });
/** Aranabilir açılır liste (il, ilçe): yazılır ve listelenen seçenek tıklanır. */
const searchableTrigger = (id: string) => document.getElementById(`page-input-${id}`) as HTMLButtonElement;
const pick = async (id: string, option: string) => {
  const trigger = searchableTrigger(id);
  await waitFor(() => expect(trigger.disabled).toBe(false), T);
  fireEvent.click(trigger);
  const search = await screen.findByRole('combobox', { name: trigger.getAttribute('aria-label') + ' ara' }, T);
  fireEvent.change(search, { target: { value: option } });
  fireEvent.click(await screen.findByRole('option', { name: option }, T));
};
const settle = (ms = 50) => new Promise((done) => setTimeout(done, ms));
const title = () => document.querySelector('.page-shell-sr-title, .tenant-custom-page-header h1, .list-v2-title h1')?.textContent;
const tab = (name: string) => screen.queryByRole('tab', { name: new RegExp(`^${name}`) });
const openNew = async () => {
  setup();
  await waitFor(() => expect(input('kod')).toBeTruthy(), T);
  await ready('save');
};
const openCard = async () => {
  setup(C1);
  await waitFor(() => expect(input('unvan').value).toBe('FATİH KOKAY'), T);
  await ready('save');
};
// Sekmeler: Genel (varsayılan), İletişim ve adres, Finans ve vergi, Adresler; yalnız seçili sekmenin alanları çizilir.
const goTo = (name: string) => fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }));
const fillNew = async (code: string, name: string) => {
  goTo('Genel');
  type('kod', code);
  type('unvan', name);
  goTo('Finans ve vergi');
  // Döviz açılır listedir (cari.dovizler); boş yeni kartta ilk seçenek (ana para birimi TRY) gelir.
  await waitFor(() => expect(input('doviz').value).toBe('TRY'), T);
  // Vade zorunludur (sunucu varsayılanı 0'a bırakılmaz).
  type('vadeGunu', '30');
};

beforeEach(() => {
  calls = []; navigations = []; failures = []; cardExtra = {}; api.mockReset(); localStorage.clear();
  window.addEventListener(OPEN_PAGE_EVENT, onNavigate);
});
afterEach(() => {
  for (let open = screen.queryByRole('alertdialog'); open; open = screen.queryByRole('alertdialog')) fireEvent.click(within(open).getAllByRole('button')[0]);
  cleanup();
  window.removeEventListener(OPEN_PAGE_EVENT, onNavigate);
  setPageParams(KEY, {});
});

describe('Cari kart standart tanımı', { timeout: 30000 }, () => {
  it("uses shared record fields without altering the real text, number, or e-invoice checkbox bindings", async () => {
    await openCard();
    expect(input("unvan").closest(".has-standard-record-fields")).toBeTruthy();
    expect(input("unvan").type).toBe("text");
    expect(screen.getByRole("checkbox", { name: /E-Fatura/ })).toBe(input("eFaturaMukellefi"));
    const invoice = input("eFaturaMukellefi");
    expect(invoice.closest(".has-standard-record-fields")).toBeTruthy();
    expect(invoice.closest("label")).toBeTruthy();
    expect(invoice.type).toBe("checkbox");
    const checked = invoice.checked;
    fireEvent.click(invoice);
    expect(invoice.checked).toBe(!checked);
    fireEvent.click(invoice);
    expect(invoice.checked).toBe(checked);
    goTo("Finans ve vergi");
    expect(input("vadeGunu").closest(".has-standard-record-fields")).toBeTruthy();
    expect(input("vadeGunu").type).toBe("number");
    type("vadeGunu", "45");
    expect(input("vadeGunu").value).toBe("45");
    expect(writes()).toEqual([]);
  });

  it('Yeni adres d??mesi Adresler sekme panelinde g?sterilir', async () => {
    await openCard();
    goTo('Adresler');
    const button = await screen.findByRole('button', { name: 'Yeni adres' }, T);
    const panel = screen.getByRole('tabpanel');
    expect(panel.contains(button)).toBe(true);
    expect(document.querySelector('.page-shell-bar')?.contains(button)).toBe(false);
  });

  it('uses only operations from the catalog fixture', () => {
    const names = new Set(catalog.operations.map((operation) => operation.name));
    expect(standard.definition.queries.filter((item) => !names.has(item.operation))).toEqual([]);
  });

  it('view mode (Görüntüle, mode=view): the card is read-only, Kaydet/Sil/Yeni are gone and Düzenle switches to editing', async () => {
    setup(C1);
    // Görüntüle'nin açtığı gibi: kart parametresinin yanında mode=view.
    setPageParams(KEY, { customerId: C1, mode: 'view' });
    await waitFor(() => expect(document.querySelector('.tenant-page-view-mode')?.textContent).toContain('Görüntüleme kipi: kayıt salt okunur.'), T);
    const overview = await screen.findByLabelText('Cari kart ayrıntıları', {}, T);
    const finance = await within(overview).findByRole('region', { name: 'Finans ve muhasebe' }, T);
    expect(await within(finance).findByText('186.242,00 TRY Borç', {}, T)).toBeTruthy();
    expect(overview.querySelector('input, select, textarea')).toBeNull();
    expect(document.querySelector('.tenant-page-record-header-fields')).toBeNull();
    for (const id of ['save', 'delete', 'new', 'open', 'view']) expect(command(id)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Düzenle' }));
    await waitFor(() => expect(document.querySelector('.tenant-page-view-mode')).toBeNull(), T);
    await waitFor(() => expect(input('unvan').value).toBe('FATİH KOKAY'), T);
    expect(input('unvan').disabled).toBe(false);
    expect(document.querySelector('.tenant-page-record-header-fields')).toBeNull();
    await ready('save');
    expect(writes()).toEqual([]);
  });

  it('new card: title, no card read, and the address list only after saving', async () => {
    await openNew();
    expect(title()).toBe('Yeni cari kart');
    expect(calls.filter((call) => call.url.startsWith(`/api/customers/${C1}`))).toEqual([]);
    fireEvent.click(tab('Adresler')!);
    // Kayıt kartı kalıbı: yeni kayıtta adres tablosu yerine "kaydedilince görünür" notu çizilir.
    expect(await screen.findByText('Kayıt kaydedilince burada görünür.', {}, T)).toBeTruthy();
  });

  it('uses the automatic series preview and sends the series to be checked on save', async () => {
    await openNew();
    await fillNew('120', 'Seri Cari');
    goTo('Genel');
    const automaticCode = screen.getByRole('button', { name: 'Otomatik kod' });
    const group = screen.getByRole('group', { name: 'Cari kodu' });
    expect(group.contains(input('kod'))).toBe(true);
    expect(group.contains(automaticCode)).toBe(true);
    expect(automaticCode.getAttribute('type')).toBe('button');
    const hint = document.getElementById(automaticCode.getAttribute('aria-describedby')!);
    expect(hint?.textContent).toContain('Seri önekini yazın');
    fireEvent.click(automaticCode);
    await waitFor(() => expect(input('kod').value).toBe('120.01.046'), T);
    expect(JSON.parse(calls.find((call) => call.url === '/api/customers/code-series/preview')!.body!)).toEqual({ series: '120' });
    expect(posts()).toHaveLength(0);
    fireEvent.click(command('save'));
    await waitFor(() => expect(posts()).toHaveLength(1), T);
    expect(JSON.parse(posts()[0].body!)).toMatchObject({ code: '120.01.046', codeSeries: '120' });
  });


  it('chooses one parent company in a searched popup and an active group in an inline searchable select', async () => {
    await openNew();
    await fillNew('C-2020', 'Yeni firma kartı');
    goTo('Genel');
    const parent = screen.getByRole('button', { name: 'Grup şirketi / ana firma' });
    expect(parent.getAttribute('aria-haspopup')).toBe('dialog');
    fireEvent.click(parent);
    const dialog = await screen.findByRole('dialog', { name: 'Ana firma seç' }, T);
    const search = within(dialog).getByRole('searchbox', { name: 'Firma kodu veya unvanıyla ara' });
    fireEvent.change(search, { target: { value: 'Holding' } });
    fireEvent.click(await within(dialog).findByRole('option', { name: /QA-P01.*Holding/ }, T));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ana firma seç' })).toBeNull(), T);
    expect(parent.textContent).toContain('Örnek Holding');
    expect(document.activeElement).toBe(parent);
    const group = screen.getByRole('combobox', { name: 'Cari grubu' });
    expect(group.closest('.tenant-page-lookup.is-select')).toBeTruthy();
    fireEvent.change(group, { target: { value: 'Bayi' } });
    const dropdown = await screen.findByRole('listbox', { name: 'Cari grubu' }, T);
    expect(within(dropdown).queryByRole('option', { name: /Pasif Bayiler/ })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(await within(dropdown).findByRole('option', { name: /Bayiler/ }, T));
    fireEvent.click(command('save'));
    await waitFor(() => expect(posts()).toHaveLength(1), T);
    expect(JSON.parse(posts()[0].body!)).toMatchObject({ groupId: GROUP, parentCompanyId: PARENT });
  });

  it('retains out-of-list edit labels, excludes the current record in the popup search and clears both optional links', async () => {
    cardExtra = { groupId: GROUP, groupName: 'Bayiler', parentCompanyId: OLD_PARENT, parentCompanyName: 'Mevcut ana firma' };
    await openCard();
    const parent = screen.getByRole('button', { name: 'Grup şirketi / ana firma' });
    await waitFor(() => expect(parent.textContent).toContain('Mevcut ana firma'), T);
    fireEvent.click(parent);
    const dialog = await screen.findByRole('dialog', { name: 'Ana firma seç' }, T);
    fireEvent.change(within(dialog).getByRole('searchbox'), { target: { value: 'Holding' } });
    await waitFor(() => expect(calls.some((call) => call.url.startsWith('/api/customers/company-options?') &&
      new URLSearchParams(call.url.split('?')[1]).get('excludeId') === C1 &&
      new URLSearchParams(call.url.split('?')[1]).get('q') === 'Holding')).toBe(true), T);
    fireEvent.click(within(dialog).getByRole('option', { name: 'Ana firma seçimini kaldır' }));
    expect(parent.textContent).toContain('Bağımsız firma');
    const lookup = screen.getByRole('combobox', { name: 'Cari grubu' }).closest('.tenant-page-lookup') as HTMLElement;
    fireEvent.click(within(lookup).getByRole('button', { name: 'Temizle' }));
    expect(input('cariGrubu').value).toBe('');
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes().some((call) => call.method === 'PUT' && call.url === '/api/customers/' + C1)).toBe(true), T);
    const body = JSON.parse(writes().find((call) => call.method === 'PUT' && call.url === '/api/customers/' + C1)!.body!);
    expect(body.parentCompanyId ?? null).toBeNull();
    expect(body.groupId ?? null).toBeNull();
  });

  it('reveals PK in its own first-column cell and preserves the alias payload', async () => {
    await openCard();
    expect(input('eFaturaEtiketi')).toBeNull();
    fireEvent.click(input('eFaturaMukellefi'));
    const alias = input('eFaturaEtiketi');
    expect(alias.closest(".tenant-page-form-card")?.querySelector(".tenant-page-form-card-meta")).toBeNull();
    expect(alias.closest('.customer-card-recipient-alias')?.parentElement?.previousElementSibling?.contains(input('eFaturaMukellefi'))).toBe(true);
    type('eFaturaEtiketi', 'urn:mail:qa@example.invalid');
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes().some((call) => call.method === 'PUT' && call.url === '/api/customers/' + C1)).toBe(true), T);
    expect(JSON.parse(writes().find((call) => call.method === 'PUT' && call.url === '/api/customers/' + C1)!.body!)).toMatchObject({
      isEInvoiceRegistered: true, eInvoiceRecipientAlias: 'urn:mail:qa@example.invalid',
    });
  });

  it('searches countries, clears city and district when the country changes, and preserves the explicit country value', async () => {
    await openCard();
    goTo('İletişim ve adres');
    expect(searchableTrigger('ulke').getAttribute('aria-haspopup')).toBe('listbox');
    expect(searchableTrigger('il').textContent).toContain('Konya');
    await waitFor(() => expect(searchableTrigger('ilce').textContent).toContain('Selçuklu'), T);
    await pick('ulke', 'Almanya');
    await waitFor(() => expect(searchableTrigger('il').textContent).not.toContain('Konya'), T);
    expect(searchableTrigger('ilce').textContent).not.toContain('Selçuklu');
    fireEvent.click(searchableTrigger('ulke'));
    fireEvent.click(await screen.findByRole('option', { name: 'Türkiye (varsayılan)' }, T));
    expect(searchableTrigger('ulke').textContent).toContain('Türkiye (varsayılan)');
    expect(searchableTrigger('il').disabled).toBe(false);
    expect(searchableTrigger('ilce').disabled).toBe(true);
    await pick('ulke', 'Türkiye');
    expect(searchableTrigger('il').disabled).toBe(false);
    expect(searchableTrigger('ilce').disabled).toBe(true);
    await pick('il', 'Ankara');
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes().some((call) => call.method === 'PUT' && call.url === '/api/customers/' + C1)).toBe(true), T);
    const body = JSON.parse(writes().find((call) => call.method === 'PUT' && call.url === '/api/customers/' + C1)!.body!);
    expect(body.address.city).toBe('Ankara');
    expect(body.address.countryCode).toBe("TR");
  });


  it('keeps the manually edited code instead of the previously suggested series', async () => {
    await openNew();
    await fillNew('120', 'Manuel Cari');
    goTo('Genel');
    fireEvent.click(screen.getByRole('button', { name: 'Otomatik kod' }));
    await waitFor(() => expect(input('kod').value).toBe('120.01.046'), T);
    type('kod', 'MAN-1');
    fireEvent.click(command('save'));
    await waitFor(() => expect(posts()).toHaveLength(1), T);
    const body = JSON.parse(posts()[0].body!);
    expect(body.code).toBe('MAN-1');
    expect(body).not.toHaveProperty('codeSeries');
  });

  it('does not offer series generation for an existing card', async () => {
    await openCard();
    expect(screen.queryByRole('button', { name: 'Otomatik kod' })).toBeNull();
  });

  it('the default country allows picking a province before a district and posts the unchanged nested address contract', async () => {
    await openNew();
    await fillNew('c-2001', 'Yeni Cari');
    goTo('İletişim ve adres');
    expect(searchableTrigger('ulke').textContent).toBe('Türkiye (varsayılan)');
    await waitFor(() => expect(searchableTrigger('il').disabled).toBe(false), T);
    expect(searchableTrigger('ilce').disabled).toBe(true);
    await pick('il', 'Konya');
    await waitFor(() => expect(searchableTrigger('ilce').disabled).toBe(false), T);
    await pick('ilce', 'Selçuklu');
    type('adresSatiri', 'Feritpaşa Mah.');
    type('adresEtiketi', 'Merkez');
    fireEvent.click(command('save'));
    await waitFor(() => expect(posts()).toHaveLength(1), T);
    const body = JSON.parse(posts()[0].body!);
    expect(body).toMatchObject({ code: 'C-2001', name: 'Yeni Cari', type: 'Customer', currencyCode: 'TRY', paymentTermDays: 30, isActive: true });
    // The API gives a missing countryCode its Türkiye default; opening the tab does not set countryCode.
    expect(body.address).toEqual({ city: 'Konya', district: 'Selçuklu', addressLine: 'Feritpaşa Mah.', label: 'Merkez', kind: 'General', isDefault: true });
    expect(Object.keys(body).filter((key) => key.includes('.'))).toEqual([]);
    expect(writes().filter((call) => call.method === 'PUT')).toEqual([]);
    await waitFor(() => expect(navigations).toHaveLength(1), T);
    expect(navigations[0]).toEqual({ page: 'customers', params: {}, replace: true, from: KEY, refresh: true });
  });

  it('picking a payment term fills the days, which stay editable', async () => {
    await openCard();
    goTo('Finans ve vergi');
    await waitFor(() => expect(input('vadeSecimi').value).toBe('30'), T);
    type('vadeSecimi', '60');
    expect(input('vadeGunu').value).toBe('60');
    type('vadeSecimi', '');
    expect(input('vadeGunu').value).toBe('60');
    type('vadeGunu', '45');
    expect(input('vadeSecimi').value).toBe('45');
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes().length).toBeGreaterThan(0), T);
    expect(JSON.parse(writes()[0].body!)).toMatchObject({ paymentTermDays: 45 });
  });

  it('il and ilçe are searchable lists: districts follow the province, a foreign city can be typed', async () => {
    await openNew();
    goTo('İletişim ve adres');
    await pick('ulke', 'Türkiye');
    await pick('il', 'Konya');
    await waitFor(() => expect(calls.some((call) => call.url.includes('/api/location-definitions/districts') && call.url.includes('provinceName=Konya'))).toBe(true), T);
    await pick('ilce', 'Selçuklu');
    expect(searchableTrigger('ilce').textContent).toBe('Selçuklu');
    fireEvent.click(searchableTrigger('ilce'));
    expect(within(screen.getByRole('listbox', { name: 'İlçe' })).queryByRole('option', { name: 'Seçin' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'İlçe seçimini temizle' }));
    expect(searchableTrigger('ilce').textContent).toBe('Seçin');
    // Listede olmayan değer (yurt dışı adres) yazıldığı gibi seçilebilir.
    await pick('ulke', 'Almanya');
    expect(searchableTrigger('il').textContent).toBe('Seçin');
    expect(searchableTrigger('ilce').disabled).toBe(true);
    await pick('il', 'Berlin');
    expect(searchableTrigger('il').textContent).toBe('Berlin');
    await waitFor(() => expect(searchableTrigger('ilce').disabled).toBe(false), T);
  });

  it('opening the card with tab=Adresler activates the Adresler tab', async () => {
    setup(C1);
    // Liste ya da detay panelindeki "Adresler" düğmesi kartı tab=Adresler parametresiyle açar.
    setPageParams(KEY, { customerId: C1, tab: 'Adresler' });
    await waitFor(() => expect(tab('Adresler')?.getAttribute('aria-selected')).toBe('true'), T);
    expect(await screen.findByText('Feritpaşa Mah.', { selector: '.tenant-page-data-grid td' }, T)).toBeTruthy();
  });

  it('viewing the default country on a new card does not create an address', async () => {
    await openNew();
    await fillNew('c-2002', 'Adressiz');
    goTo('İletişim ve adres');
    expect(searchableTrigger('ulke').textContent).toBe('Türkiye (varsayılan)');
    expect(writes()).toEqual([]);
    fireEvent.click(command('save'));
    await waitFor(() => expect(posts()).toHaveLength(1), T);
    const body = JSON.parse(posts()[0].body!);
    expect(body.address).toBeUndefined();
    expect(body).not.toHaveProperty('address.kind');
  });

  it('marks only actual invalid card fields and clears validation when corrected', async () => {
    await openNew();
    expect(input('kod').getAttribute('aria-invalid')).toBeNull();
    expect(input('unvan').getAttribute('aria-invalid')).toBeNull();
    goTo('\u0130leti\u015fim ve adres');
    await pick('ulke', 'T\u00fcrkiye');
    expect(input('adresSatiri').getAttribute('aria-invalid')).toBeNull();
    expect(searchableTrigger('il').getAttribute('aria-invalid')).toBeNull();

    fireEvent.click(command('save'));
    await waitFor(() => expect(input('unvan').getAttribute('aria-invalid')).toBe('true'), T);
    expect(input('kod').closest('.tenant-customer-code-series')?.classList.contains('is-invalid')).toBe(true);
    expect(input('adresSatiri').getAttribute('aria-invalid')).toBe('true');
    expect(searchableTrigger('il').getAttribute('aria-invalid')).toBe('true');
    expect(input('cariTuru').getAttribute('aria-invalid')).toBeNull();

    await pick('il', 'Konya');
    type('unvan', 'Dogrulama kontrolu');
    type('adresSatiri', 'Sentetik adres');
    await waitFor(() => {
      for (const control of [input('unvan'), input('adresSatiri'), searchableTrigger('il')]) {
        expect(control.getAttribute('aria-invalid')).toBeNull();
      }
    }, T);
    expect(posts()).toHaveLength(0);
  });
  it('server field errors land under the matching inputs, dotted address names included', async () => {
    failures = [{ method: 'POST', url: '/api/customers', status: 400, error: 'Doğrulama hatası',
      fieldErrors: { 'address.addressLine': ['Adres satırı zorunludur ve en fazla 400 karakter olabilir.'], taxNumber: ['Vergi numarası geçersiz.'] } }];
    await openNew();
    await fillNew('c-2003', 'Hatalı');
    goTo('İletişim ve adres');
    await pick('ulke', 'Türkiye');
    await pick('il', 'Konya');
    type('adresEtiketi', 'Merkez');
    type('adresSatiri', 'x');
    fireEvent.click(command('save'));
    await waitFor(() => expect(posts()).toHaveLength(1), T);
    const addressError = await screen.findByText('Adres satırı zorunludur ve en fazla 400 karakter olabilir.', {}, T);
    expect(addressError.closest('.tenant-page-input')).toBe(input('adresSatiri').closest('.tenant-page-input'));
    expect(input('adresSatiri').closest('.tenant-page-input')?.classList.contains('is-invalid')).toBe(true);
    // Vergi numarası Genel sekmesindedir (kimlik + vergi ve e-Fatura).
    fireEvent.click(tab('Genel')!);
    const taxError = await screen.findByText('Vergi numarası geçersiz.', {}, T);
    expect(taxError.closest('.tenant-page-input')).toBe(input('vergiNo').closest('.tenant-page-input'));
    expect(navigations).toEqual([]);
  });

  it('Kaydet ve yeni (new card only) creates twice and stays on an empty card', async () => {
    await openNew();
    await fillNew('c-3001', 'Birinci');
    // Kaydet ve yeni is a bar button next to Kaydet.
    fireEvent.click(await waitFor(() => { const button = command('save-and-new'); expect(button).not.toBeNull(); return button!; }));
    await waitFor(() => expect(posts()).toHaveLength(1), T);
    await waitFor(() => expect(input('kod').value).toBe(''), T);
    expect(input('unvan').value).toBe('');
    expect(navigations.filter((request) => request.page === 'customers')).toEqual([]);
    await fillNew('c-3002', 'İkinci');
    fireEvent.keyDown(window, { key: 'F2', ctrlKey: true });
    await waitFor(() => expect(posts()).toHaveLength(2), T);
    expect(JSON.parse(posts()[1].body!)).toMatchObject({ code: 'C-3002', name: 'İkinci' });
  });

  it('edit: loads the card, PUTs it with rowVersion and the primary address, then saves custom fields', async () => {
    await openCard();
    await waitFor(() => expect(title()).toBe('FATİH KOKAY'), T);
    goTo('İletişim ve adres');
    expect(searchableTrigger('il').textContent).toBe('Konya');
    type('unvan', 'FATİH KOKAY LTD.');
    goTo('İletişim ve adres');
    await pick('ilce', 'Meram');
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes().length).toBeGreaterThanOrEqual(1), T);
    await settle(150);
    const put = writes().find((call) => call.method === 'PUT' && call.url === `/api/customers/${C1}`)!;
    const body = JSON.parse(put.body!);
    expect(body).toMatchObject({ id: C1, code: 'C-1001', name: 'FATİH KOKAY LTD.', rowVersion: 'rv-1', currencyCode: 'TRY' });
    expect(body.address).toEqual({ countryCode: 'TR', city: 'Konya', district: 'Meram', postalCode: '42000', addressLine: 'Feritpaşa Mah.', label: 'Merkez', kind: 'General', isDefault: true });
    expect(Object.keys(body).filter((key) => key.includes('.'))).toEqual([]);
    expect(posts()).toEqual([]);
    // Özel alanlar sekmesi (v3): kayıt dizisi kartı yazar, ardından özel alan değerlerini ayrı adımda yazar.
    expect(writes().map((call) => `${call.method} ${call.url}`)).toEqual([`PUT /api/customers/${C1}`, `PUT /api/customers/${C1}/custom-fields`]);
  });

  it('new card starts with TRY and 0 (emptyDefault) and saves them untouched; Kaydet ve yeni returns to them', async () => {
    await openNew();
    goTo('Finans ve vergi');
    await waitFor(() => expect(input('doviz').value).toBe('TRY'), T);
    expect(input('vadeGunu').value).toBe('0');
    goTo('Genel');
    type('kod', 'c-4001');
    type('unvan', 'Varsayılanlı');
    // Kaydet ve yeni is a bar button next to Kaydet.
    fireEvent.click(await waitFor(() => { const button = command('save-and-new'); expect(button).not.toBeNull(); return button!; }));
    await waitFor(() => expect(posts()).toHaveLength(1), T);
    expect(JSON.parse(posts()[0].body!)).toMatchObject({ code: 'C-4001', currencyCode: 'TRY', paymentTermDays: 0 });
    expect(screen.queryByText('Bu alan zorunludur')).toBeNull();
    await waitFor(() => expect(input('kod').value).toBe(''), T);
    goTo('Finans ve vergi');
    await waitFor(() => expect(input('doviz').value).toBe('TRY'), T);
    expect(input('vadeGunu').value).toBe('0');
  });

  it('edit: stored currency and a stored 0 term win over emptyDefault without displaying header facts', async () => {
    cardExtra = { currencyCode: 'EUR', paymentTermDays: 0, taxNumber: null };
    await openCard();
    goTo('Finans ve vergi');
    await waitFor(() => expect(input('doviz').value).toBe('EUR'), T);
    expect(input('vadeGunu').value).toBe('0');
    expect(document.querySelector('.tenant-page-record-header')?.textContent).toContain('C-1001');
    expect(document.querySelector('.tenant-page-record-header-fields')).toBeNull();
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes().some((call) => call.method === 'PUT' && call.url === `/api/customers/${C1}`)).toBe(true), T);
    expect(JSON.parse(writes().find((call) => call.method === 'PUT' && call.url === `/api/customers/${C1}`)!.body!)).toMatchObject({ currencyCode: 'EUR', paymentTermDays: 0 });
  });

  it('edit: the header only keeps the identity; tax and term remain editable in their respective sections', async () => {
    await openCard();
    const summary = () => document.querySelector('.tenant-page-record-header') as HTMLElement;
    await waitFor(() => expect(summary().textContent).toContain('C-1001'), T);
    expect(summary().hasAttribute('data-customer-facts')).toBe(false);
    expect(summary().querySelector('.tenant-page-record-header-fields')).toBeNull();
    expect(within(summary()).getByText('FATİH KOKAY')).toBeTruthy();
    expect(input('vergiNo').value).toBe('1234567890');
    expect(input('vergiNo').disabled).toBe(false);
    goTo('Finans ve vergi');
    expect(input('vadeGunu').value).toBe('30');
    expect(input('vadeGunu').disabled).toBe(false);
  });

  it('edit: older APIs keep the original bank fields and do not expose multiple-account actions', async () => {
    cardExtra = { bankName: 'Eski Banka', bankBranchCode: '0042', iban: 'TR330006100519786457841326' };
    await openCard();
    goTo('Finans ve vergi');
    await waitFor(() => expect(input('bankaAdi').value).toBe('Eski Banka'), T);
    expect(input('subeKodu').value).toBe('0042');
    expect(input('iban').value.replaceAll(' ', '')).toBe('TR330006100519786457841326');
    expect(screen.queryByRole('button', { name: 'Hesap ekle' })).toBeNull();
  });

  it('edit: multiple bank accounts are separate and ordinary card saves cannot overwrite them', async () => {
    cardExtra = { bankName: 'Birincil Banka', bankBranchCode: '0042', iban: 'TR330006100519786457841326' };
    bankRows = [
      { id: 'bank-a', bankName: 'Birincil Banka', bankBranchCode: '0042', iban: 'TR330006100519786457841326', isPrimary: true, isActive: true },
      { id: 'bank-b', bankName: 'İkinci Banka', bankBranchCode: '0070', iban: 'GB82WEST12345698765432', isPrimary: false, isActive: true },
    ];
    try {
      await openCard();
      goTo('Finans ve vergi');
      const bankTable = await screen.findByRole('table', { name: 'Banka hesapları' }, T);
      expect(within(bankTable).getByText('Birincil Banka')).toBeTruthy();
      expect(within(bankTable).getByText('İkinci Banka')).toBeTruthy();
      expect(within(bankTable).getByText('Birincil')).toBeTruthy();
      expect(document.querySelector('#page-input-bankaAdi')).toBeNull();
      expect(input('aliciHesabi').disabled).toBe(false);
      fireEvent.click(command('save'));
      await waitFor(() => expect(writes().some((call) => call.method === 'PUT' && call.url === `/api/customers/${C1}`)).toBe(true), T);
      const body = JSON.parse(writes().find((call) => call.method === 'PUT' && call.url === `/api/customers/${C1}`)!.body!);
      for (const key of ['bankName', 'bankBranchCode', 'iban']) expect(body).not.toHaveProperty(key);
    } finally { bankRows = null; }
  });

  it('the workspace tab and breadcrumb title follow the record-naming page title only', async () => {
    await openCard();
    await waitFor(() => expect(workspacePageTitles()[KEY]).toBe('FATİH KOKAY'), T);
    cleanup();
    // Sayfa kapanınca sekme sabit adına döner.
    expect(workspacePageTitles()[KEY]).toBeUndefined();
    // Yeni kartın sabit başlığı ("Yeni cari kart") sayfanın kendi adıdır: sekme sabit adında ("Yeni Cari Kart") kalır.
    await openNew();
    expect(title()).toBe('Yeni cari kart');
    await settle();
    expect(workspacePageTitles()[KEY]).toBeUndefined();
  });

  it('Adresler tab: Pasife al is a row action (not a toolbar button) and PUTs the address after a confirmation', async () => {
    setup(C1);
    setPageParams(KEY, { customerId: C1, tab: 'Adresler' });
    const addressCell = await screen.findByText('Feritpaşa Mah.', { selector: '.tenant-page-data-grid td' }, T);
    await ready('save');
    // Satır düğmeleri çubukta ve sayfada gevşek düğme olarak çizilmez; yalnız satırda.
    const toolbar = screen.getByRole('toolbar', { name: 'İşlemler' });
    expect(within(toolbar).queryByRole('button', { name: /Pasife al|Etkinleştir/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Pasife al' })).toHaveLength(1);
    fireEvent.click(within(addressCell.closest('tr') as HTMLElement).getByRole('button', { name: 'Pasife al' }));
    const dialog = await screen.findByRole('alertdialog', {}, T);
    expect(writes()).toEqual([]);
    fireEvent.click(within(dialog).getAllByRole('button').at(-1)!);
    await waitFor(() => expect(writes().filter((call) => call.method === 'PUT' && call.url === `/api/customers/${C1}/addresses/${A1}`)).toHaveLength(1), T);
  });

  it('Yeni adres opens the address window (no map fields) and POSTs the new address', async () => {
    setup(C1);
    setPageParams(KEY, { customerId: C1, tab: 'Adresler' });
    await screen.findByText('Feritpaşa Mah.', { selector: '.tenant-page-data-grid td' }, T);
    fireEvent.click(screen.getByRole('button', { name: 'Yeni adres' }));
    const dialog = await screen.findByRole('dialog', {}, T);
    expect(within(dialog).queryByText(/Harita konumu/)).toBeNull();
    expect(within(dialog).getAllByText('Adres etiketi').length).toBeGreaterThan(0);
    type('yeniAdresEtiketi', 'Depo');
    type('yeniAdresSatiri', 'Sanayi Cad. 5');
    await pick('yeniAdresIl', 'Konya');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Adres ekle' }));
    await waitFor(() => expect(writes().filter((call) => call.method === 'POST' && call.url === `/api/customers/${C1}/addresses`)).toHaveLength(1), T);
    expect(JSON.parse(writes().find((call) => call.method === 'POST')!.body!)).toMatchObject({ label: 'Depo', addressLine: 'Sanayi Cad. 5', city: 'Konya', countryCode: 'TR', kind: 'General' });
  });

  it('Döviz is a select of the defined currencies (base currency first)', async () => {
    await openCard();
    goTo('Finans ve vergi');
    const select = input('doviz') as unknown as HTMLSelectElement;
    expect(select.tagName).toBe('SELECT');
    await waitFor(() => expect([...select.options].filter((option) => option.value !== '').map((option) => option.textContent)).toEqual(['TRY · Türk lirası', 'EUR · Euro', 'USD · ABD doları']), T);
    expect(select.value).toBe('TRY');
    fireEvent.change(select, { target: { value: 'USD' } });
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes().some((call) => call.method === 'PUT' && call.url === `/api/customers/${C1}`)).toBe(true), T);
    expect(JSON.parse(writes().find((call) => call.method === 'PUT' && call.url === `/api/customers/${C1}`)!.body!)).toMatchObject({ currencyCode: 'USD' });
  });

  it('Fiyat listesi kodu offers the codes in use and still accepts a new one', async () => {
    await openCard();
    goTo('Finans ve vergi');
    await pick('fiyatListesi', 'BAYI-2026');
    expect(searchableTrigger('fiyatListesi').textContent).toBe('BAYI-2026');
    fireEvent.click(searchableTrigger('fiyatListesi'));
    expect(within(screen.getByRole('listbox', { name: 'Fiyat listesi kodu' })).queryByRole('option', { name: 'Seçin' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Fiyat listesi kodu seçimini temizle' }));
    expect(searchableTrigger('fiyatListesi').textContent).toBe('Seçin');
    await pick('fiyatListesi', 'YENI-LISTE');
    expect(searchableTrigger('fiyatListesi').textContent).toBe('YENI-LISTE');
  });

  it('IBAN: a pasted IBAN with spaces and lowercase is grouped by four and saved without spaces', async () => {
    await openCard();
    goTo('Finans ve vergi');
    type('iban', 'tr12 3456 7890 1234 5678 9012 34');
    expect(input('iban').value).toBe('TR12 3456 7890 1234 5678 9012 34');
    // Tarayıcı sınırı gruplu metni kesmez; boşluksuz değer 34 karakterle sınırlıdır.
    expect(input('iban').getAttribute('maxlength')).toBeNull();
    type('iban', 'TR12-3456.7890 1234 5678 9012 3456 7890 1234 99');
    expect(input('iban').value).toBe('TR12 3456 7890 1234 5678 9012 3456 7890 12');
    type('iban', 'tr12 3456 7890 1234 5678 9012 34');
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes().some((call) => call.method === 'PUT' && call.url === `/api/customers/${C1}`)).toBe(true), T);
    expect(JSON.parse(writes().find((call) => call.method === 'PUT' && call.url === `/api/customers/${C1}`)!.body!)).toMatchObject({ iban: 'TR123456789012345678901234' });
  });

  it('IBAN: the stored value is shown grouped', async () => {
    cardExtra = { iban: 'TR330006100519786457841326' };
    await openCard();
    goTo('Finans ve vergi');
    await waitFor(() => expect(input('iban').value).toBe('TR33 0006 1005 1978 6457 8413 26'), T);
  });

  it('Adres is a multi-line textarea in a full-width cell', async () => {
    await openCard();
    goTo('İletişim ve adres');
    const address = input('adresSatiri');
    expect(address.tagName).toBe('TEXTAREA');
    expect(address.value).toBe('Feritpaşa Mah.');
    expect(address.closest('.tenant-page-input')?.classList.contains('tenant-page-input-multiline')).toBe(true);
    fireEvent.change(address, { target: { value: 'Feritpaşa Mah.\nNo: 5' } });
    fireEvent.click(command('save'));
    await waitFor(() => expect(writes().some((call) => call.method === 'PUT' && call.url === `/api/customers/${C1}`)).toBe(true), T);
    expect(JSON.parse(writes().find((call) => call.method === 'PUT' && call.url === `/api/customers/${C1}`)!.body!).address).toMatchObject({ addressLine: 'Feritpaşa Mah.\nNo: 5' });
  });

  it('Adresler tab: Düzenle opens the address prefilled and PUTs the whole address, then the list refreshes', async () => {
    setup(C1);
    setPageParams(KEY, { customerId: C1, tab: 'Adresler' });
    const addressCell = await screen.findByText('Feritpaşa Mah.', { selector: '.tenant-page-data-grid td' }, T);
    await ready('save');
    const before = calls.filter((call) => call.method === 'GET' && call.url === `/api/customers/${C1}/addresses`).length;
    fireEvent.click(within(addressCell.closest('tr') as HTMLElement).getByRole('button', { name: 'Düzenle' }));
    const dialog = await screen.findByRole('dialog', {}, T);
    await waitFor(() => expect(input('adresDuzEtiketi').value).toBe('Merkez'), T);
    expect(input('adresDuzSatiri').tagName).toBe('TEXTAREA');
    expect(input('adresDuzSatiri').value).toBe('Feritpaşa Mah.');
    expect(searchableTrigger('adresDuzIl').textContent).toBe('Konya');
    expect(input('adresDuzVarsayilan').checked).toBe(true);
    type('adresDuzEtiketi', 'Merkez ofis');
    type('adresDuzSatiri', 'Feritpaşa Mah.\nNo: 7');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => expect(writes().filter((call) => call.method === 'PUT' && call.url === `/api/customers/${C1}/addresses/${A1}`)).toHaveLength(1), T);
    expect(JSON.parse(writes().find((call) => call.url === `/api/customers/${C1}/addresses/${A1}`)!.body!)).toEqual({
      kind: 'General', label: 'Merkez ofis', addressLine: 'Feritpaşa Mah.\nNo: 7', city: 'Konya', district: 'Selçuklu', postalCode: '42000',
      countryCode: 'TR', isDefault: true, isActive: true, latitude: null, longitude: null,
    });
    await waitFor(() => expect(calls.filter((call) => call.method === 'GET' && call.url === `/api/customers/${C1}/addresses`).length).toBeGreaterThan(before), T);
  });

  it('Özel alanlar tab: without definitions it shows where to add custom fields', async () => {
    await openCard();
    goTo('Özel alanlar');
    expect(await screen.findByText(/Bu kart için tanımlı özel alan yok\. Özel alanları Studio › Özel alanlar bölümünden ekleyebilirsiniz\./, {}, T)).toBeTruthy();
  });

  it('edit: no Kaydet ve yeni, and the Adresler tab lists the addresses', async () => {
    await openCard();
    await settle();
    expect(command('more')).toBeNull();
    fireEvent.click(tab('Adresler')!);
    expect(await screen.findByText('Feritpaşa Mah.', { selector: '.tenant-page-data-grid td' }, T)).toBeTruthy();
  });
});
