import { DocumentTemplate } from "../../src/page-templates/DocumentTemplate";
import { layoutDocumentTemplate } from "../../src/page-templates/documentTemplateModel";
import { belgeComponents, ORDER } from "./salesOrderDesignData";

export function SalesOrderDesignFixture({token}: {token:string}) {
  return <DocumentTemplate document="satis.siparis" layout={layoutDocumentTemplate(belgeComponents)}
    orderId={ORDER} token={token} title="Sales order" isPreview={false} readOnly counterPurchaseTab="sales-order-document"
    onOpenDocument={(page,id)=>{document.body.dataset.openedDocument=page+":"+id;}} />;
}
