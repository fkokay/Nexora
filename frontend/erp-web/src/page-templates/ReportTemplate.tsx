import { useRef, type CSSProperties, type ReactNode } from "react";
import { Download, FileText, Table2 } from "lucide-react";
import { useViewPageCommands } from "../commands/CommandProvider";
import { PagedTableFooter } from "../custom-page/PagedTableFooter";
import type { ShellAction } from "./PageShell";
import { CSV_EXPORT_COMMAND_ID } from "../custom-page/pageActions";
import { useListWorkspaceHeight } from "./useListWorkspaceHeight";
import "./report-template.css";

type ResultState = "waiting" | "loading" | "error" | "empty" | "results";
type Props = {
  fields: readonly { id: string; element: ReactNode }[];
  toggle?: ReactNode;
  dateHelp?: boolean;
  run: ReactNode;
  result: ReactNode;
  notes: ReactNode;
  state: ResultState;
  depreciation?: { onReset: () => void; periodHint: string; invalidRange: boolean; showGrid: boolean; refresh: ShellAction };
};

export function DepreciationReportExcel({ ready }: { ready: boolean }) {
  const excel = useViewPageCommands()?.export;
  if (excel?.hidden === true) return null;
  const enabled = ready && !!excel?.run && !excel.disabledReason;
  return <div className="nx-report-export"><button type="button" disabled={!enabled} aria-keyshortcuts="Control+E"
    title={enabled ? "Excel · Ctrl+E" : excel?.disabledReason || "Aktarılacak rapor satırı yok."}
    onClick={() => { if (enabled) void excel.run?.(); }}>
    <Table2 size={16} aria-hidden="true" /> Excel
  </button></div>;
}
/** A reusable body underneath the common FreeTemplate heading. All controls are supplied by the runtime. */
export function ReportTemplate({ fields, toggle, dateHelp, run, result, notes, state, depreciation }: Props) {
  const results = useRef<HTMLElement>(null);
  useListWorkspaceHeight(results, !!depreciation);
  const commands = useViewPageCommands();
  const excel = commands?.export;
  const csv = commands?.more?.find((command) => command.id === CSV_EXPORT_COMMAND_ID);
  const canExport = state === "results" && !!excel?.run && !excel.disabledReason;
  return <div className={depreciation ? "nx-report-template is-depreciation-report" : "nx-report-template"}>
    <div className="nx-report-filters" style={{ "--report-field-count": fields.length } as CSSProperties} role="group" aria-label="Rapor parametreleri">
      {fields.map(({ id, element }) => <div key={id} className="nx-report-filter">{element}</div>)}
      {dateHelp && !depreciation && <p className="nx-report-date-help">Her iki tarih için ayın ilk gününü seçin.</p>}
      {toggle && <div className="nx-report-toggle">{toggle}</div>}
      {depreciation ? <div className="nx-depreciation-filter-actions" role="group" aria-label="Rapor filtre işlemleri">
        <div className="nx-depreciation-reset"><button type="button" onClick={depreciation.onReset}>Sıfırla</button></div>
        <div className="nx-report-run">{run}</div>
      </div> : <div className="nx-report-run">{run}</div>}
      {depreciation?.periodHint && <p className="nx-report-date-help nx-depreciation-period-help" role={depreciation.invalidRange ? "alert" : undefined}>{depreciation.periodHint}</p>}
    </div>
    <section ref={results} className="nx-report-results" aria-label="Sonuçlar" aria-busy={state === "loading"}>
      <header className="nx-report-results-heading">
        <h2>Sonuçlar</h2>
        {!depreciation && excel?.hidden !== true && <div className="nx-report-export">
          <button type="button" disabled={!canExport} aria-keyshortcuts="Control+E" title={!canExport ? excel?.disabledReason || "Aktarılacak rapor satırı yok." : "Excel · Ctrl+E"}
            onClick={() => { if (canExport) void excel.run?.(); }}>
            <Download size={16} aria-hidden="true" /> Excel
          </button>
          {canExport && csv?.run && <button type="button" onClick={() => void csv.run?.()}>CSV</button>}
        </div>}
      </header>
      {depreciation && !depreciation.showGrid && <div className="advanced-grid-toolbar nx-report-empty-toolbar"><DepreciationReportExcel ready={false} /></div>}
      {(depreciation?.showGrid ?? state === "results") || state === "error" ? <div className="nx-report-grid">{result}</div> : (
        <div className="nx-report-empty" role="status">
          <FileText size={depreciation ? 72 : 30} strokeWidth={1.55} aria-hidden="true" />
          <div>
            <strong>{state === "loading" ? "Rapor yükleniyor…" : state === "empty" ? "Seçilen filtrelerle kayıt bulunamadı." : "Rapor henüz getirilmedi."}</strong>
            {state !== "loading" && <p>{state === "empty" ? "Filtreleri değiştirip yeniden deneyin." : depreciation ? "Dönemleri seçip Raporu getir’e tıklayın." : "Parametreleri belirleyip raporu getirin."}</p>}
          </div>
        </div>
      )}
      {(!depreciation && state === "results" || state === "empty") && notes}
      {depreciation && !depreciation.showGrid && <PagedTableFooter workspace page={1} pageSize={25} total={0} meta={[]} onPage={() => {}} refresh={depreciation.refresh} loading={state === "loading"} unavailable={state !== "empty"} />}
    </section>
  </div>;
}
