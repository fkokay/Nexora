import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CommandProvider, ViewActiveContext } from '../commands/CommandProvider';
import TenantCustomPage from '../TenantCustomPage';

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }));
vi.mock('../authApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('../authApi')>()), authenticatedFetch: fetchMock }));

const operation = (name: string, route: string) => ({
  name, label: name, module: 'Test', kind: 'read', pageKind: 'read', method: 'GET', route, parameters: [],
  result: { shape: 'list', rowsPath: null, columns: [] }, sourceOperation: null, fixedBody: null, since: '2026-12-01', deprecated: false, allowed: true,
});
const operations = [operation('proje.listele', '/api/projects/lookup'), operation('depo.listele', '/api/warehouses')];
const definition = {
  schemaVersion: 2,
  components: [{ id: 'in1', type: 'input', name: 'not', props: { inputType: 'text', label: 'Not' } }],
  queries: operations.map((op, index) => ({ id: `q${index}`, name: `liste${index}`, kind: 'read', runOn: 'load', operation: op.name, parameters: [] })),
};
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

afterEach(() => { cleanup(); fetchMock.mockReset(); });

it('reads only the project list again when the hidden tab is shown again', async () => {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.endsWith('/published')) return json({ id: 'p', code: 'p', name: 'Sayfa', revision: 1, forms: [], rights: { view: true, insert: true, update: true, delete: true }, definitionJson: JSON.stringify(definition) });
    if (url === '/api/custom-pages/erp-operations') return json({ operations });
    return json([]);
  });
  const view = (active: boolean) => <CommandProvider><ViewActiveContext.Provider value={active}><TenantCustomPage code="p" token="t" /></ViewActiveContext.Provider></CommandProvider>;
  const reads = (route: string) => fetchMock.mock.calls.filter(([url]) => String(url).startsWith(route)).length;
  const { rerender } = render(view(true));
  await waitFor(() => expect([reads('/api/projects/lookup'), reads('/api/warehouses')]).toEqual([1, 1]));
  rerender(view(false));
  rerender(view(true));
  await waitFor(() => expect(reads('/api/projects/lookup')).toBe(2));
  expect(reads('/api/warehouses')).toBe(1);
});
