import { Copy, ArrowDown, ArrowUp, MoreHorizontal, Trash2 } from "lucide-react";

export type ComponentMenuItem = { key: "copy" | "up" | "down" | "delete"; label: string; disabled?: boolean; title?: string; onClick: () => void };

const ICONS = { copy: Copy, up: ArrowUp, down: ArrowDown, delete: Trash2 } as const;

/** Sağ panel başlığındaki ⋯ menüsü: Kopyala, Yukarı / Aşağı taşı ve en altta kırmızı Sil (taslak 19, bölüm D). */
export function ComponentMenu({ open, onToggle, items }: { open: boolean; onToggle: () => void; items: ComponentMenuItem[] }) {
  return <div className="pd-component-menu-wrap" data-part="component-menu">
    <button type="button" className="pd-icon-button" aria-label="Bileşen eylemleri" aria-haspopup="menu" aria-expanded={open} onClick={onToggle}><MoreHorizontal size={15}/></button>
    {open && <div className="pd-component-menu" role="menu">{items.map((item) => {
      const Icon = ICONS[item.key];
      return <div key={item.key} style={{ display: "contents" }}>
        {item.key === "delete" && <hr/>}
        <button type="button" role="menuitem" className={item.key === "delete" ? "danger" : undefined} disabled={item.disabled} title={item.title} onClick={item.onClick}><Icon size={13}/>{item.label}</button>
      </div>;
    })}</div>}
  </div>;
}
