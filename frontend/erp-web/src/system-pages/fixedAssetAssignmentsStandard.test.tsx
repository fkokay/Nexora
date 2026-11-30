import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import catalog from './fixedAssetAssignmentsOperations.fixture.json';
const standard = JSON.parse(readFileSync(resolve(process.cwd(), '../../src/Hosts/AIERP.Api/SystemPages/Standards/fixed-asset-assignments.json'), 'utf8')) as any;
describe('Zimmet listesi standart tanımı', () => {
  it('filters and summarizes assignments, supports return, and opens the asset card', () => {
    const names = new Set(catalog.operations.map((x) => x.name));
    expect(standard.stage).toBe('preview');
    expect(standard.definition.template.name).toBe('list');
    expect(standard.definition.queries.map((q: any) => q.operation).filter((n: string) => !names.has(n))).toEqual([]);
    const byId = Object.fromEntries(standard.definition.components.map((x: any) => [x.id, x]));
    expect(byId.liste.props.valueLabels).toContain('returnedDate:null=Açık');
    expect(byId.iadeAl.props).toMatchObject({ queryId: 'iade', disabledWhen: 'liste.seciliSatir.returnedDate != null' });
    expect(byId.kiymetKarti.props).toMatchObject({ pageCode: '@fixed-asset-card', params: ['assetId={{liste.seciliSatir.assetId}}'] });
  });
});
