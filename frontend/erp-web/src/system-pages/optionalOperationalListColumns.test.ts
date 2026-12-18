import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const standards = resolve(process.cwd(), '../../src/Hosts/AIERP.Api/SystemPages/Standards');
const fixtures = resolve(process.cwd(), 'src/system-pages');
const cases = [
  ['crm-opportunities', 'crmOpportunities', ['currencyCode', 'updatedAt']],
  ['customers', 'customers', ['parentCompanyName', 'createdAt']],
  ['finance-accounts', 'financeAccounts', ['createdAt']],
  ['finance-banks', 'financeAccounts', ['createdAt']],
  ['finance-journal-ledger', 'financeJournalLedger', ['createdAt']],
  ['finance-ledger-chart', 'financeLedgerChart', ['statementSection', 'currencyCode', 'ifrsAccountCode', 'ifrsAccountName']],
  ['inventory-cost', 'inventoryCost', ['balance.reservedQuantity', 'balance.availableQuantity']],
  ['inventory-stock-movements', 'inventoryStockMovements', ['warehouseName', 'storageLocationName']],
  ['inventory-tracking', 'inventoryTracking', ['unitCode']],
  ['inventory-transfers', 'inventoryTransfers', ['createdAt']],
  ['manufacturing-cost-variance', 'manufacturingCostVariance', ['operationCount', 'currencyCode']],
  ['manufacturing-orders', 'manufacturingOrders', ['productCode', 'actualGoodQuantity', 'scrapQuantity', 'completedAt', 'sourceSalesOrderCode']],
  ['manufacturing-recipes', 'manufacturingRecipes', ['productTrackingMode']],
] as const;

type ListDefinition = {
  version: number;
  definition: {
    components: {
      id: string;
      type: string;
      props?: {
        query: string;
        columns: string[];
        optionalColumns: string[];
        optionalColumnsRollout: string[];
        showColumnChooser?: boolean;
      };
    }[];
    queries: { id: string; operation: string }[];
  };
  updates: { id: string; below: number; append?: { component: string; prop: string; values: string[] }[] }[];
};

describe('Optional columns use the existing operational read projection', () => {
  it.each(cases)('%s appends hidden choices and leaves the existing list as the starting layout', (key, fixture, fields) => {
    const file = JSON.parse(readFileSync(resolve(standards, key + '.json'), 'utf8')) as ListDefinition;
    const table = file.definition.components.find(component => component.id === 'liste' && component.type === 'dataTable')!;
    const props = table.props!;
    expect(props.columns.slice(-fields.length)).toEqual(fields);
    expect(props.optionalColumns.slice(-fields.length)).toEqual(fields);
    expect(props.optionalColumnsRollout).toEqual(fields);
    expect(props.showColumnChooser).not.toBe(false);
    expect(new Set(props.columns).size).toBe(props.columns.length);

    const operationName = file.definition.queries.find(query => query.id === props.query)?.operation;
    const { operations } = JSON.parse(readFileSync(resolve(fixtures, fixture + 'Operations.fixture.json'), 'utf8')) as {
      operations: { name: string; result: { columns: { code: string }[] } }[];
    };
    const operation = operations.find(item => item.name === operationName);
    expect(operation?.result.columns.map(column => column.code)).toEqual(expect.arrayContaining([...fields]));

    const update = file.updates.find(item => item.id === 'optional-cols');
    if (key === 'manufacturing-orders') {
      // v4 added optional columns; v5 only introduced the completion selector.
      expect(file.version).toBe(5);
      expect(file.updates.find(item => item.id === 'emir-tamamlanma')?.below).toBe(5);
      expect(update?.below).toBe(4);
    } else {
      expect(update?.below).toBe(file.version);
    }
    expect(update?.append).toEqual(expect.arrayContaining(
      ['columns', 'optionalColumns', 'optionalColumnsRollout'].map(prop => ({ component: table.id, prop, values: fields })),
    ));
  });
});
