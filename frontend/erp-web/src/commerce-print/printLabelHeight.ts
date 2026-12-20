import { overflowIn, textFragments } from "./printPreflight";
import { isPrintLabelHeight } from "./salesOrderDesign";

type Bounds = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
type Obstacle = Bounds & { allowInside?: boolean };

/** Find the first obstruction below a box. Containing frames allow growth only within the frame. */
export function printLabelBottom(box: Bounds, pageBottom: number, obstacles: readonly Obstacle[]) {
  let max = pageBottom;
  for (const other of obstacles) {
    if (other.left >= box.right || other.right <= box.left || other.bottom <= box.bottom || other.right <= other.left) continue;
    if (other.top >= box.bottom) max = Math.min(max, other.top);
    else if (other.allowInside && other.top <= box.top && other.left <= box.left && other.right >= box.right) max = Math.min(max, other.bottom);
    else max = Math.min(max, box.bottom);
  }
  return max;
}

function usableBottom(label: HTMLElement, plane: Element) {
  const doc = label.ownerDocument;
  const obstacles: Obstacle[] = [];
  for (const child of plane.children) {
    if (child === label || child.hasAttribute("data-print-invisible")) continue;
    const { left, right, top, bottom } = child.getBoundingClientRect();
    obstacles.push({ left, right, top, bottom, allowInside: child.matches("[data-toolbox-type=panel],[data-print-shape]:not(.is-line)") });
  }
  for (const flow of plane.parentElement?.children ?? []) {
    if (!(flow !== plane && "style" in flow) || flow.matches("[data-nx-page-band],[data-print-flow-slot],[hidden]")) continue;
    // A table's row rectangles matter even where a particular cell is blank.
    if (flow.matches("table")) obstacles.push(flow.getBoundingClientRect());
    else obstacles.push(...textFragments(doc, flow as HTMLElement, true));
  }
  return printLabelBottom(label.getBoundingClientRect(), plane.getBoundingClientRect().bottom, obstacles);
}

/** Resolve an opt-in height in the measured print page; leave font, width and saved design intact. */
export function layoutPrintLabelHeights(root: Document | Element) {
  const labels = Array.from(root.querySelectorAll<HTMLElement>(".free-print-page > [data-text-box][data-print-label-height]"))
    .sort((a,b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  for (const label of labels) {
    const mode = label.getAttribute("data-print-label-height");
    if (!isPrintLabelHeight(mode) || label.hasAttribute("data-print-height-result") || label.hasAttribute("data-print-invisible")
      || !label.querySelector(":scope > p")?.textContent?.trim() || !label.parentElement) continue;
    const doc = label.ownerDocument, original = label.style.height, bounds = label.getBoundingClientRect();
    if (!(bounds.width > 0 && bounds.height > 0)) continue;
    const error = overflowIn(doc, label, undefined, 0.1);
    if (mode === "grow" && !error) continue;
    const blocked = () => label.setAttribute("data-print-height-result", "blocked");
    if (error?.horizontal || (error && mode === "shrink")) { blocked(); continue; }
    const maxHeight = error ? usableBottom(label,label.parentElement) - bounds.top : bounds.height;
    const ticks = 4;
    let low = mode === "grow" ? Math.ceil(bounds.height * ticks) : 1;
    let high = Math.floor(maxHeight * ticks);
    const fits = (points: number) => {
      label.style.height = (points / ticks) + "px";
      return !overflowIn(doc,label,undefined,0.1);
    };
    if (low > high || !fits(high)) {
      label.style.height = original;
      if (error) blocked();
      continue;
    }
    while (low < high) {
      const mid = (low + high) >> 1;
      if (fits(mid)) high = mid; else low = mid + 1;
    }
    if (Math.abs(low / ticks - bounds.height) < 0.25) label.style.height = original;
    else { label.style.height = (low / ticks) + "px"; label.setAttribute("data-print-height-result", "adjusted"); }
  }
}
