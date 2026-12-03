import { RefreshCw } from "lucide-react";
import { localizedText } from "../../locale";
import { ListPageHeader } from "../../list-page/ListPageHeader";
type Props = { loading: boolean; onRefresh: () => void };
export function ModuleMarketplaceHeader({ loading, onRefresh }: Props) {
  return <ListPageHeader title={localizedText("Mod\u00fcl pazaryeri", "Module marketplace")} description={localizedText("Yay\u0131mlanm\u0131\u015f mod\u00fclleri firma eri\u015fim s\u0131n\u0131rlar\u0131 i\u00e7inde y\u00f6netin.", "Manage published modules within company access boundaries.")}>
    <button className="secondary" type="button" onClick={onRefresh} disabled={loading} aria-label={loading ? localizedText("Mod\u00fcl katalo\u011fu yenileniyor", "Refreshing module catalog") : localizedText("Mod\u00fcl katalo\u011funu yenile", "Refresh module catalog")}><RefreshCw size={16} aria-hidden="true" /> {loading ? localizedText("Yenileniyor\u2026", "Refreshing\u2026") : localizedText("Yenile", "Refresh")}</button>
  </ListPageHeader>;
}
