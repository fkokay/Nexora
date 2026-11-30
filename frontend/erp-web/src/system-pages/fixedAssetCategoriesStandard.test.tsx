import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import catalog from './fixedAssetCategoriesOperations.fixture.json';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), '../../src/Hosts/AIERP.Api/SystemPages/Standards/fixed-asset-categories.json'), 'utf8')) as any;
describe('Duran varlık kategorileri standart tanımı', () => {
  it('creates and edits categories with immutable code and row version, and confirms deactivation', () => {
    const names = new Set(catalog.operations.map((x) => x.name));
    expect(standard.stage).toBe('preview');
    expect(standard.definition.queries.map((q: any) => q.operation).filter((n: string) => !names.has(n))).toEqual([]);
    const byId = Object.fromEntries(standard.definition.components.map((x: any) => [x.id, x]));
    expect(byId.duzenleKod.props).toMatchObject({ readOnly: true, defaultValue: '{{liste.seciliSatir.code}}' });
    expect(byId.duzenle.props.disabledReason).toBeTruthy();
    expect(byId.pasiflestir.props).toMatchObject({ confirmEnabled: true, visibleWhen: 'liste.seciliSatir.isActive == true' });
    expect(standard.definition.queries.find((q: any) => q.id === 'guncelle').parameters.map((x: any) => x.name)).toContain('rowVersion');
  });
});
