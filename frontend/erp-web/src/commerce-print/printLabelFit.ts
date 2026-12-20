import { overflowIn } from "./printPreflight";
import { layoutPrintLabelHeights } from "./printLabelHeight";

const minimumSizePt = 6;
const stepsPerPoint = 4;
const pxPerPoint = 96 / 72;

/** Apply to an already laid out, private print document; never alter saved geometry or font settings. */
export function fitPrintLabels(root: Document | Element) {
  layoutPrintLabelHeights(root);
  for (const label of root.querySelectorAll<HTMLElement>(".free-print-page > [data-text-box][data-print-fit-text]")) {
    if (label.hasAttribute("data-print-fit-result") || label.hasAttribute("data-print-invisible")) continue;
    const doc = label.ownerDocument;
    const value = label.querySelector<HTMLElement>(":scope > p");
    if (!value?.textContent?.trim() || !overflowIn(doc, label)) continue;
    const px = parseFloat(doc.defaultView?.getComputedStyle(value).fontSize ?? "");
    if (!Number.isFinite(px)) continue;
    const existing = value.style.getPropertyValue("font-size");
    const priority = value.style.getPropertyPriority("font-size");
    let low = minimumSizePt * stepsPerPoint, high = Math.floor(px / pxPerPoint * stepsPerPoint + 0.001);
    let best = 0;
    while (low <= high) {
      const size = (low + high) >> 1;
      value.style.fontSize = (size / stepsPerPoint) + "pt";
      if (overflowIn(doc, label)) high = size - 1;
      else { best = size; low = size + 1; }
    }
    if (best) {
      value.style.fontSize = (best / stepsPerPoint) + "pt";
      label.setAttribute("data-print-fit-result", "fit");
    } else {
      if (existing) value.style.setProperty("font-size", existing, priority);
      else value.style.removeProperty("font-size");
      label.setAttribute("data-print-fit-result", "unfit");
    }
  }
}
