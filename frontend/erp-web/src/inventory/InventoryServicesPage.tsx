import { setPageParams } from "../pageNavigation";
import ServiceItemList from "./components/ServiceItemList";

/** "Hizmet Kartları" menü sayfası: hizmet türündeki stok kartlarının listesi; satır, stok kartı formunu açar. */
export default function InventoryServicesPage({ token, onNavigate }: { token: string; onNavigate: (page: string) => void }) {
  return (
    <div className="panel">
      <button type="button" className="primary" onClick={() => { setPageParams("inventory-stock-create", {}); onNavigate("inventory-stock-create"); }}>Yeni stok kartı</button>
      <ServiceItemList
        token={token}
        onOpen={(item) => {
          setPageParams("inventory-stock-create", { id: item.id });
          onNavigate("inventory-stock-create");
        }}
      />
    </div>
  );
}
