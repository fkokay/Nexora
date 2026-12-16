import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { CommandProvider } from '../commands/CommandProvider';
import { ALL_GRID_TOOLS, DataTableGrid, gridToolsOf, type DataTableGridProps } from './DataTableGrid';

const xlsx = vi.hoisted(() => ({ sheets: [] as unknown[][][] }));
vi.mock('xlsx', () => ({
  utils: { book_new: () => ({}), aoa_to_sheet: (data: unknown[][]) => { xlsx.sheets.push(data); return {}; }, book_append_sheet: () => {} },
  writeFileXLSX: () => {},
}));
import type { QueryState } from './usePageQueries';
import type { RowAction } from '../TenantCustomPage';

afterEach(() => { cleanup(); localStorage.clear(); });
// jsdom'da yok: ızgara sıralamada kaydırmayı başa alır.
if (!Element.prototype.scrollTo) Element.prototype.scrollTo = () => undefined;

const rows = [
  { id: 'a', kod: 'K1', ad: 'Elma', durum: 'Aktif', miktar: 3, birim: 'Adet' },
  { id: 'b', kod: 'K2', ad: 'Armut', durum: 'Pasif', miktar: 5, birim: 'Kg' },
];
const state: QueryState = {
  rows, rowCount: rows.length, truncated: false, loading: false, error: '', ran: true,
  columns: [{ code: 'kod', label: 'Kod' }, { code: 'ad', label: 'Ad' }, { code: 'durum', label: 'Durum' }, { code: 'miktar', label: 'Miktar', dataType: 'decimal' }, { code: 'birim', label: 'Birim' }],
};

function Harness(props: Partial<DataTableGridProps> & { onSelected?: (row: Record<string, unknown> | null) => void }) {
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  return <CommandProvider>
    <DataTableGrid gridId="custom-page.p.t" state={state} columns={['ad', 'kod', 'durum', 'miktar']} title="Kartlar" description="" style={{}}
      columnLabels={{ ad: 'Ürün adı' }} columnUnits={{ miktar: 'birim' }} valueLabels={{ durum: { Pasif: 'Kapalı' } }}
      selected={selected} onSelect={(row) => { setSelected(row); props.onSelected?.(row); }} {...props} />
  </CommandProvider>;
}

const dataRows = () => Array.from(document.querySelectorAll<HTMLElement>('.tenant-page-data-grid tbody tr'));
const dataCells = (row: HTMLElement) => Array.from(row.querySelectorAll('td:not(.advanced-grid-select-cell)')).map((cell) => cell.textContent);

describe('DataTableGrid (gelişmiş ızgara)', () => {
  it('sütunları tasarımcı sırasıyla, etiket, birim ve değer etiketleriyle gelişmiş ızgarada çizer', () => {
    render(<Harness />);
    const grid = document.querySelector('.tenant-page-data-grid .advanced-grid');
    expect(grid).not.toBeNull();
    const headers = Array.from(document.querySelectorAll('.tenant-page-data-grid thead th:not(.advanced-grid-select-cell)')).map((cell) => cell.textContent);
    expect(headers).toEqual(['Ürün adı', 'Kod', 'Durum', 'Miktar']);
    expect(dataCells(dataRows()[0])).toEqual(['Elma', 'K1', 'Aktif', '3 Adet']);
    expect(dataCells(dataRows()[1])[2]).toBe('Kapalı');
    // Yerleşik listelerdeki araçlar: sütun filtreleri, sütun seçici ve pivot.
    expect(screen.getAllByText('Sütun filtreleri').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Sütunlar').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Pivot görünümü').length).toBeGreaterThan(0);
    expect(document.querySelector('.advanced-grid-pagination button:disabled')?.classList.contains('is-disabled')).toBe(true);
  });

  it('renders real booleans as read-only markers without remapping string states or unavailable values', () => {
    const booleanState = {
      ...state,
      rows: [{ kod: 'K1', flag: true, durum: 'Aktif' }, { kod: 'K2', flag: false, durum: 'Pasif' }, { kod: 'K3', flag: null, durum: 'Aktif' }],
      columns: [...state.columns, { code: 'flag', label: 'Active flag', dataType: 'boolean' }],
      rowCount: 3,
    };
    render(<Harness state={booleanState} columns={['kod', 'flag', 'durum']}
      formats={{ durum: 'status', flag: 'status' }}
      valueLabels={{ flag: { true: 'Açık', false: 'Kapalı' } }} />);
    const marker = (row: HTMLElement) => row.querySelector('.nx-grid-boolean');

    expect(marker(dataRows()[0])?.getAttribute('data-value')).toBe('true');
    expect(marker(dataRows()[0])?.textContent).toBe('Açık');
    expect(marker(dataRows()[1])?.getAttribute('data-value')).toBe('false');
    expect(marker(dataRows()[1])?.textContent).toBe('Kapalı');
    expect(marker(dataRows()[1])?.querySelector('input, button, [tabindex]')).toBeNull();
    expect(marker(dataRows()[1])?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(marker(dataRows()[2])).toBeNull();
    expect(dataCells(dataRows()[2])[1]).toBe('—');
    expect(dataRows()[0].querySelector('.tenant-page-tag')?.textContent).toBe('Aktif');
  });

  it('sistem sayfası ızgarasında dar veri sütunlarına içerik genişliği verir ve durum sütununu korur', () => {
    render(<Harness formats={{ kod: 'code', miktar: 'number', durum: 'status' }} />);
    const headers = Array.from(document.querySelectorAll<HTMLElement>('.tenant-page-data-grid thead th:not(.advanced-grid-select-cell)'));
    expect(headers.map((header) => (header as HTMLTableCellElement).style.width)).toEqual(['176px', '116px', '128px', '104px']);
    expect(headers[2].textContent).toBe('Durum');
  });

  it('başlık tıklaması sıralar', () => {
    render(<Harness />);
    const header = Array.from(document.querySelectorAll<HTMLElement>('.tenant-page-data-grid thead th')).find((cell) => cell.textContent?.startsWith('Ürün adı'))!;
    fireEvent.click(header);
    expect(dataRows().map((row) => dataCells(row)[0])).toEqual(['Armut', 'Elma']);
    expect(header.getAttribute('aria-sort')).toBe('ascending');
  });

  it('satır tıklaması sayfa seçimini (güncel satır) değiştirir; onay kutusu seçimi değiştirmez', () => {
    const onSelected = vi.fn();
    render(<Harness onSelected={onSelected} />);
    fireEvent.click(dataRows()[1]);
    expect(onSelected).toHaveBeenCalledTimes(1);
    expect(onSelected).toHaveBeenLastCalledWith(rows[1]);
    expect(dataRows()[1].getAttribute('aria-current')).toBe('true');
    // Aynı satıra yeniden tıklama seçimi kaldırır.
    fireEvent.click(dataRows()[1]);
    expect(onSelected).toHaveBeenLastCalledWith(null);
    expect(dataRows()[1].getAttribute('aria-current')).toBeNull();
    // Onay kutusu ızgara içi çoklu seçimdir.
    onSelected.mockClear();
    const box = within(dataRows()[0]).getByRole('checkbox');
    fireEvent.click(box);
    expect((box as HTMLInputElement).checked).toBe(true);
    expect(dataRows()[0].getAttribute('aria-selected')).toBe('true');
    expect(onSelected).not.toHaveBeenCalled();
  });

  it('satır işlemi kendi satırıyla çalışır ve satır seçimini değiştirmez', () => {
    const run = vi.fn();
    const onSelected = vi.fn();
    const action: RowAction = { id: 'ac', label: 'Aç', visible: (row) => row.id !== 'b', disabled: () => null, run };
    render(<Harness onSelected={onSelected} rowActions={[action]} />);
    expect(within(dataRows()[1]).queryByRole('button', { name: 'Aç' })).toBeNull();
    fireEvent.click(within(dataRows()[0]).getByRole('button', { name: 'Aç' }));
    expect(run).toHaveBeenCalledWith(rows[0], expect.any(HTMLElement));
    expect(onSelected).not.toHaveBeenCalled();
  });

  it('kod sütununa tek tıklama satırı açar; satırın diğer yeri seçimi korur ve çift tıklama ile Enter da açar', () => {
    const open = vi.fn();
    const onSelected = vi.fn();
    render(<Harness onOpenRow={open} onSelected={onSelected} formats={{ kod: 'code' }} />);
    const code = within(dataRows()[0]).getByRole('button', { name: 'K1' });
    expect(code.className).toContain('tenant-page-code-open');
    fireEvent.click(code);
    expect(open).toHaveBeenLastCalledWith(rows[0]);
    expect(onSelected).toHaveBeenLastCalledWith(rows[0]);
    open.mockClear();
    fireEvent.click(within(dataRows()[1]).getByText('Kapalı'));
    expect(open).not.toHaveBeenCalled();
    expect(onSelected).toHaveBeenLastCalledWith(rows[1]);
    fireEvent.doubleClick(dataRows()[0]);
    expect(open).toHaveBeenLastCalledWith(rows[0]);
    fireEvent.keyDown(dataRows()[1], { key: 'Enter' });
    expect(open).toHaveBeenLastCalledWith(rows[1]);
    expect(dataRows()[1].getAttribute('aria-current')).toBe('true');
  });

  it('görünüm ayarlarını sayfa ve bileşen kimliğinden türeyen anahtarla saklar', () => {
    render(<Harness />);
    expect(localStorage.getItem('nexora.grid.custom-page.p.t')).not.toBeNull();
  });

  it('toolbarToggles: Sütunlar menüsünün yanında aria-pressed düğme çizer; tıklama ve klavye (Enter) değiştirir', () => {
    function ToggleHarness() {
      const [open, setOpen] = useState(false);
      return <Harness toolbarToggles={[{ id: 'detayPaneli', label: 'Detay paneli', pressed: open, onToggle: () => setOpen((value) => !value) }]} />;
    }
    render(<ToggleHarness />);
    const toggle = screen.getByRole('button', { name: 'Detay paneli' });
    expect(toggle.getAttribute('type')).toBe('button');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(toggle.classList.contains('active')).toBe(false);
    expect(toggle.closest('.advanced-grid-toolbar')).toBeTruthy();
    // Görünüm menüsüne toplanmaz (data-grid-tool değil): dar çubukta ve tam ekranda da çubukta kalır.
    expect(toggle.hasAttribute('data-grid-tool')).toBe(false);
    expect(toggle.previousElementSibling?.querySelector('summary')?.textContent).toBe('Sütunlar');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Detay paneli' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Detay paneli' }).classList.contains('active')).toBe(true);
    // Yerel <button>: Enter/Boşluk tarayıcıda tıklama üretir; odaklanabilir olması yeterlidir.
    screen.getByRole('button', { name: 'Detay paneli' }).focus();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Detay paneli' }));
    fireEvent.click(screen.getByRole('button', { name: 'Detay paneli' }));
    expect(screen.getByRole('button', { name: 'Detay paneli' }).getAttribute('aria-pressed')).toBe('false');
    // Tam ekranda da çubukta kalır.
    fireEvent.click(screen.getByTitle('Tam ekran'));
    expect(screen.getByRole('button', { name: 'Detay paneli' })).toBeTruthy();
  });

  it('toolbarToggles verilmezse düğme çizilmez', () => {
    render(<Harness />);
    expect(screen.queryByRole('button', { name: 'Detay paneli' })).toBeNull();
  });

  it('gridToolsOf: showCsv ve showSelectedExport yoksa açık, yalnız false kapatır', () => {
    expect(gridToolsOf(undefined)).toEqual(ALL_GRID_TOOLS);
    expect(gridToolsOf({ showCsv: false, showSelectedExport: false })).toMatchObject({ export: true, csv: false, selectedExport: false });
    expect(gridToolsOf({ showCsv: true, showSelectedExport: 'hayır' })).toMatchObject({ csv: true, selectedExport: true });
  });

  it('onay kutusuyla seçim varken "Excel (seçilenler)" yalnız seçili satırları görünen sütun ve biçimlerle aktarır', async () => {
    render(<Harness />);
    expect(screen.queryByRole('toolbar', { name: 'Toplu işlemler' })).toBeNull();
    xlsx.sheets.length = 0;
    fireEvent.click(within(dataRows()[1]).getByRole('checkbox'));
    const bulk = screen.getByRole('toolbar', { name: 'Toplu işlemler' });
    fireEvent.click(within(bulk).getByRole('button', { name: 'Excel (seçilenler)' }));
    await waitFor(() => expect(xlsx.sheets).toHaveLength(1));
    expect(xlsx.sheets[0]).toEqual([['Ürün adı', 'Kod', 'Durum', 'Miktar'], ['Armut', 'K2', 'Kapalı', '5 Kg']]);
  });

  it('satır kümesi aynı sayıyla yenilenince işaretler kalkar: "Seçilenleri sil" başka kayıtlara ulaşmaz', () => {
    const run = vi.fn(async () => true);
    const view = (current: QueryState) => <CommandProvider><DataTableGrid gridId="g" state={current} columns={['kod', 'ad']} title="T" description="" style={{}}
      bulkDelete={{ disabledReason: null, run }} /></CommandProvider>;
    const { rerender } = render(view(state));
    fireEvent.click(within(dataRows()[1]).getByRole('checkbox'));
    expect(document.querySelectorAll('tbody input[type=checkbox]:checked')).toHaveLength(1);
    // Aynı satır kümesiyle yeniden çizim işareti korur.
    rerender(view(state));
    expect(document.querySelectorAll('tbody input[type=checkbox]:checked')).toHaveLength(1);
    // Yenileme: aynı satır sayısı, başka kayıtlar (r1 artık başka satırdır).
    const refreshed = [{ id: 'c', kod: 'K3', ad: 'Ayva', durum: 'Aktif', miktar: 1, birim: 'Adet' }, { id: 'd', kod: 'K4', ad: 'Nar', durum: 'Aktif', miktar: 2, birim: 'Adet' }];
    rerender(view({ ...state, rows: refreshed }));
    expect(document.querySelectorAll('tbody input[type=checkbox]:checked')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Seçilenleri sil' })).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

  it('showSelectedExport: false seçimde toplu aktarım çubuğunu çizmez', () => {
    render(<Harness tools={{ ...ALL_GRID_TOOLS, selectedExport: false }} />);
    fireEvent.click(within(dataRows()[0]).getByRole('checkbox'));
    expect(screen.queryByRole('button', { name: 'Excel (seçilenler)' })).toBeNull();
  });

  it('CSV düğmesi UTF-8 BOM ve virgül ayraçla görünen sütunları indirir (seçim varsa yalnız seçilenler); showCsv: false gizler', async () => {
    const blobs: Blob[] = [];
    const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => { blobs.push(blob as Blob); return 'blob:x'; });
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      const { unmount } = render(<Harness />);
      fireEvent.click(within(dataRows()[0]).getByRole('checkbox'));
      fireEvent.click(screen.getAllByRole('button', { name: 'CSV' })[0]);
      expect(blobs).toHaveLength(1);
      const bytes = new Uint8Array(await blobs[0].arrayBuffer());
      expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
      const text = new TextDecoder().decode(bytes.slice(3));
      expect(text).toBe('"Ürün adı","Kod","Durum","Miktar"\r\n"Elma","K1","Aktif","3 Adet"');
      unmount();
      render(<Harness tools={{ ...ALL_GRID_TOOLS, csv: false }} />);
      expect(screen.queryByRole('button', { name: 'CSV' })).toBeNull();
      expect(screen.getAllByRole('button', { name: 'XLSX' }).length).toBeGreaterThan(0);
    } finally { create.mockRestore(); revoke.mockRestore(); click.mockRestore(); }
  });

  it('toplamlar ızgaranın altında çizilir; boş sonuçta boş metin görünür', () => {
    const { rerender } = render(<Harness totals={['miktar']} />);
    expect(document.querySelector('.tenant-page-grid-totals')?.textContent).toContain('8');
    rerender(<CommandProvider><DataTableGrid gridId="g" state={{ ...state, rows: [], rowCount: 0 }} columns={[]} title="T" description="" style={{}} emptyText="Kayıt yok." /></CommandProvider>);
    expect(screen.getByText('Kayıt yok.')).toBeTruthy();
  });
  describe('optionalColumns', () => {
    const headersNow = () => Array.from(document.querySelectorAll('.tenant-page-data-grid thead th:not(.advanced-grid-select-cell)')).map((cell) => cell.textContent);
    const chooserBox = (label: string) => Array.from(document.querySelectorAll('.advanced-grid-column-setting'))
      .find((row) => row.querySelector('label')?.textContent === label)!.querySelector('input[type=checkbox]') as HTMLInputElement;
    it('isteğe bağlı sütunlar varsayılan gizlidir, Sütunlar seçicisinden açılır', () => {
      render(<Harness optionalColumns={['durum', 'miktar']} />);
      expect(headersNow()).toEqual(['Ürün adı', 'Kod']);
      const chooser = chooserBox('Durum');
      expect(chooser.checked).toBe(false);
      fireEvent.click(chooser);
      expect(headersNow()).toEqual(['Ürün adı', 'Kod', 'Durum']);
    });
    it('kullanıcının kayıtlı sütun seçimi varsayılanın yerine geçer ve sıfırlama varsayılana döner', () => {
      const first = render(<Harness optionalColumns={['durum', 'miktar']} />);
      fireEvent.click(chooserBox('Durum'));
      first.unmount();
      render(<Harness optionalColumns={['durum', 'miktar']} />);
      expect(headersNow()).toEqual(['Ürün adı', 'Kod', 'Durum']);
      fireEvent.click(screen.getByText('Görünümü sıfırla'));
      expect(headersNow()).toEqual(['Ürün adı', 'Kod']);
    });
    it('hepsi isteğe bağlıysa sütunlar gizlenmez', () => {
      render(<Harness optionalColumns={['ad', 'kod', 'durum', 'miktar']} />);
      expect(headersNow()).toEqual(['Ürün adı', 'Kod', 'Durum', 'Miktar']);
    });
  });
});

describe('DataTableGrid satır işlemleri sütunu', () => {
  const action = (id: string, label: string, run = vi.fn()): RowAction => ({ id, label, visible: () => true, disabled: () => null, run });
  const actions = (run = vi.fn()) => [action('ac', 'Aç'), action('kabul', 'Mal kabul oluştur ›'), action('iptal', 'İptal et', run)];
  const header = () => document.querySelector<HTMLTableCellElement>('.tenant-page-data-grid th.tenant-page-row-actions')!;
  const cell = () => dataRows()[0].querySelector<HTMLElement>('td.tenant-page-row-actions')!;
  const buttons = () => Array.from(cell().querySelectorAll('button')).map((button) => button.textContent);

  it('sütun düğmelerine göre genişler; kullanıcının dar kayıtlı genişliği düğmeleri kesmez', () => {
    localStorage.setItem('nexora.grid.custom-page.p.t', JSON.stringify({ widths: { 4: 80 } }));
    render(<Harness rowActions={actions()} />);
    expect(buttons()).toEqual(['Aç', 'Mal kabul oluştur ›', 'İptal et']);
    expect(parseFloat(header().style.width)).toBeGreaterThan(250);
  });

  it.each([undefined, 134])('uses only the common popup while respecting saved width %s', (savedWidth) => {
    if (savedWidth) localStorage.setItem('nexora.grid.custom-page.p.t', JSON.stringify({ widths: { 4: savedWidth } }));
    const run = vi.fn(), onSelected = vi.fn();
    const denied = { ...action('sil', 'Sil'), disabled: () => 'Kullanımda' };
    render(<Harness rowActionsMenuOnly rowActions={[action('duzenle', 'Düzenle', run), denied]} onSelected={onSelected} />);
    expect(header().style.width).toBe((savedWidth ?? 96) + 'px');
    expect(cell().querySelectorAll('button')).toHaveLength(1);
    expect(within(cell()).queryByRole('button', { name: 'Düzenle' })).toBeNull();
    const trigger = within(cell()).getByRole('button', { name: 'Satır işlemleri' });
    trigger.focus();
    fireEvent.click(trigger);
    const edit = screen.getByRole('menuitem', { name: 'Düzenle' });
    expect(document.activeElement).toBe(edit);
    const remove = screen.getByRole('menuitem', { name: 'Sil' });
    expect(remove.matches(':disabled')).toBe(true);
    expect(remove.getAttribute('title')).toBe('Kullanımda');
    fireEvent.keyDown(edit, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Düzenle' }));
    expect(run).toHaveBeenCalledWith(rows[0], trigger);
    expect(onSelected).not.toHaveBeenCalled();
  });

  it('listeye sığmayan eylemler "⋯" menüsünden çalışır', async () => {
    // Diğer sütunlar 524 + onay kutusu 34; işlem sütununa 100 px kalır.
    const width = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(658);
    try {
      const run = vi.fn();
      render(<Harness formats={{ kod: 'code', miktar: 'number', durum: 'status' }} rowActions={actions(run)} />);
      await waitFor(() => expect(within(cell()).getAllByRole('button')).toHaveLength(2));
      expect(within(cell()).getByRole('button', { name: 'Aç' })).toBeTruthy();
      const overflow = within(cell()).getByRole('button', { name: 'Satır işlemleri' });
      expect(overflow.querySelectorAll('svg[aria-hidden="true"] circle')).toHaveLength(3);
      expect(parseFloat(header().style.width)).toBeLessThanOrEqual(100);
      fireEvent.click(within(cell()).getByRole('button', { name: 'Satır işlemleri' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'İptal et' }));
      expect(run).toHaveBeenCalledWith(rows[0], expect.anything());
    } finally { width.mockRestore(); }
  });
});
