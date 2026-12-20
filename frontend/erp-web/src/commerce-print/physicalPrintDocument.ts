import { pageBreakAttribute } from "./printPageBreaks";
import { printPaperMargins, type PrintPaper } from "./salesOrderDesign";

// Serialize the same measured sheet markup used by preview, not a second flow layout.
export function physicalPrintDocument(pages: string[], paper: PrintPaper): string | undefined {
  if (!pages.length) return;
  const docs = pages.map(page => new DOMParser().parseFromString(page, "text/html"));
  const sheets = docs.map(doc => doc.body.querySelector("main[data-nx-physical-page]")?.outerHTML);
  if (sheets.some(sheet => !sheet)) return;
  const { topMm, leftMm } = printPaperMargins(paper);
  const extra = `<style>@page{size:${paper.widthMm}mm ${paper.heightMm}mm;margin:0;
    @top-left{content:none}@top-center{content:none}@top-right{content:none}
    @bottom-left{content:none}@bottom-center{content:none}@bottom-right{content:none}}
    @page:first{@top-left{content:none}@top-center{content:none}@top-right{content:none}}
    @media print{main[data-nx-physical-page]{height:calc(${paper.heightMm}mm - .35mm);min-height:0!important;break-after:page;overflow:hidden;print-color-adjust:exact}
    main[data-nx-physical-page]:last-child{break-after:auto}
    main[data-nx-physical-page]>.free-print-page{top:${topMm}mm;left:${leftMm}mm}
    main[data-nx-physical-page]>:is([data-nx-preview-page-number],[data-nx-preview-running-header],[data-nx-preview-running-footer]){display:block}
    main[data-nx-physical-page]>[${pageBreakAttribute}]{break-before:auto}}</style>`;
  return "<!doctype html><html lang=\"tr\">" + docs[0].head.outerHTML.replace("</head>", extra + "</head>") + "<body>" + sheets.join("") + "</body></html>";
}
