import fs from "node:fs";
import { resolve } from "node:path";
const repo=resolve(process.cwd(),"../..");
export const keys=['customers','sales-quotes','hr-leave-requests','hr-attendance'];
const catalogs={'customers':'customers','sales-quotes':'salesQuotes','hr-leave-requests':'hrLeaveRequests','hr-attendance':'hrAttendance','fixed-asset-depreciation-report':'fixedAssetDepreciationReport'};
export const urls={'customers':'/api/customers','sales-quotes':'/api/sales/quotes','hr-leave-requests':'/api/hr/leave-requests','hr-attendance':'/api/hr/attendance'};
const e1='44444444-0000-0000-0000-000000000001';
const customer={id:'22222222-0000-0000-0000-000000000001',code:'QA-1001',name:'QA Cari',type:'Both',isActive:true,createdAt:'2026-01-01T00:00:00Z',rowVersion:'qa1',groupName:'QA',currencyCode:'TRY',riskLimit:250000,paymentTermDays:30,customFields:{},isEInvoiceRegistered:false};
const quote={id:'55555555-0000-0000-0000-000000000001',code:'QA-Q1',customerId:customer.id,customerName:customer.name,quoteDate:'2026-12-24',validUntil:'2026-12-30',status:'Sent',currencyCode:'TRY',subtotal:1000,taxTotal:200,grandTotal:1200,createdAt:'2026-12-24T00:00:00Z'};
const leave={id:'66666666-0000-0000-0000-000000000001',employeeId:e1,employee:'QA Personel',leaveType:'Annual',startDate:'2026-12-01',endDate:'2026-12-03',requestedDays:3,status:'Requested',createdAt:'2026-12-01T00:00:00Z',rowVersion:'qa',canReview:true};
const attendance={id:'77777777-0000-0000-0000-000000000001',employeeId:e1,employee:'QA Personel',workDate:'2026-12-24',workedMinutes:480,overtimeMinutes:30,approvalStatus:'PendingApproval',createdAt:'2026-12-24T00:00:00Z',rowVersion:'qa'};
const rows={'customers':customer,'sales-quotes':quote,'hr-leave-requests':leave,'hr-attendance':attendance};
const employee={id:e1,personnelCode:'QA-1',fullName:'QA Personel',department:'QA',status:'Active',rowVersion:'qa'};
export function mockApi(key,url){
 const u=new URL(url),p=u.pathname;
 if(p==="/api/manufacturing/boms/qa/document")return {recipe:{id:"qa",code:"QA-REC",name:"QA Recipe",productStockItemId:"qa-stock",productName:"QA Stock",outputQuantity:1,isActive:true,rowVersion:"qa",lines:[],operations:[]},activity:[]};
 if(p==="/api/manufacturing/work-centers/")return [];
 if(p==="/api/tenant-company-profile/")return {legalName:"QA Firma",taxOffice:"QA",taxNumber:"1234567890"};
 if(p==="/api/stock/items/")return {items:[{id:"qa-stock",code:"QA-STOCK",name:"QA Stock",isActive:true}],page:1,pageSize:50,totalCount:1};

 if(p==="/api/location-definitions/admin")return {provinces:[{id:6,name:"Ankara",isActive:true},{id:34,name:"İstanbul",isActive:true},...Array.from({length:79},(_,i)=>({id:100+i,name:"QA İl "+String(i+1).padStart(2,"0"),isActive:true}))],districts:[...Array.from({length:40},(_,i)=>({id:1+i,provinceId:6,name:"QA İlçe "+String(i+1).padStart(2,"0"),isActive:i%4!==0})),{id:81,provinceId:34,name:"Kadıköy",isActive:true}]};
 if(p==="/api/screen-views/customer-districts/active")return {fields:[]};
 if(p.startsWith("/api/screen-views/"))return {fields:[]};
 if(p==="/api/warehouses/"||p==="/api/stock/categories/")return [];
 if(p==="/api/warehouses/reports/transfers")return {rows:[{stockCode:"QA-STOCK-1",stockName:"QA Stock",quantity:3,unitCode:"EA",enteredQuantity:3,enteredUnitCode:"EA",code:"QA-TRF-1",transferDate:"2026-12-24",sourceWarehouseName:"QA source",targetWarehouseName:"QA target"}],total:1,totalQuantity:3};
 if(p===`/api/system-pages/${key}/published`){
  const s=JSON.parse(fs.readFileSync(`${repo}/src/Hosts/AIERP.Api/SystemPages/Standards/${key}.json`,'utf8'));
  return {id:'qa',code:'@'+key,name:s.title,description:null,revision:1,forms:[],rights:{view:true,insert:true,update:true,delete:true},screenKey:key,source:'standard',standardVersion:s.version,definitionJson:JSON.stringify(s.definition)};
 }
 if(p==='/api/custom-pages/erp-operations') return JSON.parse(fs.readFileSync(`${repo}/frontend/erp-web/src/system-pages/${catalogs[key]}Operations.fixture.json`,'utf8'));
 if(p===urls[key]){
  const page=Number(u.searchParams.get('page')||1),size=Number(u.searchParams.get('pageSize')||25);
  return {items:[{...rows[key],code:rows[key].code?rows[key].code+'-'+page:undefined}],page,pageSize:size,totalCount:size*3,pageGrandTotal:1200,pageCurrencyCode:'TRY',pageMixedCurrencies:false};
 }
 if(p==='/api/hr/employees')return {items:[employee],page:1,pageSize:50,totalCount:1};
 if(p==='/api/customers/counts')return {totalCount:75,activeCount:75,inactiveCount:0,customerCount:75,supplierCount:0,bothCount:75,dealerCount:0,employeeCount:0,eInvoiceRegisteredCount:0,riskLimitDefinedCount:0};
 if(p=== '/api/customers')return {items:[customer],page:1,pageSize:25,totalCount:1};

 return {items:[],page:1,pageSize:25,totalCount:0};
}
