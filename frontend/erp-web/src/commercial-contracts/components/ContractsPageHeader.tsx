import { Download, Plus, RefreshCw } from "lucide-react";
import type { Translate } from "../types";

type Props = {
  /** Number of contracts matching the current filters; undefined while unknown. */
  total: number | undefined;
  canEdit: boolean;
  canExport: boolean;
  tx: Translate;
  onCreate: () => void;
  onRefresh: () => void;
  onExportXlsx: () => void;
  onExportCsv: () => void;
};

export default function ContractsPageHeader({
  total,
  canEdit,
  canExport,
  tx,
  onCreate,
  onRefresh,
  onExportXlsx,
  onExportCsv,
}: Props) {
  return (
    <>
    <div className="page-heading list-v2-heading">
      <div className="list-v2-title">
        <h1 title={tx("Müşteri ve tedarikçi sözleşmelerini firma kapsamında izleyin; durum değişiklikleri geçmişe kaydedilir.")}>{tx("Ticari sözleşmeler")}</h1>
        {total != null && <span className="list-v2-count"><span>{total.toLocaleString("tr-TR")}</span> <span>{tx("kayıt")}</span></span>}
      </div>
    </div>
    <div className="page-shell-bar" role="toolbar" aria-label={tx("İşlemler")}>
      <div className="page-shell-bar-left">
      {canEdit && (
        <button type="button" className="primary" onClick={onCreate}>
          <Plus size={17} aria-hidden="true" /> {tx("Yeni sözleşme")}
        </button>
      )}
      <button type="button" className="secondary" onClick={onRefresh}>
        <RefreshCw size={15} aria-hidden="true" /> {tx("Yenile")}
      </button>
      </div>
      <div className="page-shell-bar-right">
      <button
        type="button"
        className="secondary"
        onClick={onExportXlsx}
        disabled={!canExport}
        title={tx("Listelenen sözleşmeleri XLSX olarak indir")}
      >
        <Download size={15} aria-hidden="true" /> XLSX
      </button>
      <button
        type="button"
        className="secondary"
        onClick={onExportCsv}
        disabled={!canExport}
        title={tx("Listelenen sözleşmeleri CSV olarak indir")}
      >
        <Download size={15} aria-hidden="true" /> CSV
      </button>
      </div>
    </div>
    </>
  );
}
