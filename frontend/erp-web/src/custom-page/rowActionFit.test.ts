import { describe, expect, it } from 'vitest';
import { fitRowActions } from './rowActionFit';

const open = ['Aç', 'Mal kabul oluştur ›', 'İptal et'];

describe('fitRowActions', () => {
  it('ölçü yokken tüm eylemler düğmedir ve sütun hepsini alır', () => {
    const fit = fitRowActions([open], null);
    expect(fit.inline).toEqual([3]);
    expect(fit.width).toBeGreaterThan(250);
  });

  it('yer yetince hepsi düğme kalır', () => {
    expect(fitRowActions([open], 500).inline).toEqual([3]);
  });

  it('sığmayanlar menüye taşınır; sütun kalan yere sığar', () => {
    const fit = fitRowActions([open], 240);
    expect(fit.inline).toEqual([2]);
    expect(fit.width).toBeLessThanOrEqual(240);
  });

  it('hiç yer yoksa ilk eylem düğme kalır', () => {
    const fit = fitRowActions([open], -50);
    expect(fit.inline).toEqual([1]);
    expect(fit.width).toBe(96);
  });

  it('tek eylem menüye taşınmaz; sütun en geniş satıra göredir', () => {
    const fit = fitRowActions([['Mal kabul bağlantısını kaldır'], ['Aç']], 100);
    expect(fit.inline).toEqual([1, 1]);
    expect(fit.width).toBeGreaterThan(200);
  });
});
