import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PrintPositionedField } from "./PrintPositionedField";

const animationFrames = () => {
  const queue = new Map<number, FrameRequestCallback>();
  let id = 0;
  const request = vi.spyOn(window, "requestAnimationFrame").mockImplementation(fn => { queue.set(++id, fn); return id; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(id => { queue.delete(id); });
  const paint = () => act(() => { const next = [...queue.values()]; queue.clear(); next.forEach(fn => fn(0)); });
  return { request, paint };
};
afterEach(() => vi.restoreAllMocks());
describe("PrintPositionedField artwork drag", () => {
  it("moves the actual short field without restyling it and cleans up canceled drags", () => {
    const { request, paint } = animationFrames();
    const onChange = vi.fn();
    const rect = { x: 40, y: 40, width: 20, height: 2 };
    const { container } = render(<div className="nx-print-whole-sheet">
      <iframe title="Test artwork" />
      <div className="nx-print-free-plane">
        <PrintPositionedField id="discountTotal" rect={rect} value="İskonto tutarı"
          selected disabled={false} canvasOverlay clamp={value => value} onSelect={() => {}} onChange={onChange} />
      </div>
    </div>);
    const frame = container.querySelector("iframe")!;
    frame.getBoundingClientRect = () => new DOMRect(0, 0, 200, 300);
    Object.defineProperties(frame, { offsetWidth: { value: 400 }, offsetHeight: { value: 600 } });
    frame.contentDocument!.body.innerHTML = '<div class="free-print-field" data-field="discountTotal"><p style="font:700 13px Georgia">İskonto tutarı</p></div>';
    const source = frame.contentDocument!.querySelector<HTMLElement>("[data-field]")!;
    container.querySelector(".nx-print-free-plane")!.getBoundingClientRect = () => new DOMRect(0, 0, 200, 300);
    const move = container.querySelector<HTMLButtonElement>(".nx-print-free-move")!;
    move.setPointerCapture = vi.fn();
    const begin = () => fireEvent.pointerDown(move, { pointerId: 1, button: 0, clientX: 100, clientY: 120 });
    const drag = () => fireEvent.pointerMove(move, { pointerId: 1, clientX: 110, clientY: 126 });
    begin(); drag(); drag();
    expect(request).toHaveBeenCalledTimes(1);
    paint();
    expect(source.style.translate).toBe("20px 12px");
    expect(source.querySelector("p")!.style.fontFamily).toBe("Georgia");
    expect(source.querySelector("p")!.style.fontSize).toBe("13px");
    fireEvent.pointerCancel(move, { pointerId: 1 });
    expect(source.style.translate).toBe("");
    expect(onChange).not.toHaveBeenCalled();
    begin(); drag();
    fireEvent.pointerUp(move, { pointerId: 1, clientX: 110, clientY: 126 });
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...rect, x: 45, y: 42 }, "move");
    expect(source.style.translate).toBe("20px 12px");
    paint();
    expect(source.style.translate).toBe("");
  });
  it("resizes the actual right-aligned artwork and restores its rectangle and compact styling on cancel", () => {
    const { request, paint } = animationFrames();
    const onChange = vi.fn();
    const rect = { x: 40, y: 40, width: 20, height: 8 };
    const { container } = render(<div className="nx-print-whole-sheet">
      <iframe title="Test artwork" />
      <div className="nx-print-free-plane">
        <PrintPositionedField id="customerName" rect={{ x: 53, y: 41, width: 6, height: 2 }} gestureRect={rect} value="Test text" selected disabled={false} canvasOverlay
          clamp={value => value} onSelect={() => {}} onChange={onChange} />
      </div>
    </div>);
    const frame = container.querySelector("iframe")!;
    frame.getBoundingClientRect = () => new DOMRect(0, 0, 200, 300);
    frame.contentDocument!.body.innerHTML = '<section class="free-print-page"><div class="free-print-field" data-field="customerName" style="left:40%;top:40%;width:20%;height:8%"><p style="font:700 13px Georgia;text-align:right">Test text</p></div></section>';
    const source = frame.contentDocument!.querySelector<HTMLElement>("[data-field]")!;
    container.querySelector(".nx-print-free-plane")!.getBoundingClientRect = () => new DOMRect(0, 0, 200, 300);
    const grip = container.querySelector<HTMLButtonElement>('[data-edge="right"]')!;
    expect(grip.parentElement?.style.width).toBe("20%");
    expect(grip.parentElement?.querySelector<HTMLElement>(".nx-print-free-move")?.style.width).toBe("30%");
    grip.setPointerCapture = vi.fn();
    const begin = () => fireEvent.pointerDown(grip, { pointerId: 1, button: 0, clientX: 120, clientY: 125 });
    begin();
    fireEvent.pointerMove(grip, { pointerId: 1, clientX: 130, clientY: 125 });
    fireEvent.pointerMove(grip, { pointerId: 1, clientX: 88, clientY: 125 });
    expect(request).toHaveBeenCalledTimes(1);
    paint();
    expect(source.style.width).toBe("4%");
    expect(source.style.left).toBe("40%");
    expect(source.hasAttribute("data-compact-label")).toBe(true);
    expect(source.querySelector("p")!.style.textAlign).toBe("right");
    expect(source.querySelector("p")!.style.fontFamily).toBe("Georgia");
    fireEvent.pointerCancel(grip, { pointerId: 1 });
    expect(source.style.width).toBe("20%");
    expect(source.hasAttribute("data-compact-label")).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    begin();
    fireEvent.pointerUp(grip, { pointerId: 1, clientX: 140, clientY: 125 });
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...rect, width: 30 }, "resize");
    expect(source.style.width).toBe("30%");
    paint();
    expect(source.style.width).toBe("20%");
  });
});
