import { Boxes, Building2, Factory, Globe, Home, Landmark, LayoutGrid, Package, Settings2, ShieldCheck, ShoppingCart, UsersRound, Warehouse, type LucideIcon } from "lucide-react";

/** ERP rayındaki modül simgeleri (erp-web `shell/railItems.ts` ile aynı lucide simgeleri); bilinmeyen grup genel simge alır. */
const BY_GROUP: Record<string, LucideIcon> = {
  "Platform": Home,
  "Satış & cari": Building2,
  "Stok & Depo": Package,
  "Satış": ShoppingCart,
  "Satın Alma": Boxes,
  "Finans": Landmark,
  "Duran Varlık": Warehouse,
  "Üretim": Factory,
  "İnsan Kaynakları": UsersRound,
  "Dış Ticaret": Globe,
  "Platform Uyarlama": Settings2,
  "Yönetim": ShieldCheck,
};

export const moduleIconOf = (group: string): LucideIcon => BY_GROUP[group] ?? LayoutGrid;
