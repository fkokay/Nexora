import type { ReactNode } from "react";

export function SettingsRow({
  label,
  description,
  descriptionId,
  children,
}: {
  label: string;
  description?: string;
  descriptionId?: string;
  children: ReactNode;
}) {
  return (
    <div className="settings-row">
      <div className="settings-row-copy">
        <span>{label}</span>
        {description && <small id={descriptionId}>{description}</small>}
      </div>
      <div className="settings-row-control">{children}</div>
    </div>
  );
}
