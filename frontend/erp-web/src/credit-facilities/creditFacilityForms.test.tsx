import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../action-bar/ActionBar';
import { ActionBarSlotProvider } from '../action-bar/ActionBarSlot';
import { CommandProvider } from '../commands/CommandProvider';
import { KeepAliveViews } from '../WorkspaceComponents';
import { ConfirmDialogHost } from '../confirmDialog';
import CreditFacilitiesPage from '../CreditFacilitiesPage';
import FinancingInstitutionsPage from './FinancingInstitutionsPage';
import { FINANCING_INSTITUTIONS_CHANGED, FINANCING_INSTITUTIONS_URL, type FinancingInstitution } from './financingInstitutions';

// Characterization of the five credit create screens (own routes): the POST bodies, the account / credit guards, the
// repayment prefill from an instalment, the reload and the way back to the list, and the GETs each screen fires.
const schedule = (id: string, dueDate: string, status: string) => ({
  id, dueDate, principalAmount: 1000, interestAmount: 200, feeAmount: 10, status, paidDate: null, notes: null,
});
const facility = (id: string, code: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, code, lenderName: 'Ziraat Bankası', facilityType: 'Loan', currencyCode: 'TRY', approvedLimit: 1000000, startDate: '2026-01-10',
  maturityDate: '2027-01-10', annualInterestRatePercent: 42, status, notes: null, totalDrawdown: 5000, principalRepaid: 0,
  outstandingPrincipal: 5000, openScheduleCount: 1, openScheduleTotal: 1210, schedule: [], movements: [], ...extra,
});
const facilities = [
  facility('f1', 'KRD-001', 'Active', { schedule: [schedule('s1', '2026-12-01', 'Planned')] }),
  facility('f3', 'KRD-003', 'Closed'),
];
const account = (id: string, code: string, currencyCode: string, isActive = true) => ({ id, code, name: code, type: 1, currencyCode, isActive, balance: 0 });
const accounts = [account('a1', 'BNK-TRY', 'TRY'), account('a2', 'BNK-USD', 'USD'), account('a3', 'BNK-OLD', 'TRY', false)];
const bankId = '11111111-aaaa-4444-bbbb-111111111111';
const otherId = '11111111-aaaa-4444-bbbb-222222222222';
const newId = '11111111-aaaa-4444-bbbb-333333333333';
const institutionFixtures: FinancingInstitution[] = [
  { id: bankId, code: 'HLK', name: 'Marmara Finans', kind: 'Bank', isActive: true, rowVersion: 'r-bank' },
  { id: otherId, code: 'FNN', name: 'Marmara Finans', kind: 'Other', isActive: true, rowVersion: 'r-other' },
  { id: '11111111-aaaa-4444-bbbb-444444444444', code: 'ESK', name: 'Pasif Kurum', kind: 'Bank', isActive: false, rowVersion: 'r-old' },
];
const ACTIVE_INSTITUTIONS = FINANCING_INSTITUTIONS_URL + '?activeOnly=true';
let institutions: FinancingInstitution[];
let institutionWriteConflict = false;

const fetchCalls: Array<{ url: string; method: string; body: unknown }> = [];
function respond(url: string): unknown {
  const path = url.split('?')[0];
  if (path === FINANCING_INSTITUTIONS_URL) return institutions;
  if (path === '/api/finance/credit-facilities/') return facilities;
  if (path === '/api/finance/accounts/') return accounts;
  if (path === '/api/finance/credit-facilities/securities') return { items: [], expiringCount: 0, expiredCount: 0 };
  if (path === '/api/finance/credit-facilities/exposure-summary') return { currencies: [], facilities: [] };
  if (path.startsWith('/api/screen-views/')) return { fields: [] };
  return {};
}
vi.mock('../authApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../authApi')>()),
  authenticatedFetch: vi.fn(async (url: string, _token: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET', body = init?.body ? JSON.parse(String(init.body)) : undefined;
    fetchCalls.push({ url: String(url), method, body });
    if (url === FINANCING_INSTITUTIONS_URL && method === 'POST') {
      const row = { ...body, id: newId, isActive: true, rowVersion: 'r-new' } as FinancingInstitution;
      institutions = [...institutions, row];
      return Response.json(row);
    }
    if (url.startsWith(FINANCING_INSTITUTIONS_URL + '/') && method === 'PUT') {
      if (institutionWriteConflict) return Response.json({ error: 'Kurum değişti. Listeyi yenileyin.' }, { status: 409 });
      const row = { ...body, id: url.split('/').at(-1), rowVersion: 'r-updated' } as FinancingInstitution;
      institutions = institutions.map(existing => existing.id === row.id ? row : existing);
      return Response.json(row);
    }
    return new Response(JSON.stringify(respond(String(url))), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }),
}));
beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  if (!HTMLElement.prototype.scrollTo) HTMLElement.prototype.scrollTo = () => {};
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };
  }
});
beforeEach(() => {
  institutions = institutionFixtures.map(row => ({ ...row }));
  institutionWriteConflict = false;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-18T10:00:00'));
});
afterAll(() => vi.unstubAllGlobals());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  fetchCalls.length = 0;
  sessionStorage.clear();
  localStorage.clear();
});
function renderScreen(node: ReactNode) {
  return render(
    <CommandProvider>
      <ActionBarSlotProvider>
        <ActionBar locale="tr" />
        <KeepAliveViews activeKey="v" openKeys={['v']}>{node}</KeepAliveViews>
      </ActionBarSlotProvider>
      <ConfirmDialogHost />
    </CommandProvider>,
  );
}
async function settle(ms = 400) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}
const writes = () => fetchCalls.filter((call) => call.method !== 'GET').map(({ url, method, body }) => ({ url, method, body }));
const gets = (path: string) => fetchCalls.filter((call) => call.method === 'GET' && call.url === path).length;
const allGets = () => fetchCalls.filter((call) => call.method === 'GET').map((call) => call.url).sort();
const anyId = expect.any(String);

// --- Interaction steps (the only part that follows the UI) ---
/** The control of the form label whose own text (without the control and the required mark) is `text`. */
function field(text: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
  const label = Array.from(document.querySelectorAll('label')).find((candidate) => {
    const copy = candidate.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('input, select, textarea, small').forEach((node) => node.remove());
    return copy.textContent?.replace(/[*\s]+$/, '').trim() === text;
  });
  if (!label) throw new Error(`No field "${text}"`);
  return label.querySelector('input, select, textarea')!;
}
function fill(text: string, value: string) {
  fireEvent.change(field(text), { target: { value } });
}
async function save() {
  fireEvent.submit(document.querySelector('form')!);
  await settle();
}
async function chooseInstitution(code: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Banka / finansman kurumu seç' }));
  const dialog = await screen.findByRole('dialog', { name: 'Banka / finansman kurumu seç' });
  expect(within(dialog).queryByRole('option', { name: /Pasif Kurum/ })).toBeNull();
  fireEvent.change(within(dialog).getByPlaceholderText('Kurum kodu veya adı ara'), { target: { value: code } });
  fireEvent.click(within(dialog).getByRole('option', { name: /Marmara Finans/ }));
}
function operationDraft(facilityId: string, view: string) {
  sessionStorage.setItem('credit-facility-operation-draft', JSON.stringify({ facilityId, view }));
}
// ---

const BACK = ['finance-credit-facilities', 'Krediler & Finansman'];
const LOAD_GETS = [
  '/api/finance/accounts/',
  '/api/finance/credit-facilities/',
  '/api/finance/credit-facilities/exposure-summary',
  '/api/finance/credit-facilities/securities?expiryWithinDays=30',
  '/api/screen-views/finance-credit-exposure-facilities/active',
  '/api/screen-views/finance-credit-movements/active',
  '/api/screen-views/finance-credit-schedules/active',
];

describe('Finansman kurumları', () => {
  it('adds Other, then deactivates only the same saved row with its row version', async () => {
    renderScreen(<FinancingInstitutionsPage token="t" role="TenantAdmin" />);
    expect(await screen.findByText('Pasif Kurum')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Yeni', exact: true }));
    const dialog = await screen.findByRole('dialog', { name: 'Yeni finansman kurumu' });
    fireEvent.change(within(dialog).getByLabelText(/Kurum kodu/), { target: { value: 'yeni.f' } });
    fireEvent.change(within(dialog).getByLabelText(/Kurum adı/), { target: { value: 'Yeni Sermaye' } });
    fireEvent.change(within(dialog).getByLabelText('Kurum türü'), { target: { value: 'Other' } });
    expect(writes()).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: /Kaydet/ }));
    const created = await screen.findByText('Yeni Sermaye');
    expect(writes()).toEqual([{ url: FINANCING_INSTITUTIONS_URL, method: 'POST', body: { code: 'YENI.F', name: 'Yeni Sermaye', kind: 'Other' } }]);
    fireEvent.click(created);
    fireEvent.click(screen.getByRole('button', { name: 'Düzenle', exact: true }));
    const edit = await screen.findByRole('dialog', { name: 'Finansman kurumunu düzenle' });
    fireEvent.change(within(edit).getByLabelText('Durum'), { target: { value: 'inactive' } });
    fireEvent.click(within(edit).getByRole('button', { name: /Kaydet/ }));
    await waitFor(() => expect(writes().at(-1)).toEqual({
      url: FINANCING_INSTITUTIONS_URL + '/' + newId, method: 'PUT',
      body: { code: 'YENI.F', name: 'Yeni Sermaye', kind: 'Other', isActive: false, rowVersion: 'r-new' },
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps stale edits in the editor and does not grant mutating controls to a tenant user', async () => {
    renderScreen(<FinancingInstitutionsPage token="t" role="TenantAdmin" />);
    const bank = await screen.findByText('HLK', { exact: true });
    fireEvent.doubleClick(bank);
    const edit = await screen.findByRole('dialog', { name: 'Finansman kurumunu düzenle' });
    const name = within(edit).getByLabelText(/Kurum adı/) as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Yeni ad' } });
    institutionWriteConflict = true;
    fireEvent.click(within(edit).getByRole('button', { name: /Kaydet/ }));
    expect((await within(edit).findByRole('alert')).textContent).toContain('Kurum değişti');
    expect(name.value).toBe('Yeni ad');
    expect(writes().at(-1)?.body).toMatchObject({ rowVersion: 'r-bank' });
    cleanup();
    fetchCalls.length = 0;
    renderScreen(<FinancingInstitutionsPage token="t" role="TenantUser" />);
    const visible = await screen.findByText('HLK', { exact: true });
    fireEvent.doubleClick(visible);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Yeni', exact: true })?.getAttribute('aria-disabled') ?? 'true').toBe('true');
    expect(writes()).toEqual([]);
  });
});

describe('Krediler & Finansman: create screens (characterization)', () => {
  it('Yeni kredi / limit POSTs the facility body, reloads and returns to the list', async () => {
    const onNavigate = vi.fn();
    renderScreen(<CreditFacilitiesPage token="t" role="TenantAdmin" view="facility-create" onNavigate={onNavigate} />);
    await settle(900);
    expect(allGets()).toEqual([...LOAD_GETS, ACTIVE_INSTITUTIONS].sort());
    expect(screen.queryByRole('tab')).toBeNull();
    for (const name of ['Kredi kimliği', 'Limit ve faiz', 'Vade', 'Not']) {
      expect(screen.getByRole('region', { name }).hidden).toBe(false);
    }
    expect(screen.getAllByRole('button', { name: /^Kaydet$/ })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /^Vazgeç$/ })).toHaveLength(1);
    expect(screen.getByRole('button', { name: /^Kaydet$/ }).closest('header'))
      .toBe(screen.getByRole('button', { name: /^Vazgeç$/ }).closest('header'));
    fill('Kod', 'KRD-010');
    fill('Ürün türü', 'Revolving');
    fill('Para birimi', 'usd');
    fill('Onaylı limit', '500000');
    fill('Yıllık faiz (%)', '35.5');
    fill('Vade sonu', '2027-11-18');
    fill('Açıklama', 'BCH');
    await save();
    expect(writes()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Kurumları yönet' }));
    expect(onNavigate).toHaveBeenLastCalledWith('finance-credit-institutions', 'Finansman kurumları');
    expect(field('Kod').value).toBe('KRD-010');
    await chooseInstitution('HLK');
    await save();
    expect(writes()).toEqual([
      {
        url: '/api/finance/credit-facilities/',
        method: 'POST',
        body: {
          code: 'KRD-010', financingInstitutionId: bankId, facilityType: 'Revolving', currencyCode: 'USD', approvedLimit: 500000,
          startDate: '2026-11-18', maturityDate: '2027-11-18', annualInterestRatePercent: 35.5, notes: 'BCH',
        },
      },
    ]);
    expect(gets('/api/finance/credit-facilities/')).toBe(2);
    expect(onNavigate).toHaveBeenLastCalledWith(...BACK);
  });

  it('an empty rate, maturity and note are sent as null', async () => {
    renderScreen(<CreditFacilitiesPage token="t" role="TenantAdmin" view="facility-create" />);
    await settle(900);
    fill('Kod', 'KRD-011');
    await chooseInstitution('FNN');
    fill('Onaylı limit', '1000');
    await save();
    expect(writes()).toEqual([
      {
        url: '/api/finance/credit-facilities/',
        method: 'POST',
        body: {
          code: 'KRD-011', financingInstitutionId: otherId, facilityType: 'Loan', currencyCode: 'TRY', approvedLimit: 1000,
          startDate: '2026-11-18', maturityDate: null, annualInterestRatePercent: null, notes: null,
        },
      },
    ]);
  });

  it('reloads active institutions after a definition changes and will not save the deactivated choice', async () => {
    renderScreen(<CreditFacilitiesPage token="t" role="TenantAdmin" view="facility-create" />);
    await settle();
    fill('Kod', 'KRD-030');
    fill('Onaylı limit', '1000');
    await chooseInstitution('HLK');
    institutions = institutions.map(row => row.id === bankId ? { ...row, isActive: false } : row);
    act(() => { window.dispatchEvent(new Event(FINANCING_INSTITUTIONS_CHANGED)); });
    await waitFor(() => expect(gets(ACTIVE_INSTITUTIONS)).toBe(2));
    await save();
    expect(writes()).toEqual([]);
    expect(field('Kod').value).toBe('KRD-030');
  });

  it('Taksit planla starts with the selected credit (active credits only) and POSTs the instalment; without a credit nothing is sent', async () => {
    const onNavigate = vi.fn();
    operationDraft('f1', 'schedule-create');
    renderScreen(<CreditFacilitiesPage token="t" role="TenantAdmin" view="schedule-create" onNavigate={onNavigate} />);
    await settle(900);
    expect(allGets()).toEqual(LOAD_GETS);
    expect(field('Kredi / limit').value).toBe('f1');
    expect(Array.from((field('Kredi / limit') as HTMLSelectElement).options).map((option) => option.value)).toEqual(['', 'f1']);
    fill('Vade tarihi', '2027-01-15');
    fill('Anapara', '5000');
    fill('Faiz', '450');
    await save();
    expect(writes()).toEqual([
      {
        url: '/api/finance/credit-facilities/f1/schedule',
        method: 'POST',
        body: { dueDate: '2027-01-15', principalAmount: 5000, interestAmount: 450, feeAmount: 0, notes: null },
      },
    ]);
    expect(gets('/api/finance/credit-facilities/')).toBe(2);
    expect(onNavigate).toHaveBeenLastCalledWith(...BACK);
    cleanup();
    fetchCalls.length = 0;
    renderScreen(<CreditFacilitiesPage token="t" role="TenantAdmin" view="schedule-create" />);
    await settle(900);
    fill('Anapara', '5000');
    await save();
    expect(writes()).toEqual([]);
  });

  it('Kullandırım offers only active accounts in the credit currency and POSTs the drawdown with a request id; without an account nothing is sent', async () => {
    const onNavigate = vi.fn();
    operationDraft('f1', 'movement-create');
    renderScreen(<CreditFacilitiesPage token="t" role="TenantAdmin" view="movement-create" onNavigate={onNavigate} />);
    await settle(900);
    expect(allGets()).toEqual(LOAD_GETS);
    expect(field('Kredi / finansman').value).toBe('f1');
    expect(Array.from((field('Kasa / banka hesabı') as HTMLSelectElement).options).map((option) => option.value).filter(Boolean)).toEqual(['a1']);
    fill('Anapara', '20000');
    await save();
    expect(writes()).toEqual([]);
    fill('Kasa / banka hesabı', 'a1');
    fill('İşlem tarihi', '2026-11-17');
    fill('Açıklama', 'İlk kullandırım');
    await save();
    expect(writes()).toEqual([
      {
        url: '/api/finance/credit-facilities/f1/drawdowns',
        method: 'POST',
        body: { requestId: anyId, financialAccountId: 'a1', transactionDate: '2026-11-17', principalAmount: 20000, notes: 'İlk kullandırım' },
      },
    ]);
    expect(gets('/api/finance/credit-facilities/')).toBe(2);
    expect(onNavigate).toHaveBeenLastCalledWith(...BACK);
  });

  it('Geri ödeme from an instalment starts prefilled and POSTs the repayment with the instalment', async () => {
    const onNavigate = vi.fn();
    sessionStorage.setItem(
      'credit-facility-payment-draft',
      JSON.stringify({ facilityId: 'f1', scheduleId: 's1', principal: '1000', interest: '200', fee: '10' }),
    );
    renderScreen(<CreditFacilitiesPage token="t" role="TenantAdmin" view="repayment-create" onNavigate={onNavigate} />);
    await settle(900);
    expect(allGets()).toEqual(LOAD_GETS);
    expect(field('Kredi / finansman').value).toBe('f1');
    expect(field('Ödeme planı').value).toBe('s1');
    expect([field('Anapara').value, field('Faiz').value, field('Ücret / komisyon').value]).toEqual(['1000', '200', '10']);
    fill('Kasa / banka hesabı', 'a1');
    await save();
    expect(writes()).toEqual([
      {
        url: '/api/finance/credit-facilities/f1/repayments',
        method: 'POST',
        body: {
          requestId: anyId, financialAccountId: 'a1', creditFacilityScheduleId: 's1', transactionDate: '2026-11-18',
          principalAmount: 1000, interestAmount: 200, feeAmount: 10, notes: null,
        },
      },
    ]);
    expect(onNavigate).toHaveBeenLastCalledWith(...BACK);
  });

  it('Teminat kaydı starts with the selected credit and POSTs the security in the credit currency', async () => {
    const onNavigate = vi.fn();
    operationDraft('f1', 'security-create');
    renderScreen(<CreditFacilitiesPage token="t" role="TenantAdmin" view="security-create" onNavigate={onNavigate} />);
    await settle(900);
    expect(allGets()).toEqual(LOAD_GETS);
    expect(field('Bağlı kredi').value).toBe('f1');
    fill('Kayıt türü', 'Collateral');
    fill('Kod', 'TM-9');
    fill('Veren kurum / taraf', 'Ziraat');
    fill('Lehtar', 'Gümrük');
    fill('Tutar', '75000');
    fill('Komisyon tutarı', '125.5');
    fill('Vade tarihi', '2027-05-01');
    await save();
    expect(writes()).toEqual([
      {
        url: '/api/finance/credit-facilities/f1/securities',
        method: 'POST',
        body: {
          type: 'Collateral', code: 'TM-9', issuer: 'Ziraat', beneficiary: 'Gümrük', amount: 75000, currencyCode: 'TRY',
          commissionAmount: 125.5, issueDate: '2026-11-18', expiryDate: '2027-05-01', notes: null,
        },
      },
    ]);
    expect(gets('/api/finance/credit-facilities/')).toBe(2);
    expect(onNavigate).toHaveBeenLastCalledWith(...BACK);
  });

  it('Vazgeç on an untouched form returns to the list without a request (full-page record form)', async () => {
    for (const view of ['facility-create', 'schedule-create', 'movement-create', 'repayment-create', 'security-create'] as const) {
      const onNavigate = vi.fn();
      renderScreen(<CreditFacilitiesPage token="t" role="TenantAdmin" view={view} onNavigate={onNavigate} />);
      await settle(300);
      fireEvent.click(screen.getByRole('button', { name: /Vazgeç/ }));
      await settle(100);
      expect(onNavigate).toHaveBeenLastCalledWith(...BACK);
      cleanup();
    }
    expect(writes()).toEqual([]);
  });

  it('after a field changed, Vazgeç and Esc ask first; staying keeps the form, Devam returns to the list', async () => {
    for (const view of ['facility-create', 'schedule-create', 'movement-create', 'repayment-create', 'security-create'] as const) {
      const onNavigate = vi.fn();
      renderScreen(<CreditFacilitiesPage token="t" role="TenantAdmin" view={view} onNavigate={onNavigate} />);
      await settle(300);
      const field = document.querySelector<HTMLInputElement>('form textarea, form input[type="text"], form input:not([type])')!;
      fireEvent.change(field, { target: { value: 'Değişti' } });
      fireEvent.click(screen.getByRole('button', { name: /Vazgeç/ }));
      await settle(100);
      const dialog = () => screen.getByRole('alertdialog');
      expect(within(dialog()).getByText('Kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?')).toBeTruthy();
      fireEvent.click(within(dialog()).getAllByRole('button').find((button) => !/Devam/.test(button.textContent ?? ''))!);
      await settle(100);
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(onNavigate, view).not.toHaveBeenCalled();
      fireEvent.keyDown(window, { key: 'Escape' });
      await settle(100);
      fireEvent.click(within(dialog()).getByRole('button', { name: /Devam/ }));
      await settle(100);
      expect(onNavigate, view).toHaveBeenLastCalledWith(...BACK);
      cleanup();
    }
    expect(writes()).toEqual([]);
  });

  it('a company user sees none of the create forms', async () => {
    for (const view of ['facility-create', 'schedule-create', 'movement-create', 'repayment-create', 'security-create'] as const) {
      renderScreen(<CreditFacilitiesPage token="t" role="TenantUser" view={view} />);
      await settle(300);
      expect(document.querySelector('form')).toBeNull();
      cleanup();
    }
  });
});
