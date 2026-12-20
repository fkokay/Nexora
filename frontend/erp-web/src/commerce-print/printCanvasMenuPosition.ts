type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Viewport = Point & Size;
const gutter = 6;
const cursorGap = 4;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function printCanvasMenuPosition(anchor: Point, menu: Size, viewport: Viewport) {
  const left = viewport.x + gutter, top = viewport.y + gutter;
  const right = Math.max(left, viewport.x + viewport.width - gutter);
  const bottom = Math.max(top, viewport.y + viewport.height - gutter);
  const width = Math.min(menu.width, right - left);
  const x = clamp(Number.isFinite(anchor.x) ? anchor.x : left, left, right);
  const y = clamp(Number.isFinite(anchor.y) ? anchor.y : top, top, bottom);
  const after = x + cursorGap, before = x - cursorGap - width;
  const above = Math.max(0, y - cursorGap - top), below = Math.max(0, bottom - y - cursorGap);
  const opensUp = menu.height > below && above > below;
  const maxHeight = opensUp ? above : below;
  const height = Math.min(menu.height, maxHeight);
  return {
    left: clamp(after + width <= right ? after : before, left, right - width),
    top: opensUp ? y - cursorGap - height : Math.min(bottom, y + cursorGap),
    maxHeight,
  };
}

export function fitPrintCanvasMenu(element: HTMLElement, anchor: Point) {
  const doc = element.ownerDocument, win = doc.defaultView;
  if (!win) return;
  const visual = win.visualViewport;
  const viewport = {
    x: visual?.offsetLeft ?? 0, y: visual?.offsetTop ?? 0,
    width: visual?.width || doc.documentElement.clientWidth || win.innerWidth,
    height: visual?.height || doc.documentElement.clientHeight || win.innerHeight,
  };
  element.style.maxWidth = Math.max(0, viewport.width - gutter * 2) + "px";
  const borderHeight = element.offsetHeight - element.clientHeight;
  const position = printCanvasMenuPosition(anchor,
    { width: element.offsetWidth, height: element.scrollHeight + borderHeight }, viewport);
  element.style.left = position.left + "px";
  element.style.top = position.top + "px";
  element.style.maxHeight = position.maxHeight + "px";
}

export function focusPrintCanvasMenuItem(item: HTMLButtonElement | undefined, menu: HTMLElement) {
  if (!item) return;
  item.focus({ preventScroll: true });
  const { top, bottom } = menu.getBoundingClientRect();
  const rect = item.getBoundingClientRect();
  if (rect.top < top + 2) menu.scrollTop += rect.top - top - 2;
  else if (rect.bottom > bottom - 2) menu.scrollTop += rect.bottom - bottom + 2;
}
