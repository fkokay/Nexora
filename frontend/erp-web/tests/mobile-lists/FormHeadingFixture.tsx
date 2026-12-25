import { CreateSurface } from "../../src/request-create/CreateSurface";
import { RecordFormPage, RecordFormGroup } from "../../src/record-form/RecordForm";
import BudgetDraftForm from "../../src/finance-budget/BudgetDraftForm";
import DirectCashBudgetDraftForm from "../../src/direct-cash-budget/components/DirectCashBudgetDraftForm";

export const formHeadingScreens=["qa-create-form","qa-record-form","qa-budget-draft","qa-cash-draft"];
const noop=()=>{};
const stop=(event:React.FormEvent)=>event.preventDefault();
export function FormHeadingFixture({screen}:{screen:string}){
  if(screen==="qa-create-form")return <CreateSurface title="Yeni satış talebi" subtitle="QA taslak" locale="tr" busy={false} dirty={false} error="" clearError={noop} primary="Kaydet" onSubmit={stop} onCancel={noop}>
    <label>QA alan<input defaultValue="QA"/></label>
  </CreateSurface>;
  if(screen==="qa-record-form")return <RecordFormPage title="Yeni stok kartı" mode="create" busy={false} saveLabel="Kaydet" onSubmit={stop} onCancel={noop}>
    <RecordFormGroup title="Stok bilgileri"><label>Stok kodu<input defaultValue="QA"/></label></RecordFormGroup>
  </RecordFormPage>;
  if(screen==="qa-budget-draft")return <BudgetDraftForm name="QA bütçe" year={2026} baseCurrency="TRY" eligible={[{id:"qa",code:"600",name:"QA",isActive:true,statementSection:"Revenue"}]} entries={[{accountId:"qa",periodStart:"2026-01-01",plannedAmount:100,notes:null}]} controlsLocked={false} busy={false}
    onNameChange={noop} onYearChange={noop} onAddLine={noop} onUpdateLine={noop} onRemoveLine={noop} onCancel={noop} onSubmit={stop}/>;
  return <DirectCashBudgetDraftForm name="QA nakit" year={2026} currency="TRY" lines={[]} busy={false} onNameChange={noop} onYearChange={noop} onCurrencyChange={noop} onAddLine={noop} onUpdateLine={noop} onRemoveLine={noop} onCancel={noop} onSubmit={stop}/>;
}
