// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useWorkspaceTabs } from './useWorkspaceTabs';
import { workspaceStorageKey } from './workspace-storage';

const TENANT = 'tenant-1';
const pages = Array.from({ length: 12 }, (_, i) => ({ id: `manufacturing-t${i}`, label: `Ekran ${i}` }));

function setup() {
  return renderHook(() => useWorkspaceTabs({
    standaloneStudio: false, embeddedStudioTool: false, tenantId: TENANT, platformSession: false,
    locale: 'tr', pageResults: [], onSelectModule: () => {},
  }));
}

describe('tab limit refused screen', () => {
  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem(workspaceStorageKey(TENANT), JSON.stringify({ tabs: pages, activePage: pages[0].id }));
  });

  it('opens the refused screen after a tab is closed from the limit notice', () => {
    const { result } = setup();
    expect(result.current.moduleTabs).toHaveLength(12);
    act(() => { expect(result.current.setPage('customers')).toBe(false); });
    expect(result.current.notice).toContain('önce bir çalışma sekmesini kapatın');
    act(() => result.current.closeTabForBlockedOpen(result.current.moduleTabs[3].id));
    expect(result.current.moduleTabs.some((tab) => tab.id === 'customers')).toBe(true);
    expect(result.current.moduleTabs).toHaveLength(12);
    expect(result.current.page).toBe('customers');
    expect(result.current.notice).toBe('Sekmeleri kapatmaya devam edebilirsiniz.');

    act(() => {
      result.current.closeTabForBlockedOpen(pages[4].id);
      result.current.closeTabForBlockedOpen(pages[5].id);
    });
    expect(result.current.moduleTabs).toHaveLength(10);
    expect(result.current.moduleTabs.some((tab) => tab.id === 'customers')).toBe(true);
    expect(result.current.moduleTabs.some((tab) => tab.id === pages[4].id || tab.id === pages[5].id)).toBe(false);
    expect(result.current.notice).toBe('Sekmeleri kapatmaya devam edebilirsiniz.');
    act(() => result.current.dismissNotice());
    expect(result.current.notice).toBe('');
  });

  it('retains the pending screen if the first closure optimistically leaves the workspace at the limit', () => {
    const { result } = setup();
    act(() => result.current.setModuleTabs([...pages, { id: 'sales-order-create', label: 'Yeni Sipariş' }]));
    act(() => { expect(result.current.setPage('customers')).toBe(false); });
    act(() => result.current.closeTabForBlockedOpen(pages[2].id));
    expect(result.current.moduleTabs).toHaveLength(12);
    expect(result.current.notice).toContain('önce bir çalışma sekmesini kapatın');
    expect(result.current.moduleTabs.some((tab) => tab.id === 'customers')).toBe(false);
    act(() => result.current.closeTabForBlockedOpen(pages[3].id));
    expect(result.current.moduleTabs).toHaveLength(12);
    expect(result.current.page).toBe('customers');
    expect(result.current.notice).toContain('kapatmaya devam');
  });

  it('clears a stale blocked screen when a tab is closed using the ordinary tab bar', () => {
    const { result } = setup();
    act(() => { expect(result.current.setPage('customers')).toBe(false); });
    act(() => result.current.closeModuleTab(pages[2].id));
    expect(result.current.notice).toBe('');
    expect(result.current.moduleTabs.some((tab) => tab.id === 'customers')).toBe(false);
    act(() => result.current.setNotice('Kaydedildi.'));
    act(() => result.current.closeModuleTab(pages[3].id));
    expect(result.current.notice).toBe('Kaydedildi.');
  });

  it('does not open anything when the notice was dismissed or a tab was closed elsewhere', () => {
    const { result } = setup();
    expect(result.current.moduleTabs).toHaveLength(12);
    act(() => { result.current.setPage('customers'); });
    act(() => result.current.dismissNotice());
    act(() => result.current.closeModuleTab(result.current.moduleTabs[2].id));
    expect(result.current.moduleTabs.some((tab) => tab.id === 'customers')).toBe(false);
  });

  it('does not close a tab with unsaved changes from the notice', () => {
    const { result } = setup();
    expect(result.current.moduleTabs).toHaveLength(12);
    const dirtyId = result.current.moduleTabs[1].id;
    act(() => { result.current.setDirtyTabs(new Set([dirtyId])); });
    act(() => { result.current.setPage('customers'); });
    act(() => result.current.closeTabForBlockedOpen(dirtyId));
    expect(result.current.moduleTabs).toHaveLength(12);
    expect(result.current.moduleTabs.some((tab) => tab.id === dirtyId)).toBe(true);
  });
});

describe('direct workspace links', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('keeps a directly opened Projects tab when another screen is opened', () => {
    window.history.replaceState(null, '', '/?page=projects');
    const { result } = setup();
    expect(result.current.page).toBe('projects');
    expect(result.current.moduleTabs).toEqual([{ id: 'projects', label: 'Projeler' }]);
    act(() => { result.current.setPage('inventory-services'); });
    expect(result.current.moduleTabs.map(tab => tab.id)).toEqual(['projects', 'inventory-services']);
    act(() => { result.current.setPage('projects'); });
    expect(result.current.moduleTabs.map(tab => tab.id)).toEqual(['projects', 'inventory-services']);
  });

  it('does not register a draft while it is opened as a standalone preview', () => {
    window.history.replaceState(null, '', '/?page=customers&systemPreview=a5000000-0000-4000-8000-000000000001');
    const { result } = setup();
    expect(result.current.page).toBe('customers');
    expect(result.current.moduleTabs).toEqual([]);
  });
});
