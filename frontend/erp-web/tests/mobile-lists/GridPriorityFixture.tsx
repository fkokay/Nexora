import { useState } from "react";
import { NativeListWorkspace } from "../../src/list-page/NativeListWorkspace";
import { ProjectRegister } from "../../src/operational-projects/components/ProjectRegister";
import type { ProjectSummary } from "../../src/operational-projects/types";
import { InventoryReportsPage } from "../../src/InventoryReportsPage";
import BudgetPlanList from "../../src/finance-budget/BudgetPlanList";
import { MaturityReportView } from "../../src/finance/components/MaturityReportView";
import type { MaturityReport } from "../../src/erp-types";
import type { Plan } from "../../src/finance-budget/types";
import "../../src/operational-projects.css";
import "../../src/operational-projects/operational-projects-list-v2.css";


export const priorityScreens = ["qa-projects", "qa-maturity", "qa-transfer", "qa-budget"];
const noop = () => {};
const project: ProjectSummary = {id:"project-1",code:"QA-PROJECT-1",name:"QA Project",customerAccountId:null,
  startDate:"2026-01-01",endDate:"2026-12-31",status:"Active",budgetAmount:123456,currencyCode:"TRY",
  createdAt:"2026-01-01",updatedAt:"2026-01-01",taskCount:12,allocatedHours:100,actualHours:40,
  completedTaskCount:5,overdueTaskCount:1,nextTaskDate:"2026-12-31",timeEntryCount:5,latestTimeEntryDate:null};
const projectFields = ["code","name","status","startDate","endDate","budgetAmount","currencyCode","taskCount","completedTaskCount","overdueTaskCount","actualHours","nextTaskDate","actions"]
  .map((key,position)=>({key,label:key === "code" ? "Proje kodu" : key,position,visible:true}));
function ProjectsFixture() {
  return <NativeListWorkspace title="Projeler"><ProjectRegister page={{items:[project],page:1,pageSize:100,total:1}}
    pageNumber={1} search="" loading={false} en={false} canManage busy={false} hasFilters={false} fields={projectFields}
    selectedId={null} renderValue={(row,key)=>String(row[key as keyof ProjectSummary]??"")}
    onQueryChange={noop} onPageChange={noop} onSelect={noop} onClearFilters={noop}/></NativeListWorkspace>;
}
const maturity: MaturityReport = {asOfDate:"2026-12-25",summaries:[{direction:"Receivable",currencyCode:"TRY",invoiceCount:1,
  outstandingAmount:123456,notDue:0,days1To30:123456,days31To60:0,days61To90:0,over90Days:0}],
  items:[{direction:"Receivable",invoiceId:"qa",invoiceCode:"QA-INVOICE-1",counterpartyName:"QA Cari",
    invoiceDate:"2026-12-01",dueDate:"2026-12-11",currencyCode:"TRY",originalAmount:123456,outstandingAmount:123456,daysOverdue:14}]};
function MaturityFixture({token}:{token:string}) {
  const [query,setQuery]=useState("");
  const [direction,setDirection]=useState<"all"|"Receivable"|"Payable">("all");
  return <MaturityReportView token={token} title="Vade Takibi" description="" maturity={maturity} loading={false} refreshFailed={false}
    onRun={noop} query={query} onQueryChange={setQuery} direction={direction} onDirectionChange={setDirection}
    items={maturity.items} summaries={maturity.summaries} overdueCount={1} receivableCount={1} payableCount={0}/>;
}
const plans: Plan[] = [{id:"qa-plan",name:"QA-BUDGET-1",fiscalYear:2026,currencyCode:"TRY",baseCurrencyCode:"TRY",status:"Draft",
  lineCount:12,plannedTotal:150000,actualTotal:50000,createdAt:"2026-12-25",createdByUserId:"qa",approvedByUserId:null,approvedAt:null,revision:1}];
function BudgetFixture({token}:{token:string}) {
  const [status,setStatus]=useState("");
  return <BudgetPlanList token={token} description="" active plans={plans} statusFilter={status} onStatusFilterChange={setStatus}
    loading={false} controlsLocked={false} admin baseCurrency="TRY" onOpen={noop} onNew={noop} onRefresh={noop}
    money={(amount)=>amount.toLocaleString("tr-TR")}/>;
}
export function GridPriorityFixture({screen,token}:{screen:string;token:string}) {
  if(screen==="qa-projects")return <ProjectsFixture/>;
  if(screen==="qa-maturity")return <MaturityFixture token={token}/>;
  if(screen==="qa-transfer")return <InventoryReportsPage token={token} kind="transfer"/>;
  return <BudgetFixture token={token}/>;
}
