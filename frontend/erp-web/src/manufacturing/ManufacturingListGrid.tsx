import type { ReactNode } from "react";
import AdvancedDataGrid from "../AdvancedDataGrid";

type Page = { page: number; pageSize: number; total: number };
const keepPageQuery = () => {};

/** These lists already own the filters, result order and pagination. */
export function ManufacturingListGrid({ gridId, label, widths, page, loading, children }: {
  gridId: string;
  label: string;
  widths: number[];
  page: Page;
  loading?: boolean;
  children: ReactNode;
}) {
  return <AdvancedDataGrid
    gridId={gridId} aria-label={label} className="mwb-grid"
    initialColumnWidths={widths} fillColumns
    hideSearch hideFilters hideExport hideExportCommand hidePivot enableRowSelection={false}
    serverData={{ ...page, loading, hideFooter: true, supported: { filters: false, sorting: false }, onQueryChange: keepPageQuery }}
  >{children}</AdvancedDataGrid>;
}
