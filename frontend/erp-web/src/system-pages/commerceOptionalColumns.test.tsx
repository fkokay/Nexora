import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { CommandProvider } from '../commands/CommandProvider';
import { DataTableGrid } from '../custom-page/DataTableGrid';

const books = vi.hoisted(() => ({ sheets: [] as unknown[][][] }));
vi.mock('xlsx', () => ({
  utils: { book_new: () => ({}), aoa_to_sheet: (data: unknown[][]) => { books.sheets.push(data); return {}; }, book_append_sheet: () => {} },
  writeFileXLSX: () => {},
}));

const samples = [
  ['sales-orders', 'currencyCode', 'USD', 'Döviz'],
  ['sales-purchase-quotes', 'lineCount', 57, 'Satır'],
  ['foreign-trade', 'transportMode', 'Road', 'Taşıma'],
] as const;

afterEach(() => { cleanup(); localStorage.clear(); books.sheets.length = 0; });

it.each(samples)('%s leaves the existing layout and Excel intact until an optional field is selected', async (key, code, value, label) => {
  const envelope = JSON.parse(readFileSync(resolve(process.cwd(), '../../src/Hosts/AIERP.Api/SystemPages/Standards', key + '.json'), 'utf8'));
  const { props } = envelope.definition.components.find((component: { id: string }) => component.id === 'liste');
  const rollout = envelope.updates.find((item: { id: string }) => item.id === 'opt-cols');
  const added = rollout.append.find((item: { prop: string }) => item.prop === 'columns').values as string[];
  expect(props.columns.slice(-added.length)).toEqual(added);
  expect(props.optionalColumnsRollout).toContain(code);
  expect(props.optionalColumns).toEqual(expect.arrayContaining(props.optionalColumnsRollout));
  const labels = Object.fromEntries((props.columnLabels as string[]).map(item => item.split('=')));
  const visibleCodes = (props.columns as string[]).filter(field => !props.optionalColumns.includes(field));
  const headers = () => screen.getAllByRole('columnheader').filter(cell => cell.className !== 'advanced-grid-select-cell');
  const grid = () => <CommandProvider><DataTableGrid gridId={key} title="Liste" description="" style={{}}
    columns={props.columns} optionalColumns={props.optionalColumns} columnLabels={labels}
    state={{
      rows: [{ id: 'fixture-row', [visibleCodes[0]]: 'QA-101', [code]: value }],
      rowCount: 1, truncated: false, loading: false, error: '', ran: true,
      columns: (props.columns as string[]).map(field => ({ code: field, label: labels[field] ?? field })),
    }} /></CommandProvider>;
  const chooser = () => Array.from(document.querySelectorAll('.advanced-grid-column-setting'))
    .find(row => row.querySelector('label')?.textContent === label)!.querySelector<HTMLInputElement>('input[type=checkbox]')!;

  const first = render(grid());
  expect(headers().map(cell => cell.textContent)).toEqual(visibleCodes.map(field => labels[field] ?? field));
  expect(chooser().checked).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'XLSX' }));
  await waitFor(() => expect(books.sheets).toHaveLength(1));
  expect(books.sheets[0][0]).not.toContain(label);
  expect(books.sheets[0][1]).not.toContain(value);
  fireEvent.click(chooser());
  expect(headers().at(-1)?.textContent).toBe(label);
  fireEvent.click(screen.getByRole('button', { name: 'XLSX' }));
  await waitFor(() => expect(books.sheets).toHaveLength(2));
  expect(books.sheets[1][0]).toContain(label);
  first.unmount();
  render(grid());
  expect(chooser().checked).toBe(true);
  fireEvent.click(chooser());
  expect(chooser().checked).toBe(false);
});
