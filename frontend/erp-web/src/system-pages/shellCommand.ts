import { screen, waitFor, within } from '@testing-library/react';
import { ACTION_BAR_ORDER } from '../commands/types';

// Seçili satıra bağlı (visibleWhen) eylemler kabuğun işlem çubuğunda "Yeni"nin yanında durur; geri kalanı "⋯" (Diğer işlemler) menüsündedir.
const STANDARD = new Set<string>([...ACTION_BAR_ORDER, 'more']);
const barButtons = () => screen.queryAllByRole('toolbar').flatMap((bar) => within(bar).queryAllByRole('button'));

/** Çubuğa taşınan sayfa eylemlerinin adları (standart komutlar hariç). */
export const barActionNames = () => barButtons()
  .filter((button) => !STANDARD.has(button.getAttribute('data-command') ?? ''))
  .map((button) => button.textContent?.trim() ?? '');

export const findShellCommand = (name: RegExp) => barButtons().find((button) => !STANDARD.has(button.getAttribute('data-command') ?? '') && name.test(button.getAttribute('aria-label') ?? button.textContent ?? ''))
  ?? screen.queryAllByRole('menuitem', { name })[0] ?? null;

/** Eylemi çubukta, yoksa "⋯" menüsünde bulur (`openMore` menüyü açar; "⋯" yoksa sessizce geçilir). */
export async function shellCommand(name: RegExp, openMore: () => void, options: { timeout: number } = { timeout: 10000 }): Promise<HTMLElement> {
  if (!findShellCommand(name)) { try { openMore(); } catch { /* "⋯" yok: eylem çubukta olmalı */ } }
  return waitFor(() => {
    const item = findShellCommand(name);
    if (!item) throw new Error(`Eylem çubukta ya da menüde yok: ${String(name)}`);
    return item;
  }, options);
}
