import type { ReactNode } from "react";
import { ActionBarSlot, useSlotBreadcrumb } from "../action-bar/ActionBarSlot";
import { PageHeadingFrame, PageHeadingIdentity } from "../page-header/PageHeadingFrame";
import "./list-page-v2.css";

type Props = {
  title: string;
  /** Reused by some forms for action placement; only true lists use the shared list title style. */
  listTitle?: boolean;
  /** Shown as the title's tooltip; the header itself stays one line. */
  description?: string;
  /** @deprecated Counts belong in the list footer; retained for existing callers. */
  count?: number | null;
  /** Small status badges shown alongside the title. */
  titleAside?: ReactNode;
  /** @deprecated Counts belong in the list footer. */
  countLabel?: string;
  className?: string;
  fallbackCrumbs?: ReactNode;
  shellSlotBelow?: boolean;
  /** Opt-in code-owned lists can place the single shell action bar inside the results surface. */
  renderBelowHeading?: (slot: ReactNode) => ReactNode;
  /** Page actions (buttons, export menus). The primary action goes last. */
  children?: ReactNode;
};

/** Title row of a list page: title, status and page actions. See README.md. */
export function ListPageHeader({
  title,
  listTitle = true,
  description,
  titleAside,
  className,
  fallbackCrumbs,
  shellSlotBelow = false,
  renderBelowHeading,
  children,
}: Props) {
  const { slotRef, breadcrumb, hidePageBreadcrumbs } = useSlotBreadcrumb();

  return <>
    <PageHeadingFrame
      className={`list-v2-heading${className ? ` ${className}` : ""}`}
      crumbs={hidePageBreadcrumbs ? undefined : breadcrumb ?? fallbackCrumbs}
      identity={<PageHeadingIdentity className="list-v2-title" listTitle={listTitle} title={title} description={description} aside={titleAside} />}
      actions={<>
        {!shellSlotBelow && !renderBelowHeading && <ActionBarSlot slotRef={slotRef} />}
        <div className="heading-actions">
          <span className="list-v2-export-slot" />
          {children}
        </div>
      </>}
    />
    {renderBelowHeading ? renderBelowHeading(<ActionBarSlot slotRef={slotRef} />) : shellSlotBelow && <ActionBarSlot slotRef={slotRef} />}
  </>;
}
