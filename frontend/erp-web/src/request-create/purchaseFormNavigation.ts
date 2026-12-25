import { openWorkspacePage, pageParamsOf } from "../pageNavigation";
import { confirmDialog } from "../confirmDialog";

export type PurchaseForm = {page:string;screen:string;dialog:string;title:string;seed?:{route:string;operation:string};quoteSeed?:boolean};
export const purchaseForms: readonly PurchaseForm[] = [
  { page:"purchase-quote-create", screen:"sales-purchase-quotes", dialog:"yeniTeklifPenceresi", title:"Yeni satınalma teklifi" },
  { page:"purchase-delivery-create", screen:"sales-purchase-delivery-notes", dialog:"yeniIrsaliyePenceresi", title:"Yeni satınalma irsaliyesi" },
  { page:"purchase-receipt-create", screen:"sales-purchase-receipts", dialog:"siparissizPencere", title:"Siparişsiz mal kabul" },
  { page:"purchase-return-create", screen:"sales-purchase-returns", dialog:"iadePenceresi", title:"Yeni alış iadesi" },
  { page:"purchase-request-quote-create", screen:"sales-requests", dialog:"teklifPenceresi", title:"Talepten satınalma teklifi", seed:{route:"/api/purchasing/requests/",operation:"satinalma.talep.getir"} },
  { page:"purchase-request-order-create", screen:"sales-requests", dialog:"siparisPenceresi", title:"Talepten satınalma siparişi", seed:{route:"/api/purchasing/requests/",operation:"satinalma.talep.getir"} },
  { page:"purchase-quote-order-create", screen:"sales-requests", dialog:"teklifSiparisPenceresi", title:"Tekliften satınalma siparişi", seed:{route:"/api/purchasing/requests/",operation:"satinalma.talep.getir"}, quoteSeed:true },
  { page:"purchase-order-receipt-create", screen:"sales-purchasing", dialog:"malKabulPenceresi", title:"Siparişten mal kabul", seed:{route:"/api/purchasing/orders/",operation:"satinalma.siparis.getir"} },
  { page:"purchase-invoice-payment-create", screen:"sales-purchase-invoices", dialog:"odemePenceresi", title:"Tedarikçi ödemesi", seed:{route:"/api/purchasing/invoices/",operation:"satinalma.fatura.getir"} },
];
const dirtyForms = new Set<string>();
export const purchaseFormOf = (page?:string) => purchaseForms.find(form=>form.page===page);
export const purchaseFormForDialog = (screen:string,dialog:string) => purchaseForms.find(form=>form.screen===screen && form.dialog===dialog);
export function setPurchaseFormDirty(page:string,dirty:boolean) { if(dirty) dirtyForms.add(page); else dirtyForms.delete(page); }
export async function openPurchaseForm(form:PurchaseForm,params:Record<string,string>={},from:string=form.screen) {
  if(dirtyForms.has(form.page)) {
    if(JSON.stringify(pageParamsOf(form.page))===JSON.stringify(params)) {
      openWorkspacePage({page:form.page,params,from,replace:false,keepParams:true});
      return;
    }
    if(!await confirmDialog({title:"Açık form değiştirilsin mi?",message:"Kaydedilmemiş bilgiler silinecek.",confirmLabel:"Devam"})) return;
  }
  openWorkspacePage({page:form.page,params,from,replace:false});
}
