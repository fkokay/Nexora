// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShellNoticeToast } from './ShellNoticeToast';

afterEach(cleanup);
const LIMIT = 'Yeni ekran açmak için önce bir çalışma sekmesini kapatın.';
const now = Date.now();

describe('tab-limit notice tab list', () => {
  const tabs = [
    { id: 'a', label: 'Yeni stok kartı', dirty: true, lastUsed: now - 5 * 60000 },
    { id: 'b', label: 'Ölçü birimleri', dirty: false, lastUsed: now - 90 * 60000 },
    { id: 'c', label: 'KDV oranları', dirty: false, lastUsed: now - 20 * 60000 },
  ];

  it('lists the least recently used tabs first and closes one through the callback', () => {
    const onCloseTab = vi.fn();
    render(<ShellNoticeToast notice={LIMIT} locale="tr" onDismiss={() => {}} tabs={tabs} onCloseTab={onCloseTab} />);
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items[0]).toContain('Ölçü birimleri');
    expect(items[0]).toContain('2 sa önce');
    expect(items[1]).toContain('KDV oranları');
    fireEvent.click(screen.getByRole('button', { name: 'Ölçü birimleri sekmesini kapat ve yeni ekranı aç' }));
    expect(onCloseTab).toHaveBeenCalledWith('b');
  });

  it('shows a tab with unsaved changes but keeps its close button disabled', () => {
    const onCloseTab = vi.fn();
    render(<ShellNoticeToast notice={LIMIT} locale="tr" onDismiss={() => {}} tabs={tabs} onCloseTab={onCloseTab} />);
    const button = screen.getByRole('button', { name: 'Yeni stok kartı sekmesini kapat ve yeni ekranı aç' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText('kaydedilmemiş')).toBeTruthy();
    fireEvent.click(button);
    expect(onCloseTab).not.toHaveBeenCalled();
  });

  it('uses a follow-up heading, live count and close-only labels after space was made', () => {
    const onCloseTab = vi.fn();
    const onDismiss = vi.fn();
    const cleanupNotice = 'Sekmeleri kapatmaya devam edebilirsiniz.';
    const { rerender } = render(<ShellNoticeToast notice={cleanupNotice} locale="tr" onDismiss={onDismiss} tabs={tabs} onCloseTab={onCloseTab} openTabCount={12} />);
    expect(screen.getByText('Çalışma sekmeleri')).toBeTruthy();
    expect(screen.queryByText('Sekme sınırına ulaşıldı')).toBeNull();
    expect(screen.getByText(/12 sekme açık/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ölçü birimleri sekmesini kapat' }));
    expect(onCloseTab).toHaveBeenCalledWith('b');
    expect(onDismiss).not.toHaveBeenCalled();

    rerender(<ShellNoticeToast notice={cleanupNotice} locale="tr" onDismiss={onDismiss} tabs={tabs.filter(tab => tab.id !== 'b')} onCloseTab={onCloseTab} openTabCount={11} />);
    expect(screen.getByText(/11 sekme açık/)).toBeTruthy();
    expect(screen.queryByText('Ölçü birimleri')).toBeNull();
    expect((screen.getByRole('button', { name: 'Yeni stok kartı sekmesini kapat' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Kapat', exact: true }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('lists at most five tabs and no list for other notices', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, label: `Ekran ${i}`, dirty: false, lastUsed: now - i * 60000 }));
    const { rerender } = render(<ShellNoticeToast notice={LIMIT} locale="tr" onDismiss={() => {}} tabs={many} onCloseTab={() => {}} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    rerender(<ShellNoticeToast notice="Kaydedildi." locale="tr" onDismiss={() => {}} tabs={many} onCloseTab={() => {}} />);
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });
});
