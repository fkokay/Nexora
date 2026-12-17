import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Suspense } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspacePageRouter } from '../WorkspacePageRouter';
import { CommandProvider } from '../commands/CommandProvider';
import { useSystemPageMap } from './useSystemPageMap';
import { setPageParams } from '../pageNavigation';
import employeeCatalog from './hrEmployeeCreateOperations.fixture.json';
import type * as AppTypes from '../erp-types';

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../erpApi', () => ({ api }));
vi.mock('../CustomersPage', () => ({ CustomersPage: ({ initialEdit }: { initialEdit?: boolean }) => <div>{initialEdit ? 'Eski cari düzenleme' : 'Eski cari ekranı'}</div> }));

const tenant = { id: 't1', name: 'Firma', role: 'TenantAdmin' } as unknown as AppTypes.Tenant;
const noop = () => {};

function Harness({ page = 'customer-edit' }: { page?: string }) {
  const systemPages = useSystemPageMap('tok', 't1');
  return <Suspense fallback={<div>Suspense…</div>}>
    <WorkspacePageRouter page={page} token="tok" tenant={tenant} locale="tr" platformStatus="" selectedModuleMenu={null}
      pendingCustomerInvoiceId={null} initialCustomerSearch="" onOpenSalesInvoice={noop} onOpenPurchaseInvoices={noop}
      onInitialInvoiceOpened={noop} pendingPurchaseSupplier={null} onInitialSupplierOpened={noop} onNavigate={noop}
      onLocaleChange={noop} onThemeChange={noop} requestApi={api as never} onOpenStudio={noop} onDevelopModuleStarter={noop}
      systemPages={systemPages} />
  </Suspense>;
}

const definitionJson = JSON.stringify({ schemaVersion: 2, components: [{ id: 'h', type: 'heading', props: { text: 'Kart {{sayfa.parametre.customerId}}' } }], queries: [] });
const aliasRuntime = {
  screens: { 'customer-create': { mode: 'standard', revision: 1 } },
  aliases: { 'customer-edit': { screenKey: 'customer-create', param: 'customerId' } },
};

function mockServer(runtime: unknown) {
  api.mockImplementation(async (endpoint: string) => {
    if (endpoint === '/api/system-pages/runtime') return runtime;
    if (endpoint === '/api/system-pages/customer-create/published')
      return { id: 'p1', code: '@customer-create', name: 'Cari kart', description: null, revision: 1, forms: [], rights: { view: true }, definitionJson, screenKey: 'customer-create', source: 'standard', standardVersion: 1 };
    throw new Error(`unexpected ${endpoint}`);
  });
}

const employeeCode = 'hr-employee-create';
const employeeView = 'hr-employee-view';
const E1 = '44444444-0000-0000-0000-000000000001';
const employeeRuntime = {
  screens: { [employeeCode]: { mode: 'standard', revision: 1 } },
  aliases: { [employeeView]: { screenKey: employeeCode, param: 'employeeId' } },
};
const employeeDefinition = JSON.stringify(JSON.parse(readFileSync(resolve(process.cwd(),
  '../../src/Hosts/AIERP.Api/SystemPages/Standards/hr-employee-create.json'), 'utf8')).definition);

function mockEmployeeServer(runtime: unknown = employeeRuntime) {
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    if (endpoint === '/api/system-pages/runtime') return runtime;
    if (endpoint === `/api/system-pages/${employeeCode}/published`)
      return { id: 'hr', code: `@${employeeCode}`, name: 'Personel kartı', description: null, revision: 1, forms: [],
        rights: { view: true, insert: true, update: true, delete: true }, definitionJson: employeeDefinition, screenKey: employeeCode, source: 'standard', standardVersion: 5 };
    if (endpoint === '/api/custom-pages/erp-operations') return employeeCatalog;
    if (endpoint === `/api/hr/employees/${E1}` && (!init?.method || init.method === 'GET'))
      return { id: E1, personnelCode: 'P-0001', fullName: 'Ayşe Yılmaz', department: 'Depo', hireDate: '2024-03-01', status: 'Active', rowVersion: 'rv-1' };
    throw new Error(`unexpected ${init?.method ?? 'GET'} ${endpoint}`);
  });
}

afterEach(() => { cleanup(); api.mockReset(); setPageParams('customer-edit', {}); setPageParams('customer-create', {}); setPageParams(employeeCode, {}); setPageParams(employeeView, {}); });

describe('system page aliases (E7)', () => {
  it('opens the target system page in the alias tab with the alias tab params', async () => {
    setPageParams('customer-edit', { customerId: 'c-1' });
    mockServer(aliasRuntime);
    render(<Harness />);
    // İlk testte tembel yüklenen sayfa modülü derlenir.
    expect(await screen.findByText('Kart c-1', {}, { timeout: 15000 })).toBeTruthy();
    expect(screen.queryByText('Eski cari düzenleme')).toBeNull();
  });

  it('a restored alias tab without its param stays on the legacy screen', async () => {
    mockServer(aliasRuntime);
    render(<Harness />);
    expect(await screen.findByText('Eski cari düzenleme')).toBeTruthy();
    expect(api).not.toHaveBeenCalledWith('/api/system-pages/customer-create/published', 'tok');
  });

  it('waits for the map, then renders legacy when the runtime has no alias or its target is not mapped', async () => {
    setPageParams('customer-edit', { customerId: 'c-1' });
    mockServer({ screens: { 'customer-create': { mode: 'standard', revision: 1 } } });
    const first = render(<Harness />);
    expect(screen.getByText('Sayfa yükleniyor…')).toBeTruthy();
    expect(await screen.findByText('Eski cari düzenleme')).toBeTruthy();
    first.unmount();
    mockServer({ screens: {}, aliases: aliasRuntime.aliases });
    render(<Harness />);
    expect(await screen.findByText('Eski cari düzenleme')).toBeTruthy();
  });

  it('Eski ekranda aç on the alias switches the target key to legacy', async () => {
    setPageParams('customer-edit', { customerId: 'c-1' });
    mockServer(aliasRuntime);
    render(<Harness />);
    await screen.findByText('Kart c-1', {}, { timeout: 15000 });
    fireEvent.click(screen.getByRole('button', { name: 'Eski ekranda aç' }));
    expect(await screen.findByText('Eski cari düzenleme')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Yeni tasarıma dön/ }));
    expect(await screen.findByText('Kart c-1')).toBeTruthy();
  });
});

describe('employee view alias', () => {
  it('opens a separate read-only card without resetting unsaved edits in the open editor', async () => {
    setPageParams(employeeCode, { employeeId: E1 });
    mockEmployeeServer();
    function Tabs({ viewing }: { viewing: boolean }) {
      return <CommandProvider><section aria-label="Düzenleme sekmesi"><Harness page={employeeCode} /></section>
        {viewing && <section aria-label="Görüntüleme sekmesi"><Harness page={employeeView} /></section>}</CommandProvider>;
    }
    const { rerender } = render(<Tabs viewing={false} />);
    const edit = within(screen.getByRole('region', { name: 'Düzenleme sekmesi' }));
    const editField = await edit.findByDisplayValue('Ayşe Yılmaz') as HTMLInputElement;
    expect(editField.disabled || editField.readOnly).toBe(false);
    fireEvent.change(editField, { target: { value: 'Yerel düzenleme' } });

    act(() => setPageParams(employeeView, { employeeId: E1, mode: 'view' }));
    rerender(<Tabs viewing />);
    const view = within(screen.getByRole('region', { name: 'Görüntüleme sekmesi' }));
    expect(await view.findByRole('heading', { name: 'Ayşe Yılmaz' })).toBeTruthy();
    expect(view.getByText(/Salt okunur/)).toBeTruthy();
    expect(view.queryByRole('textbox')).toBeNull();
    expect(edit.getByDisplayValue('Yerel düzenleme')).toBe(editField);
    expect(view.queryByRole('button', { name: 'Eski ekranda aç' })).toBeNull();
    expect(api.mock.calls.filter(([url]) => url === `/api/hr/employees/${E1}`)).toHaveLength(2);
  });

  it.each([
    ['a missing mode', { employeeId: E1 }, employeeRuntime],
    ['a missing employee', { mode: 'view' }, employeeRuntime],
    ['an unmapped employee standard', { employeeId: E1, mode: 'view' }, { screens: {}, aliases: {} }],
  ] as const)('never falls back to an editor for %s', async (_case, params, runtime) => {
    setPageParams(employeeView, params);
    mockEmployeeServer(runtime);
    render(<Harness page={employeeView} />);
    expect(await screen.findByText(/Personel kartını görüntülemek için/)).toBeTruthy();
    expect(api.mock.calls.some(([url]) => url.includes('/published') || url.startsWith('/api/hr/employees'))).toBe(false);
  });
});
