// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { WorkspaceSubNav } from './WorkspaceSubNav';

const key = 'manufacturing-orders';
function mount(props: Partial<ComponentProps<typeof WorkspaceSubNav>> = {}) {
  const onNavigate = vi.fn();
  render(<WorkspaceSubNav page={key} railOverride="manufacturing" mode="flyout" locale="tr"
    token="" pageLabels={[]} onNavigate={onNavigate} onSelectModule={() => {}}
    activatedModuleMenuItems={[]} {...props} />);
  return onNavigate;
}
afterEach(cleanup);

it('keeps the Turkish production-orders row and its original route without a search label', () => {
  const onNavigate = mount();
  const nav = screen.getByRole('navigation', { name: 'Üretim' });
  const row = within(nav).getByRole('button', { name: 'Üretim emirleri' });
  expect(row.getAttribute('aria-current')).toBe('page');
  row.click();
  expect(onNavigate).toHaveBeenCalledExactlyOnceWith(key);
});
it('localizes an unlabelled or raw production row even in the narrow navigation mode', () => {
  mount({ narrow: true, locale: 'en', pageLabels: [{ page: key, label: 'manufacturing orders', description: '' }] });
  expect(screen.getByRole('button', { name: 'Production orders' })).toBeTruthy();
});
it('preserves intentional tenant labels and existing hide preferences', () => {
  mount({ pageLabels: [{ page: key, label: 'Firma üretim planı', description: '' }] });
  expect(screen.getByRole('button', { name: 'Firma üretim planı' })).toBeTruthy();
  cleanup();
  mount({ hiddenPages: new Set([key]) });
  expect(screen.queryByRole('button', { name: 'Üretim emirleri' })).toBeNull();
});
