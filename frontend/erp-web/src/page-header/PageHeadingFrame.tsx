import type { ReactNode } from "react";
import "./page-heading.css";

type FrameProps = {
  crumbs?: ReactNode;
  identity: ReactNode;
  actions?: ReactNode;
  className?: string;
};

/** Shared, presentation-only heading layout. The screen still owns its breadcrumbs and commands. */
export function PageHeadingFrame({ crumbs, identity, actions, className }: FrameProps) {
  return <header className={`nx-page-heading${className ? ` ${className}` : ""}`}>
    {crumbs && <div className="nx-page-heading__crumbs">{crumbs}</div>}
    <div className="nx-page-heading__identity">{identity}</div>
    {actions && <div className="nx-page-heading__actions">{actions}</div>}
  </header>;
}

export function PageHeadingIdentity({ title, description, aside, className, id, accessibleName, listTitle = false }: {
  title: ReactNode; description?: string; aside?: ReactNode; className?: string; id?: string; accessibleName?: string; listTitle?: boolean;
}) {
  return <div className={`nx-page-heading__title${className ? ` ${className}` : ""}`}>
    <h1 className={listTitle ? "nx-list-screen-title" : undefined} id={id} title={description} aria-label={accessibleName}>{title}</h1>
    {aside}
  </div>;
}
