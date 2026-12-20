import { expect, it } from "vitest";
import { printLabelSheetReview } from "./printLabelSheetReview";

const sheet = (fields: string) => new DOMParser().parseFromString(
  "<main><section class='free-print-page'>" + fields + "</section></main>", "text/html").querySelector("main")!;

it("looks at later pages, preserves row findings, and excludes labels that fit on their actual sheet", () => {
  const review = printLabelSheetReview();
  review.measure(sheet("<div data-text-box='first' data-print-label-height='grow' data-print-height-result='adjusted' style='height:33px'><p>Fits</p></div>"), 2);
  review.measure(sheet("<div data-text-box='second' data-print-fit-text data-print-fit-result='unfit'><p>Does not fit</p></div>"), 4);
  review.measure(sheet("<div data-text-box='first' data-print-label-height='grow' data-print-height-result='blocked'><p>Blocks later</p></div><div data-text-box='hidden' data-print-fit-text data-print-fit-result='unfit' data-print-invisible><p>Hidden</p></div>"), 5);
  const probe = sheet("<div data-text-box='first' data-print-label-height='grow' style='height:4%'><p>Fits</p></div>");
  review.project([...probe.querySelectorAll<HTMLElement>("[data-text-box]")]);
  expect(probe.querySelector<HTMLElement>("[data-text-box]")?.style.height).toBe("33px");
  const row = { id:"item", horizontal:true, vertical:false, column:{field:"item" as const,part:"body" as const,count:1,samples:[2]} };
  expect(review.merge([{ id:"first",horizontal:true,vertical:true },row])).toEqual([
    row, { id:"second",horizontal:false,vertical:true,pages:{count:1,samples:[4]} },
    { id:"first",horizontal:false,vertical:true,pages:{count:1,samples:[5]} },
  ]);
});

it("counts each sheet once and caps the displayed page numbers", () => {
  const review = printLabelSheetReview();
  const page = sheet("<div data-text-box='label' data-print-fit-text data-print-fit-result='unfit'><p>Too long</p></div>");
  for (const number of [1,2,2,3,4,5,6,7]) review.measure(page,number);
  expect(review.merge([])[0]?.pages).toEqual({count:7,samples:[1,2,3,4,5]});
});
