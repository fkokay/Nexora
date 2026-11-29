import { afterEach, beforeEach, vi } from 'vitest';

/**
 * Standart sayfa testleri için: ızgaralarda kullanıcı seçimi yokken `optionalColumns` (varsayılan gizli sütunlar) da çizilsin diye
 * kayıtsız `nexora.grid.*` anahtarları "tüm sütunlar görünür" ayarıyla okunur.
 */
export function showAllGridColumns() {
  beforeEach(() => {
    const real = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
      const value = real.call(this, key);
      return value === null && key.startsWith('nexora.grid.') ? JSON.stringify({ hiddenSet: true, hidden: [] }) : value;
    });
  });
  afterEach(() => { vi.mocked(Storage.prototype.getItem).mockRestore(); });
}
