import type { ReactNode } from "react";
import { ActionBarSlot, useSlotBreadcrumb } from "../action-bar/ActionBarSlot";
import { PageHeadingFrame, PageHeadingIdentity } from "../page-header/PageHeadingFrame";
import "./list-page-v2.css";

type Props = {
  title: string;
  /** Shown as the title's tooltip; the header itself stays one line. */
  description?: string;
  /** Record count shown next to the title; omit or pass null while unknown. */
  count?: number | null;
  /** Small status badges shown alongside the title. */
  titleAside?: ReactNode;
  countLabel?: string;
  className?: string;
  fallbackCrumbs?: ReactNode;
  shellSlotBelow?: boolean;
  /** Page actions (buttons, export menus). The primary action goes last. */
  children?: ReactNode;
};

/** Title row of a list page: title, record count and page actions. See README.md. */
export function ListPageHeader({
  title,
  description,
  count = null,
  titleAside,
  countLabel = "kayıt",
  className,
  fallbackCrumbs,
  shellSlotBelow = false,
  children,
}: Props) {
  const { slotRef, breadcrumb } = useSlotBreadcrumb();
  const countAndStatus = <>
    {count != null && (
      <span className="list-v2-count">
        <span>{count.toLocaleString("tr-TR")}</span> <span>{countLabel}</span>
      </span>
    )}
    {titleAside}
  </>;
  return <>
    <PageHeadingFrame
      className={`list-v2-heading${className ? ` ${className}` : ""}`}
      crumbs={breadcrumb ?? fallbackCrumbs}
      identity={<PageHeadingIdentity className="list-v2-title" title={title} description={description} aside={countAndStatus} />}
      actions={<>
        {!shellSlotBelow && <ActionBarSlot slotRef={slotRef} />}
        <div className="heading-actions">
          <span className="list-v2-export-slot" />
          {children}
        </div>
      </>}
    />
    {shellSlotBelow && <ActionBarSlot slotRef={slotRef} />}
  </>;
}
