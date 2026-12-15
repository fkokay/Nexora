import type { ComponentProps } from "react";
import AdvancedDataGrid from "../../AdvancedDataGrid";

/** The standard list grid and pager, sized to the content of a record tab. */
export default function ProjectEditorGrid({ label, ...props }: Omit<ComponentProps<typeof AdvancedDataGrid>, "aria-label"> & { label: string }) {
  return <div className="list-workspace op-project-grid-frame" data-filters-open="false">
    <div className="list-workspace-results">
      <AdvancedDataGrid {...props} aria-label={label} embedded selectable enableRowSelection={false}
        workspaceSettings clientWorkspaceFooter={{}} className="op-project-detail-grid nx-record-grid-frame"
        hideSearch hideFilters hidePivot hideExportCommand />
    </div>
  </div>;
}
