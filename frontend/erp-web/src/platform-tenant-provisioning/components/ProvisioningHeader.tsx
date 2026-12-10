import { List, Plus } from "lucide-react";

type Props = {
  listMode: boolean;
  nextViewId: string;
  onSwitchView: () => void;
};

export default function ProvisioningHeader({ listMode, nextViewId, onSwitchView }: Props) {
  return (
    <header className="platform-provisioning-heading">
      <div>
        <h1>{listMode ? "Tanımlı firmalar" : "Yeni firma"}</h1>
        <p>{listMode
          ? "Platforma kayıtlı firmaları, hazırlık ve lisans durumlarını görüntüleyin."
          : "Firma bilgilerini girin, kurulum durumunu takip edin."}</p>
      </div>
      <button
        type="button"
        className="platform-provisioning-list-toggle"
        aria-controls={nextViewId}
        onClick={onSwitchView}
      >
        {listMode ? <Plus size={21} aria-hidden="true" /> : <List size={21} aria-hidden="true" />}
        {listMode ? "Yeni firma" : "Tanımlı firmalar"}
      </button>
    </header>
  );
}
