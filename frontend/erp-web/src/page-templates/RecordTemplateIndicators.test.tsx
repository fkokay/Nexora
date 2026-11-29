import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CommandProvider } from '../commands/CommandProvider';
import type { Component } from './listTemplateModel';
import { RecordTemplate } from './RecordTemplate';
import { layoutRecordTemplate } from './recordTemplateModel';

// Kayıt kartının `above` göstergeleri (taslak 25, stok kartı görüntüleme): rozet / uyarı yerinde, göstergeler yan yana ızgarada.

afterEach(cleanup);

const c = (id: string, type: string, props: Record<string, unknown> = {}): Component => ({ id, type, name: id, props: { slot: 'above', ...props } }) as Component;

function show(components: Component[], hidden: string[] = []) {
  const layout = layoutRecordTemplate(components);
  const draw = (component: Component) => hidden.includes(component.id) ? null : <div key={component.id} data-id={component.id}>{component.id}</div>;
  return render(<CommandProvider><RecordTemplate layout={layout} render={draw} title="Stok kartı" crumbs={[]} actions={[]} isNew={false} /></CommandProvider>);
}

const ids = (element: Element | null) => [...(element?.querySelectorAll('[data-id]') ?? [])].map((node) => node.getAttribute('data-id'));

describe('kayıt kartı göstergeleri', () => {
  it('metrics leave the stacked above column for one indicator grid after it; others keep their order', () => {
    const { container } = show([c('rozet', 'badge'), c('bakiye', 'metric'), c('uyari', 'alert'), c('deger', 'metric')]);
    const above = container.querySelector('.record-template-above');
    const grid = container.querySelector('.record-template-indicators');
    expect(ids(above)).toEqual(['rozet', 'uyari']);
    expect(ids(grid)).toEqual(['bakiye', 'deger']);
    // The grid reuses the list template's indicator row and comes after the badges.
    expect(grid!.classList.contains('list-template-indicators')).toBe(true);
    expect(above!.compareDocumentPosition(grid!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('hidden metrics are not drawn and an all-hidden row leaves no empty grid or column', () => {
    const { container } = show([c('rozet', 'badge'), c('bakiye', 'metric'), c('deger', 'metric')], ['rozet', 'bakiye', 'deger']);
    expect(container.querySelector('.record-template-indicators')).toBeNull();
    expect(container.querySelector('.record-template-above')).toBeNull();
    cleanup();
    const partial = show([c('bakiye', 'metric'), c('deger', 'metric')], ['deger']);
    expect(ids(partial.container.querySelector('.record-template-indicators'))).toEqual(['bakiye']);
    expect(partial.container.querySelector('.record-template-above')).toBeNull();
  });
});
