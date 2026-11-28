import { describe, expect, it } from 'vitest';
import { collectBlocks, parseStudioCanvasMessage, readCanvasParams } from './canvasProtocol';

describe('readCanvasParams', () => {
  it('reads the preview id', () => {
    expect(readCanvasParams('?designerCanvas=1&embeddedStudio=1&preview=abc-1')).toEqual({ previewId: 'abc-1', studioTenantId: undefined });
  });
  it('reads the optional system screen key', () => {
    expect(readCanvasParams('?designerCanvas=1&embeddedStudio=1&preview=abc&page=customers')).toEqual({
      previewId: 'abc',
      systemScreenKey: 'customers',
      studioTenantId: undefined,
    });
  });
  it('accepts only well formed Studio tenant hints', () => {
    expect(readCanvasParams('?designerCanvas=1&embeddedStudio=1&preview=abc&studioTenant=tenant-2'))
      .toEqual({ previewId: 'abc', studioTenantId: 'tenant-2' });
    expect(readCanvasParams('?designerCanvas=1&embeddedStudio=1&preview=abc&studioTenant=bad%2Ftenant')).toBeNull();
  });
  it.each([
    ['embeddedStudio missing', '?designerCanvas=1&preview=abc'],
    ['designerCanvas missing', '?embeddedStudio=1&preview=abc'],
    ['empty preview', '?designerCanvas=1&embeddedStudio=1&preview='],
    ['bad preview pattern', '?designerCanvas=1&embeddedStudio=1&preview=a/b'],
    ['page too long', `?designerCanvas=1&embeddedStudio=1&preview=abc&page=${'a'.repeat(65)}`],
  ])('returns null when %s', (_name, search) => {
    expect(readCanvasParams(search)).toBeNull();
  });
});

describe('parseStudioCanvasMessage', () => {
  it('accepts a reload message', () => {
    const msg = { nx: 'nexora-canvas', v: 1, type: 'reload', revision: 3 };
    expect(parseStudioCanvasMessage(msg)).toEqual(msg);
  });
  it.each([
    ['wrong version', { nx: 'nexora-canvas', v: 2, type: 'reload', revision: 1 }],
    ['wrong type', { nx: 'nexora-canvas', v: 1, type: 'layout', revision: 1 }],
    ['negative revision', { nx: 'nexora-canvas', v: 1, type: 'reload', revision: -1 }],
    ['fractional revision', { nx: 'nexora-canvas', v: 1, type: 'reload', revision: 1.5 }],
    ['string', 'string'],
    ['null', null],
  ])('rejects %s', (_name, data) => {
    expect(parseStudioCanvasMessage(data)).toBeNull();
  });

  it('parseStudioCanvasMessage accepts previewState and rejects bad states', () => {
    expect(parseStudioCanvasMessage({ nx: 'nexora-canvas', v: 1, type: 'previewState', state: 'Open' }))
      .toEqual({ nx: 'nexora-canvas', v: 1, type: 'previewState', state: 'Open' });
    for (const state of ['', 'Açık', 'a b', 3, 'x'.repeat(33)])
      expect(parseStudioCanvasMessage({ nx: 'nexora-canvas', v: 1, type: 'previewState', state })).toBeNull();
  });

  it('parseStudioCanvasMessage accepts showDialog with an id or null and rejects bad ids', () => {
    const msg = { nx: 'nexora-canvas', v: 1, type: 'showDialog', dialogId: 'siparisPenceresi' };
    expect(parseStudioCanvasMessage(msg)).toEqual(msg);
    expect(parseStudioCanvasMessage({ ...msg, revision: 5, extra: 'x' })).toEqual(msg);
    expect(parseStudioCanvasMessage({ ...msg, dialogId: null })).toEqual({ ...msg, dialogId: null });
    for (const dialogId of ['', 'a b', 'a#tab1', 1, undefined, {}, 'x'.repeat(65)]) {
      expect(parseStudioCanvasMessage({ ...msg, dialogId })).toBeNull();
    }
    const { dialogId: _dialogId, ...missing } = msg;
    expect(parseStudioCanvasMessage(missing)).toBeNull();
    expect(parseStudioCanvasMessage({ ...msg, v: 2 })).toBeNull();
  });

  it('parseStudioCanvasMessage accepts showTab and rejects bad index', () => {
    const msg = { nx: 'nexora-canvas', v: 1, type: 'showTab', tabsId: 'sekmeler', index: 2 };
    expect(parseStudioCanvasMessage(msg)).toEqual(msg);
    // Fazla alanlar taşınmaz.
    expect(parseStudioCanvasMessage({ ...msg, revision: 5, extra: 'x' })).toEqual(msg);
    for (const index of [-1, 1.5, '1', null, undefined, Number.NaN, 100]) {
      expect(parseStudioCanvasMessage({ ...msg, index })).toBeNull();
    }
    for (const tabsId of ['', 'a b', 'a#tab1', 1, null, 'x'.repeat(65)]) {
      expect(parseStudioCanvasMessage({ ...msg, tabsId })).toBeNull();
    }
    expect(parseStudioCanvasMessage({ ...msg, v: 2 })).toBeNull();
    expect(parseStudioCanvasMessage({ ...msg, nx: 'other' })).toBeNull();
  });
});

function setRect(el: Element, rect: { left: number; top: number; width: number; height: number }) {
  el.getBoundingClientRect = () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON() {} }) as DOMRect;
}

describe('collectBlocks', () => {
  it('measures the element after the anchor relative to the root', () => {
    document.body.innerHTML = '<div id="root"><template data-cp-anchor="a"></template><section></section></div>';
    const root = document.getElementById('root') as HTMLElement;
    setRect(root, { left: 0, top: 20, width: 500, height: 500 });
    setRect(root.querySelector('section') as Element, { left: 10, top: 30, width: 100, height: 40 });
    expect(collectBlocks(root)).toEqual([{ id: 'a', x: 10, y: 10, width: 100, height: 40 }]);
  });
  it('skips anchors without a following element or with an empty box', () => {
    document.body.innerHTML =
      '<div id="root"><template data-cp-anchor="a"></template><section></section><template data-cp-anchor="b"></template></div>';
    const root = document.getElementById('root') as HTMLElement;
    setRect(root, { left: 0, top: 0, width: 500, height: 500 });
    setRect(root.querySelector('section') as Element, { left: 0, top: 0, width: 0, height: 40 });
    expect(collectBlocks(root)).toEqual([]);
  });
});
