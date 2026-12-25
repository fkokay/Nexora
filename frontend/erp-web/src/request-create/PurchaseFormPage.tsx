import { useEffect, useState } from "react";
import TenantCustomPage from "../TenantCustomPage";
import { api } from "../erpApi";
import { usePageParams, recordIdOf } from "../pageNavigation";
import { useErpOperations } from "../custom-page/useErpOperations";
import type { PurchaseForm } from "./purchaseFormNavigation";

type Seed = Record<string,Record<string,unknown>>;
async function readSeed(form: PurchaseForm, id:string, quoteId:string|null, token:string, signal:AbortSignal): Promise<Seed> {
  const record=await api<Record<string,unknown>>(form.seed!.route+encodeURIComponent(id),token,{signal});
  if(record.id!==id) throw new Error("Kaynak belge kimliği doğrulanamadı.");
  const result: Seed={liste:record};
  if(form.quoteSeed) {
    if(!quoteId) throw new Error("Önce bir teklif seçin.");
    const quote=await api<Record<string,unknown>>("/api/purchasing/supplier-quotes/"+encodeURIComponent(quoteId),token,{signal});
    if(quote.id!==quoteId || quote.purchaseRequestId!==id) throw new Error("Teklif seçili talebe ait değil.");
    result.teklifTablosu=quote;
  }
  return result;
}
export default function PurchaseFormPage({form,token,onDirty}:{form:PurchaseForm;token:string;onDirty:(dirty:boolean)=>void}) {
  const params=usePageParams(form.page);
  const id=recordIdOf(params.id);
  const quoteId=recordIdOf(params.quoteId);
  const operations=useErpOperations(token,!!form.seed);
  const allowed=!form.seed || operations.operations?.get(form.seed.operation)?.allowed===true
    && (!form.quoteSeed || operations.operations?.get("satinalma.teklif.getir")?.allowed===true);
  const key=id+":"+quoteId;
  const [loaded,setLoaded]=useState<{key:string;token:string;seed:Seed}>();
  const [error,setError]=useState<{key:string;token:string;message:string}>();
  useEffect(()=>{
    if(!form.seed || !id || !allowed) return;
    const controller=new AbortController();
    void readSeed(form,id,quoteId,token,controller.signal).then(seed=>{
      if(!controller.signal.aborted)setLoaded({key,token,seed});
    }).catch(cause=>{if(!controller.signal.aborted)setError({key,token,message:(cause as Error).message});});
    return ()=>controller.abort();
  },[form,id,quoteId,token,allowed,key]);
  if(form.seed && (!id || error?.key===key && error.token===token || operations.operations && !allowed || operations.error))
    return <p role="alert">{operations.error || (error?.key===key && error.token===token ? error.message : "Kaynak belgeyi açma yetkiniz veya belge kimliği bulunmuyor.")}</p>;
  if(form.seed && (loaded?.key!==key || loaded.token!==token)) return <p role="status">Kaynak belge yükleniyor…</p>;
  return <TenantCustomPage token={token} systemScreenKey={form.screen} tabKey={form.page} onInlineGridDirty={onDirty}
    purchaseFormSeed={form.seed?loaded?.seed:undefined}/>;
}
