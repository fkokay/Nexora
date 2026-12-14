import type { ReactNode } from "react";
import { ListPageHeader } from "../../list-page/ListPageHeader";

type Props = {
  title: string;
  description: string;
  /** Operational context alongside the title, e.g. active daily work-center capacity. */
  titleAside?: ReactNode;
  /** Muted figures on the right of the title row (material planning: recipes, work centers, warehouses). */
  meta?: ReactNode;
};

/**
 * Title row of the Üretim list screens (list-v2): title, operational context and the action bar slot under it. Create,
 * refresh and plan history live on the action bar (Yeni F2, Yenile F5, İşlemler).
 */
export default function ManufacturingPageHeader({ title, description, titleAside, meta }: Props) {
  return (
    <ListPageHeader title={title} description={description} titleAside={titleAside && <span className="mfg-heading-meta">{titleAside}</span>}>
      {meta && <span className="mfg-heading-meta">{meta}</span>}
    </ListPageHeader>
  );
}
