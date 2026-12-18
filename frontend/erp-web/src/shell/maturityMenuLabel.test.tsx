// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { WorkspaceSubNav } from './WorkspaceSubNav';

const key = 'finance-maturities';
function mount(props: Partial<ComponentProps<typeof WorkspaceSubNav>> = {}) {
  const onNavigate = vi.fn();
  render(<WorkspaceSubNav page={key} railOverride="finance" mode="flyout" locale="tr"
    token="" pageLabels={[]} onNavigate={onNavigate} onSelectModule={() => {}}
    activatedModuleMenuItems={[]} {...props} />);
  return onNavigate;
}
afterEach(cleanup);

it('keeps Vade Takibi under the same Finance group and opens its original route if the known search label is absent', () => {
  const onNavigate = mount();
  const group = 'Alacak, borç ve finansman';
  fireEvent.click(screen.getByRole('button', { name: group }));
  const nav = screen.getByRole('navigation', { name: group });
  const row = within(nav).getByRole('button', { name: 'Vade Takibi' });
  expect(row.getAttribute('aria-current')).toBe('page');
  fireEvent.click(row);
  expect(onNavigate).toHaveBeenCalledExactlyOnceWith(key);
});
it('localizes a raw label in the narrow finance menu without changing the group', () => {
  mount({ narrow: true, locale: 'en', pageLabels: [{ page: key, label: 'finance maturities', description: '' }] });
  fireEvent.click(screen.getByRole('button', { name: 'Receivables, payables and financing' }));
  expect(screen.getByRole('button', { name: 'Maturity tracking' })).toBeTruthy();
});
it('preserves tenant wording and the ability to hide the route in the menu', () => {
  mount({ pageLabels: [{ page: key, label: 'Firma vadeleri', description: '' }] });
  fireEvent.click(screen.getByRole('button', { name: 'Alacak, borç ve finansman' }));
  expect(screen.getByRole('button', { name: 'Firma vadeleri' })).toBeTruthy();
  cleanup();
  mount({ hiddenPages: new Set([key]) });
  fireEvent.click(screen.getByRole('button', { name: 'Alacak, borç ve finansman' }));
  expect(screen.queryByRole('button', { name: 'Vade Takibi' })).toBeNull();
});
