import { useEffect, useState } from "react";
import { api } from "../erpApi";
import TenantCustomPage from "../TenantCustomPage";
import { useErpOperations } from "../custom-page/useErpOperations";
import { openWorkspacePage, recordIdOf, requestClosePage, usePageParams } from "../pageNavigation";
import { openPurchaseRequestRecord, PURCHASE_REQUEST_EDIT_PAGE, PURCHASE_REQUEST_VIEW_PAGE, setPurchaseRequestEditDirty } from "./requestCreateNavigation";
import RequestCreatePage, { type PurchaseRequestEditSeed } from "./RequestCreatePage";
import type { PurchaseRequestDetail } from "../erp-types";
import "./purchase-request-record.css";

export type EditablePurchaseRequest = PurchaseRequestDetail & { canEdit?: boolean; editRevision?: string };
type Props = { mode: "view" | "edit"; token: string; tenantId: string; locale: "tr" | "en"; onDirty: (dirty: boolean) => void };

async function preparePurchaseEdit(detail: EditablePurchaseRequest, token: string, signal: AbortSignal): Promise<PurchaseRequestEditSeed> {
  const lines = await Promise.all(detail.lines.map(async line => {
    const unitCode = line.estimatedUnitPrice != null ? line.estimatedPriceUnitCode ?? line.unitCode : line.unitCode;
    if (unitCode === line.unitCode) return {...line, enteredUnitCode:unitCode, enteredQuantity:line.quantity};
    const units = await api<{baseUnitCode:string;conversions:{unitCode:string;factorToBase:number;isActive:boolean}[]}>(`/api/stock/items/${encodeURIComponent(line.stockItemId)}/units`,token,{signal});
    const conversion = units.baseUnitCode === line.unitCode && units.conversions.find(entry=>entry.isActive && entry.unitCode===unitCode);
    if (!conversion || !(conversion.factorToBase > 0)) throw new Error("Kayıtlı fiyat birimi doğrulanamadı; talep değiştirilmedi.");
    const quantity = Math.round(line.quantity / conversion.factorToBase * 10000) / 10000;
    if (!Number.isFinite(quantity) || quantity <= 0 || Math.abs(quantity * conversion.factorToBase - line.quantity) > 0.0000001)
      throw new Error("Kayıtlı miktar ve fiyat birimi tam olarak dönüştürülemiyor; talep değiştirilmedi.");
    return {...line,enteredUnitCode:unitCode,enteredQuantity:quantity};
  }));
  return {...detail,lines};
}

export default function PurchaseRequestRecordPage({mode, token, tenantId, locale, onDirty}: Props) {
  const page = mode === "edit" ? PURCHASE_REQUEST_EDIT_PAGE : PURCHASE_REQUEST_VIEW_PAGE;
  const params=usePageParams(page);
  const id = recordIdOf(params.id);
  useEffect(()=>()=>{if(mode==="edit") setPurchaseRequestEditDirty(false);},[mode]);
  const {operations, error: operationError} = useErpOperations(token, true);
  const canRead = operations?.get("satinalma.talep.getir")?.allowed === true;
  const [loaded, setLoaded] = useState<{id:string; token:string; value:EditablePurchaseRequest}>();
  const [failure, setFailure] = useState<{id:string; token:string; text:string}>();
  useEffect(() => {
    if (!id || !canRead) return;
    const controller = new AbortController();
    void api<EditablePurchaseRequest>(`/api/purchasing/requests/${encodeURIComponent(id)}`, token, {signal:controller.signal})
      .then(value => {
        if (controller.signal.aborted) return;
        if (value?.id !== id) throw new Error("Talep kimliği doğrulanamadı.");
        setLoaded({id,token,value});
      }).catch(error => { if(!controller.signal.aborted) setFailure({id,token,text:(error as Error).message}); });
    return () => controller.abort();
  },[id,canRead,token,params.updated]);
  const detail = loaded?.id === id && loaded.token === token ? loaded.value : undefined;
  const error = failure?.id === id && failure.token === token ? failure.text : "";
  const canEdit = detail?.canEdit === true && !!detail.editRevision && operations?.get("satinalma.talep.guncelle")?.allowed === true;
  const [editSeed,setEditSeed] = useState<{detail:EditablePurchaseRequest;seed:PurchaseRequestEditSeed}>();
  const [editError,setEditError] = useState<{detail:EditablePurchaseRequest;text:string}>();
  useEffect(()=>{
    if (mode !== "edit" || !detail || !canEdit) return;
    const controller = new AbortController();
    void preparePurchaseEdit(detail,token,controller.signal).then(seed=>{
      if (!controller.signal.aborted) setEditSeed({detail,seed});
    }).catch(error=>{if(!controller.signal.aborted) setEditError({detail,text:(error as Error).message});});
    return ()=>controller.abort();
  },[detail,canEdit,mode,token]);
  const back = (saved = false) => {
    onDirty(false);
    if(mode==="edit") setPurchaseRequestEditDirty(false);
    requestClosePage(page);
    openWorkspacePage({page:"sales-requests",params:{},replace:false,keepParams:true,refresh:saved});
    if(saved && id) openPurchaseRequestRecord(id,"view","sales-requests","Talep güncellendi.");
  };
  if (!id || operationError || error || (operations && !canRead)) return <section className="panel">
    <p role="alert">{operationError || error || (!id ? "Satınalma talepleri listesinden bir talep seçin." : "Bu talebi görüntüleme yetkiniz yok.")}</p>
    <button type="button" className="secondary" onClick={()=>back()}>Listeye dön</button>
  </section>;
  if (!detail) return <p role="status">Talep yükleniyor…</p>;
  if (mode === "edit" && canEdit && editError?.detail === detail) return <section className="panel"><p role="alert">{editError.text}</p><button type="button" className="secondary" onClick={()=>back()}>Listeye dön</button></section>;
  if (mode === "edit" && canEdit && editSeed?.detail !== detail) return <p role="status">Talep kalemleri hazırlanıyor…</p>;
  if (mode === "edit") return canEdit && editSeed?.detail === detail ? <RequestCreatePage key={detail.id + ":" + detail.editRevision} kind="purchase" token={token} tenantId={tenantId} locale={locale}
    onDirty={dirty=>{setPurchaseRequestEditDirty(dirty);onDirty(dirty);}} purchaseEditing={editSeed.seed} onEditClose={saved=>back(saved===true)} /> : <section className="panel">
    <p role="alert">Bu talep düzenlenemez. Yalnızca yetkili kullanıcının onay bekleyen ve bağlantısız talebi düzenlenebilir.</p>
    <button type="button" className="secondary" onClick={()=>back()}>Listeye dön</button>
  </section>;
  return <TenantCustomPage key={detail.id} token={token} systemScreenKey="sales-requests" tabKey={page}
    purchaseRequestTab={{record:detail,canEdit,onEdit:()=>openPurchaseRequestRecord(detail.id,"edit",page),onClose:()=>back()}} />;
}
