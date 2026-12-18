import { ChevronDown, FileSpreadsheet } from "lucide-react";
import { useRef, type ReactNode, type RefObject } from "react";
import type { GridExportActions, GridPageTools } from "../../AdvancedDataGrid";

export function MrpResultToolbar({ tools, exports, hasRows, loadHistory, busy, action, trigger }: {
  tools: RefObject<GridPageTools | null>;
  exports: RefObject<GridExportActions | null>;
  hasRows: boolean;
  loadHistory: () => void;
  busy: boolean;
  action?: ReactNode;
  trigger: RefObject<HTMLElement | null>;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => { if (menu.current) menu.current.open = false; };
  const options = [
    { title: "Plan geçmişi", run: loadHistory, disabled: busy },
    { title: "Sütun filtreleri", run: () => tools.current?.openFilters(), disabled: !hasRows },
    { title: "Sütunlar", run: () => tools.current?.openColumns(), disabled: !hasRows },
    { title: "Pivot görünümü", run: () => tools.current?.togglePivot(), disabled: !hasRows },
    { title: "Satır yoğunluğunu değiştir", run: () => tools.current?.cycleDensity(), disabled: !hasRows },
    { title: "Yazdır", run: () => window.print(), disabled: !hasRows },
    { title: "CSV indir", run: () => exports.current?.exportCsv(), disabled: !hasRows },
    { title: "Tam ekran", run: () => tools.current?.toggleFullscreen(), disabled: !hasRows },
  ];
  return <div className="page-shell-bar mrp-grid-controls" role="toolbar" aria-label="Malzeme ihtiyaçları işlemleri">
    <h3>Malzeme ihtiyaçları</h3>
    {action}
    <button className="page-shell-action page-shell-action--normal secondary" type="button" disabled={!hasRows} onClick={() => void exports.current?.exportExcel()}>
      <FileSpreadsheet size={15} aria-hidden="true" /> Excel
    </button>
    <details className="mrp-grid-operations" ref={menu} onBlur={event => {
      if (!event.relatedTarget || !event.currentTarget.contains(event.relatedTarget as Node)) close();
    }} onKeyDown={event => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation(); close(); trigger.current?.focus();
    }}>
      <summary className="page-shell-action page-shell-action--normal secondary" ref={trigger}>İşlemler <ChevronDown size={14} aria-hidden="true" /></summary>
      <div className="advanced-grid-popover" aria-label="Malzeme ihtiyaçları işlemleri">
        {options.map(option => <button key={option.title} type="button" disabled={option.disabled} onClick={() => {
          close(); trigger.current?.focus(); option.run();
        }}>{option.title}</button>)}
      </div>
    </details>
  </div>;
}
