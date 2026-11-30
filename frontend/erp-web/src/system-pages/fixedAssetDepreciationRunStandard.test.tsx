import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import catalog from './fixedAssetDepreciationRunOperations.fixture.json';

const standard = JSON.parse(readFileSync(resolve(process.cwd(), '../../src/Hosts/AIERP.Api/SystemPages/Standards/fixed-asset-depreciation-run.json'), 'utf8')) as {
  title: string;
  version: number;
  module: string;
  definition: {
    template: { name: string };
    components: { id: string; type: string; props?: Record<string, unknown>; children?: { id: string; type: string; props?: Record<string, unknown> }[] }[];
    queries: { id: string; operation: string }[];
  };
};

describe('Toplu dönem amortismanı standart tanımı', () => {
  it('uses registered operations and exposes preview, skipped, posted, and history views', () => {
    const operationNames = new Set(catalog.operations.map((operation) => operation.name));
    expect(standard.version).toBe(1);
    expect(standard.module).toBe('Duran Varlık');
    expect(standard.definition.template.name).toBe('free');
    expect(standard.definition.queries.map((query) => query.operation).filter((name) => !operationNames.has(name))).toEqual([]);

    const flatten = (items: typeof standard.definition.components): typeof standard.definition.components => items.flatMap((component) => [component, ...flatten(component.children ?? [])]);
    const components = new Map(flatten(standard.definition.components).map((component) => [component.id, component]));
    expect(components.get('donem')?.props).toMatchObject({ inputType: 'date', required: true });
    expect(components.get('parametreler')?.props).toMatchObject({ slot: 'dialog', inputs: ['donem', 'gerileriAl', 'kategori', 'aciklama', 'islemAnahtari'] });
    expect(components.get('parametreleriAc')?.props).toMatchObject({ actionType: 'openDialog', dialogId: 'parametrePenceresi' });
    expect(components.get('gerileriAl')?.props).toMatchObject({ inputType: 'checkbox', defaultValue: true });
    expect(components.get('kaydedilecekTablo')?.props).toMatchObject({ query: 'onizleme' });
    expect(components.get('atlananTablo')?.props).toMatchObject({ query: 'atlanan' });
    expect(components.get('kayitliTablo')?.props).toMatchObject({ query: 'kayitli' });
    expect(components.get('gecmisTablosu')?.props).toMatchObject({ query: 'gecmis', paging: 'server' });
    expect(components.get('amortismanKaydet')?.props).toMatchObject({
      queryId: 'topluKaydet',
      confirmEnabled: true,
      confirmText: expect.stringContaining('geri alınamayacak'),
    });
    expect(components.get('engeller')?.props).toMatchObject({ variant: 'danger' });
  });
});
