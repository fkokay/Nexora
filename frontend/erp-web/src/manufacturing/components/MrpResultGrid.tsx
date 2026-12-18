import { useRef, type ReactNode } from "react";
import AdvancedDataGrid, { type GridExportActions, type GridPageTools } from "../../AdvancedDataGrid";
import { NativeListWorkspace } from "../../list-page/NativeListWorkspace";
import ScreenViewGroupHeader from "../../ScreenViewGroupHeader";
import { screenViewGridDefaults } from "../../screenViewGridLayout";
import { displayDate } from "../orderList";
import { MrpResultToolbar } from "./MrpResultToolbar";

export type MrpLine = {
  stockItemId: string;
  stockCode: string;
  stockName: string;
  unitCode: string;
  level: number;
  grossRequirement: number;
  onHand: number;
  reserved: number;
  fromOnHand: number;
  fromOpenPurchaseOrders: number;
  fromOpenManufacturingOrders: number;
  netRequirement: number;
  recommendation: string;
  issue: string | null;
  sources: string[];
  requiredByDate: string;
  recommendedOrderDate: string;
  sourceSalesOrder?: {
    salesOrderId: string;
    salesOrderLineNumber: number;
    salesOrderCode: string;
  } | null;
};

const MRP_COLUMN_WIDTHS: Readonly<Record<string, number>> = {
  stockItem: 210, level: 78, grossRequirement: 108, onHandAndReserved: 121,
  openPurchaseOrders: 122, openManufacturingOrders: 113, netRequirement: 100,
  requiredByDate: 102, recommendedOrderDate: 173, recommendation: 100,
};

type LayoutField = Parameters<typeof screenViewGridDefaults>[0][number];
type GroupField = Parameters<typeof ScreenViewGroupHeader>[0]["fields"][number];

export function MrpResultGrid({ lines, fields, busy, onHistory, onRefresh, emptyMessage, action }: {
  lines: MrpLine[];
  fields: (LayoutField & GroupField)[];
  busy: boolean;
  onHistory: () => void;
  onRefresh?: () => void;
  emptyMessage: string;
  action?: ReactNode;
}) {
  const tools = useRef<GridPageTools | null>(null);
  const exports = useRef<GridExportActions | null>(null);
  const actionsTrigger = useRef<HTMLElement>(null);
  return (
    <NativeListWorkspace embedded title="Malzeme ihtiyaçları" className="mrp-result-workspace"
      commands={<MrpResultToolbar tools={tools} exports={exports} loadHistory={onHistory}
        busy={busy} hasRows={lines.length > 0} action={action} trigger={actionsTrigger} />}>
      <div className="tenant-page-data-grid" aria-busy={busy}>
        <AdvancedDataGrid gridId="manufacturing-mrp-lines" aria-label="Malzeme ihtiyaçları"
          workspaceSettings retainWorkspaceToolbar fillColumns hideSearch hideExport hideExportCommand enableRowSelection={false}
          fixedPageSize={Math.max(lines.length, 1)}
          pageToolsRef={tools} exportActionsRef={exports} focusPageTools={() => actionsTrigger.current?.focus()}
          clientWorkspaceFooter={{
            loading: busy,
            refresh: onRefresh ? { id: "refresh", kind: "normal", label: "Yenile", run: onRefresh, disabled: busy } : undefined,
          }}
          {...screenViewGridDefaults(fields, field => MRP_COLUMN_WIDTHS[field.key] ?? 116)}>
      <thead>
        <ScreenViewGroupHeader fields={fields} />
        <tr>
          {fields.map((field) => (
            <th key={field.key}>{field.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {!lines.length && <tr><td colSpan={Math.max(fields.length, 1)} className="advanced-grid-empty">{emptyMessage}</td></tr>}
        {lines.map((x, i) => (
          <tr
            key={`${x.stockItemId}-${x.level}-${i}-${x.requiredByDate}`}
          >
            {fields.map((field) => (
              <td key={field.key}>
                {field.key === "stockItem" ? (
                  <>
                    <span
                      className="mrp-item"
                      style={{ paddingLeft: `${x.level * 18}px` }}
                    >
                      <b>{x.stockCode}</b>
                      <small>{x.stockName}</small>
                    </span>
                    {x.issue && (
                      <small className="mrp-issue">
                        {x.issue}
                      </small>
                    )}
                  </>
                ) : field.key === "level" ? (
                  x.level
                ) : field.key === "grossRequirement" ? (
                  `${x.grossRequirement.toLocaleString("tr-TR")} ${x.unitCode}`
                ) : field.key === "onHandAndReserved" ? (
                  `${x.fromOnHand.toLocaleString("tr-TR")} / ${x.reserved.toLocaleString("tr-TR")}`
                ) : field.key === "openPurchaseOrders" ? (
                  x.fromOpenPurchaseOrders.toLocaleString("tr-TR")
                ) : field.key === "openManufacturingOrders" ? (
                  x.fromOpenManufacturingOrders.toLocaleString(
                    "tr-TR",
                  )
                ) : field.key === "netRequirement" ? (
                  <b>
                    {x.netRequirement.toLocaleString("tr-TR")}{" "}
                    {x.unitCode}
                  </b>
                ) : field.key === "requiredByDate" ? (
                  displayDate(x.requiredByDate)
                ) : field.key === "recommendedOrderDate" ? (
                  displayDate(x.recommendedOrderDate)
                ) : field.key === "recommendation" ? (
                  <span
                    className={`mrp-recommendation ${x.recommendation === "Üret" ? "make" : x.recommendation === "Satın al" ? "buy" : "covered"}`}
                  >
                    {x.recommendation}
                  </span>
                ) : null}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
        </AdvancedDataGrid>
      </div>
    </NativeListWorkspace>
  );
}
