import { WorkspaceSubNav } from "../../src/shell/WorkspaceSubNav";
import PurchaseFormPage from "../../src/request-create/PurchaseFormPage";
import { purchaseFormOf } from "../../src/request-create/purchaseFormNavigation";
import { setPageParams } from "../../src/pageNavigation";
import { SalesOrderDesignFixture } from "./SalesOrderDesignFixture";
import React, { useState } from "react";
import { FinanceAccountsList } from "../../src/finance/components/FinanceAccountsList";
import {ListTemplate} from "../../src/page-templates/ListTemplate";
import type {Component,ListLayout} from "../../src/page-templates/listTemplateModel";
import {createRoot} from "react-dom/client";
import {CommandProvider} from "../../src/commands/CommandProvider";
import {ActionBar} from "../../src/action-bar/ActionBar";
import {ActionBarSlotProvider} from "../../src/action-bar/ActionBarSlot";
import {KeepAliveViews} from "../../src/WorkspaceComponents";
import {ConfirmDialogHost} from "../../src/confirmDialog";
import { ManufacturingRecipeDocument } from "../../src/page-templates/ManufacturingRecipeDocument";
import { WorkspaceSettingsPage } from "../../src/WorkspaceSettingsPage";
import { api } from "../../src/erpApi";
import "../../src/screen-design-system.css";
import TenantOperationalSettingsPage from "../../src/TenantOperationalSettingsPage";
import "../../src/tenant-operational-settings.css";
import { CustomerReportsPage } from "../../src/CustomerReportsPage";
import { InventoryReportsPage } from "../../src/InventoryReportsPage";
import HumanResourcesPage from "../../src/HumanResourcesPage";
import "../../src/human-resources.css";
import { AccessControlPage } from "../../src/AccessControlPage";
import "../../src/security-workbench.css";
import { FormHeadingFixture, formHeadingScreens } from "./FormHeadingFixture";
import TenantCustomPage from "../../src/TenantCustomPage";
import { CustomerLocationDefinitionsPage } from "../../src/CustomerLocationDefinitionsPage";
import { GridPriorityFixture, priorityScreens } from "./GridPriorityFixture";
import "../../src/design/tokens.css";
import "../../src/style.css";
import "../../src/erp-redesign.css";
import "../../src/dynamics-workbench.css";
import "../../src/screen-title.css";
import "../../src/global-components.css";
import "../../src/module-workspace.css";
import "../../src/form-design-system.css";
import "../../src/page-design-polish.css";
import "../../src/dark-theme-surfaces.css";
import "../../src/modal-usability.css";
import "../../src/design/grid-typography.css";
import "../../src/list-page/filter-field-layout.css";
import "../../src/design/content-tabs.css";
import "../../src/shell/shell.css";
import "../../src/design/field-interaction.css";
const screen=new URLSearchParams(location.search).get("screen")||"customers";
const purchaseFixtureForm = purchaseFormOf(screen);
if(purchaseFixtureForm?.seed) setPageParams(screen,{id:"44444444-0000-0000-0000-000000000001",quoteId:"55555555-0000-0000-0000-000000000001"});
const token=`qa.${btoa(JSON.stringify({sub:"qa",role:"TenantAdmin",tenant_id:"qa"})).replace(/=+$/,"")}.qa`;
function NativeFixture() {
 const [status,setStatus]=useState<"all"|"active"|"inactive">("all");
 const accounts=[{id:"qa",code:"QA-BANK",name:"QA Bank",type:"Bank" as const,currencyCode:"TRY",isActive:true,balance:1234,transactionCount:0,createdAt:"2026-12-24"}];
 const fields=["code","name","currencyCode","balance"].map((key,position)=>({key,label:key,position,visible:true}));
 const noop=()=>{};
 return <FinanceAccountsList kind="Bank" title="Banka hesapları" description="QA" active loading={false} busy={false}
   allAccounts={accounts} accounts={status==="inactive"?[]:accounts} fields={fields} query="" appliedQuery="" status={status}
   onStatusChange={setStatus} onQueryChange={noop} onApplyQuery={noop} onResetQuery={noop} onRefresh={noop}
   onCreate={noop} onOpen={noop} onEdit={noop} onToggle={noop} onDelete={noop} onNewMovement={noop} onNewTransfer={noop}/>;
}
function RequiredFixture() {
 const field:Component={id:"required-customer",type:"input",props:{label:"Cari seçimi",required:true}};
 const filter:Component={id:"filters",type:"filterBar",props:{search:true}};
 const layout:ListLayout={above:[field],below:[],detail:null,actions:[],rowActions:[],dialogs:[],inputs:[field],
    indicators:[],filters:filter,list:{id:"records",type:"dataTable"}};
 return <ListTemplate layout={layout} title="Gerekli filtre" count={0} actions={[]} detailOpen={false}
   workspaceKind="standard-list" filtersRequired hasFilterFields render={component=>component.id==="required-customer"
     ? <label>Cari seçimi<input aria-label="Cari seçimi" required/></label> : component.id==="records" ? <p>Kayıt yok</p> : null}/>;
}
createRoot(document.querySelector("#root")!).render(<CommandProvider><div className="app-shell"><aside className="workspace-rail"><nav className="workspace-rail-nav"><button className="workspace-rail-item">QA</button></nav>{screen==="qa-definition-menu"?<WorkspaceSubNav page="manufacturing-work-centers" railOverride="modules" mode="inline" locale="tr" token={token} pageLabels={[]} onNavigate={()=>{}} onSelectModule={()=>{}} activatedModuleMenuItems={[]}/>:null}</aside><div className="main-area"><header className="topbar"><div className="topbar-tabs">QA</div></header><section className="content workspace-content standard-list-screen"><div className="workspace-page-main"><ActionBarSlotProvider hidePageBreadcrumbs><ActionBar locale="tr"/><KeepAliveViews activeKey="v" openKeys={["v"]}>{screen==="qa-definition-menu"?<h1>QA Tanımlar</h1>:purchaseFixtureForm?<PurchaseFormPage form={purchaseFixtureForm} token={token} onDirty={()=>{}}/>:screen==="qa-sales-order-design"?<SalesOrderDesignFixture token={token}/>:formHeadingScreens.includes(screen)?<FormHeadingFixture screen={screen}/>:screen==="qa-customer-balance"?<CustomerReportsPage token={token} report="balances"/>:screen==="qa-customer-aging"?<CustomerReportsPage token={token} report="aging"/>:screen==="qa-stock-movement"?<InventoryReportsPage token={token} kind="movement"/>:screen==="qa-stock-location"?<InventoryReportsPage token={token} kind="location"/>:screen==="qa-hr-report"?<HumanResourcesPage token={token} role="TenantAdmin" initialSection="report"/>:(screen==="qa-access"||screen==="qa-access-policy")?<AccessControlPage token={token} section={screen==="qa-access-policy"?"policies":"members"}/>:(screen==="qa-workspace-settings"||screen==="qa-settings-members"||screen==="qa-settings-policy")?<WorkspaceSettingsPage token={token} tenant={{id:"qa",name:"QA Firma",slug:"qa",role:"TenantAdmin"}} requestApi={api} platformStatus="QA" initialCategory={screen==="qa-settings-members"?"access-members":screen==="qa-settings-policy"?"access-roles":"general"} locale="tr" onLocaleChange={()=>{}} onThemeChange={()=>{}} onNavigate={()=>{}}/>:screen==="qa-recipe"?<ManufacturingRecipeDocument id="qa" token={token}/>:screen==="qa-company-settings"?<TenantOperationalSettingsPage token={token} role="TenantAdmin" tenant={{id:"qa",name:"QA Firma",slug:"qa"}}/>:priorityScreens.includes(screen)?<GridPriorityFixture screen={screen} token={token}/>:screen==="address-definitions"?<CustomerLocationDefinitionsPage token={token}/>:screen==="native-bank"?<NativeFixture/>:screen==="required-filter"?<RequiredFixture/>:<TenantCustomPage systemScreenKey={screen} token={token} onOpenLegacy={()=>{}}/>}</KeepAliveViews></ActionBarSlotProvider></div></section></div></div><ConfirmDialogHost/></CommandProvider>);
