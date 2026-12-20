import { expect, it } from "vitest";
import { findTemplateAppendixSource, listTemplateAppendixSources, renderTemplateAppendix, sameTemplateAppendix, validTemplateAppendix, type TemplateAppendix } from "./printTemplateAppendix";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { newSalesOrderDesign } from "./salesOrderDesign";

const parentId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", templateId = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const setting: TemplateAppendix = { templateId, includeHeader:true, includeFooter:true, newPage:true };
const template = standardPrintTemplate("sales-order");
const source = { ...template, id:templateId, name:"Bant kaynağı", title:"MIRROR IGNORE",
  salesOrderDesign:{ ...newSalesOrderDesign(), templateAppendix:{ ...setting, templateId:parentId },
    reportBands:{
      header:{ heightMm:6, cells:{ left:{ source:"text" as const,text:"Başlık <örnek>" },right:{ source:"documentNo" as const } } },
      footer:{ heightMm:7, cells:{ left:{ source:"customer" as const } }, newPage:true as const },
    } } };
it("validates exactly the stored reference shape and resolves only accessible sources", () => {
  expect(validTemplateAppendix(setting)).toBe(true);
  expect(validTemplateAppendix({ ...setting, templateId:templateId.toUpperCase() })).toBe(false);
  expect(validTemplateAppendix({ ...setting, templateId:"00000000-0000-0000-0000-000000000000" })).toBe(false);
  expect(validTemplateAppendix({ ...setting, includeHeader:false, includeFooter:false })).toBe(false);
  expect(validTemplateAppendix({ ...setting, file:"https://invalid.example" })).toBe(false);
  expect(sameTemplateAppendix(setting,{ ...setting })).toBe(true);
  expect(sameTemplateAppendix(setting,{ ...setting, newPage:false })).toBe(false);
  expect(findTemplateAppendixSource(setting, [], parentId)).toBeUndefined();
  expect(listTemplateAppendixSources([source], templateId)).toEqual([]);
  const list = listTemplateAppendixSources([source], parentId);
  expect(findTemplateAppendixSource(setting, list, templateId)).toBeUndefined();
  expect(findTemplateAppendixSource(setting, [{ ...list[0]!, reportBands:{ header:source.salesOrderDesign.reportBands.header } }],parentId)).toBeUndefined();
});

it("reuses only selected source report bands with current order data and one optional break", () => {
  const sources = listTemplateAppendixSources([source], parentId);
  const record = preparePrintableDocument("sales-order", { code:"QA-EK-001",customerName:"Aktif sipariş",currencyCode:"TRY",
    lines:[{ stockCode:"STOK-1", quantity:1 }], grandTotal:13 })!;
  const output = buildCommercePrintHtml(record,{ ...template,id:parentId,salesOrderDesign:{ ...newSalesOrderDesign(),templateAppendix:setting } },false,false,false,sources);
  const doc = new DOMParser().parseFromString(output,"text/html");
  const children = [...doc.querySelectorAll("main > [data-nx-report-appendix]")];
  expect(children).toHaveLength(2);
  expect(children[0]?.textContent).toBe("Başlık <örnek>QA-EK-001");
  expect(children[1]?.textContent).toBe("Aktif sipariş");
  expect(children[0]?.hasAttribute("data-nx-print-break-before")).toBe(true);
  expect(children[1]?.querySelector("[data-nx-print-break-before]")).toBeNull();
  expect(children[0]?.previousElementSibling?.classList.contains("totals")).toBe(true);
  expect(doc.body.textContent).not.toContain("MIRROR IGNORE");
  expect(renderTemplateAppendix(setting,[],parentId,()=>"should not print")).toBe("");
  expect(renderTemplateAppendix({ ...setting, includeHeader:false },sources,parentId,()=> "")).toBe("");
});
