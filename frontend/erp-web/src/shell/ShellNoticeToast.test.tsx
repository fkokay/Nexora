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

  it('lists at most five tabs and no list for other notices', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, label: `Ekran ${i}`, dirty: false, lastUsed: now - i * 60000 }));
    const { rerender } = render(<ShellNoticeToast notice={LIMIT} locale="tr" onDismiss={() => {}} tabs={many} onCloseTab={() => {}} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    rerender(<ShellNoticeToast notice="Kaydedildi." locale="tr" onDismiss={() => {}} tabs={many} onCloseTab={() => {}} />);
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });
});
