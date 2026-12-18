import { PageHeadingFrame, PageHeadingIdentity } from "../../page-header/PageHeadingFrame";
import { Download, Plus, RefreshCw } from "lucide-react";
import type { Translate } from "../types";

type Props = {

  canEdit: boolean;
  canExport: boolean;
  tx: Translate;
  onCreate: () => void;
  onRefresh: () => void;
  onExportXlsx: () => void;
  onExportCsv: () => void;
};

export default function ContractsPageHeader({

  canEdit,
  canExport,
  tx,
  onCreate,
  onRefresh,
  onExportXlsx,
  onExportCsv,
}: Props) {
  return (
    <PageHeadingFrame
      identity={<PageHeadingIdentity listTitle title={tx("Ticari sözleşmeler")}
        description={tx("Müşteri ve tedarikçi sözleşmelerini firma kapsamında izleyin; durum değişiklikleri geçmişe kaydedilir.")} />}
      actions={<div className="nx-native-heading-toolbar" role="toolbar" aria-label={tx("İşlemler")}>
        {canEdit && <button type="button" className="primary page-shell-action page-shell-action--primary" onClick={onCreate}>
          <Plus size={17} aria-hidden="true" /> {tx("Yeni sözleşme")}
        </button>}
        <button type="button" className="secondary page-shell-action page-shell-action--normal" onClick={onRefresh}>
          <RefreshCw size={15} aria-hidden="true" /> {tx("Yenile")}
        </button>
        <button type="button" className="secondary page-shell-action page-shell-action--normal" onClick={onExportXlsx}
          disabled={!canExport} title={tx("Listelenen sözleşmeleri XLSX olarak indir")}>
          <Download size={15} aria-hidden="true" /> XLSX
        </button>
        <button type="button" className="secondary page-shell-action page-shell-action--normal" onClick={onExportCsv}
          disabled={!canExport} title={tx("Listelenen sözleşmeleri CSV olarak indir")}>
          <Download size={15} aria-hidden="true" /> CSV
        </button>
      </div>}
    />
  );
}
