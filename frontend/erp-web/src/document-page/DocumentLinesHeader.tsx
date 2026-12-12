import { Plus } from "lucide-react";
import "./document-lines-header.css";

/** One row action in a line section, always before and outside its scrollable grid. */
export function DocumentLinesHeader({ title, heading: Heading = "h3", addLabel, disabled, onAdd, shortcut }: {
  title: string;
  heading?: "h2" | "h3";
  addLabel: string;
  disabled: boolean;
  onAdd: () => void;
  shortcut?: boolean;
}) {
  return <div className="nx-document-lines-header">
    {title && <Heading>{title}</Heading>}
    <button type="button" className="secondary nx-document-lines-add" data-line-add-shortcut={shortcut || undefined}
      disabled={disabled} onClick={onAdd}><Plus size={17} aria-hidden="true" /> {addLabel}</button>
  </div>;
}
