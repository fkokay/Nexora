import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import catalog from './fixedAssetDepreciationReportOperations.fixture.json';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), '../../src/Hosts/AIERP.Api/SystemPages/Standards/fixed-asset-depreciation-report.json'), 'utf8')) as any;
describe('Amortisman raporu standart tanımı', () => {
  it('offers period, category and both-book filters through the catalog operation', () => {
    const names = new Set(catalog.operations.map((x) => x.name));
    expect(standard.stage).toBe('preview');
    expect(standard.definition.template.name).toBe('free');
    expect(standard.definition.queries.map((q: any) => q.operation).filter((n: string) => !names.has(n))).toEqual([]);
    const byId = Object.fromEntries(standard.definition.components.map((x: any) => [x.id, x]));
    expect(byId.defter.props.defaultValue).toBe('accounting');
    expect(byId.sonuc.props.columns).toContain('groups');
    expect(byId.raporBlok.props).toMatchObject({ slot: 'block', members: ['sonuc'] });
    expect(standard.definition.queries[0].parameters.map((x: any) => x.name)).toEqual(['from', 'to', 'book', 'category', 'includeDisposed']);
  });
});
