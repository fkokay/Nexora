import { overflowIn, type PrintOverflowFinding } from "./printPreflight";

type Projection = { height: string; heightResult: string | null; font: string; fitResult: string | null };

/** Capture adaptive labels while the actual printable sheet still has measurable layout. */
export function printLabelSheetReview() {
  const measured = new Map<string, Projection>();
  const failures = new Map<string, { horizontal: boolean; vertical: boolean; pages: Set<number> }>();
  return {
    measure(sheet: HTMLElement, page: number) {
      for (const box of sheet.querySelectorAll<HTMLElement>(".free-print-page > [data-text-box]:is([data-print-label-height],[data-print-fit-text])")) {
        const id = box.dataset.textBox;
        if (!id || box.hasAttribute("data-print-invisible")) continue;
        const heightResult = box.getAttribute("data-print-height-result"), fitResult = box.getAttribute("data-print-fit-result");
        if (!measured.has(id)) measured.set(id, { height: box.style.height, heightResult,
          font: box.querySelector<HTMLElement>(":scope > p")?.style.fontSize ?? "", fitResult });
        if (heightResult !== "blocked" && fitResult !== "unfit") continue;
        const bounds = overflowIn(box.ownerDocument, box, undefined, heightResult === "blocked" ? 0.1 : undefined);
        const failure = failures.get(id) ?? { horizontal: false, vertical: false, pages: new Set<number>() };
        failure.horizontal ||= bounds?.horizontal ?? false;
        failure.vertical ||= bounds?.vertical ?? true;
        failure.pages.add(page);
        failures.set(id, failure);
      }
    },
    project(labels: readonly HTMLElement[]) {
      // Only the continuous collision/row probe needs representative geometries, never the template.
      for (const box of labels) {
        const match = measured.get(box.dataset.textBox ?? "");
        if (!match) continue;
        if (box.hasAttribute("data-print-label-height")) {
          box.style.height = match.height;
          box.setAttribute("data-print-height-result", match.heightResult ?? "unchanged");
        } else {
          const value = box.querySelector<HTMLElement>(":scope > p");
          if (value) value.style.fontSize = match.font;
          box.setAttribute("data-print-fit-result", match.fitResult ?? "unchanged");
        }
      }
    },
    merge(findings: readonly PrintOverflowFinding[]): PrintOverflowFinding[] {
      return [...findings.filter(item => item.row || item.column || !measured.has(item.id)),
        ...Array.from(failures, ([id, issue]) => ({ id, horizontal: issue.horizontal, vertical: issue.vertical,
          pages: { count: issue.pages.size, samples: [...issue.pages].slice(0, 5) } }))];
    },
  };
}
