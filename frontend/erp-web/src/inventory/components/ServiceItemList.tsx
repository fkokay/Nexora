import { useEffect, useState } from "react";
import { api } from "../../erpApi";
import type { StockItem } from "../../erp-types";

/** "Hizmet Kartları": stok bakiyesi olmayan hizmet kartlarının süzülmüş listesi (`?kind=Service`). */
export default function ServiceItemList({
  token,
  reloadKey,
  onOpen,
}: {
  token: string;
  reloadKey?: unknown;
  onOpen: (item: StockItem) => void;
}) {
  const [items, setItems] = useState<StockItem[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    setError("");
    void api<{ items: StockItem[] }>("/api/stock/items/?kind=Service&page=1&pageSize=100", token)
      .then((page) => { if (!cancelled) setItems(page.items); })
      .catch((e: Error) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [token, reloadKey]);
  return (
    <section className="service-item-list" aria-label="Hizmet kartları">
      <h3>Hizmet Kartları{items ? ` (${items.length})` : ""}</h3>
      {error && <p role="alert">{error}</p>}
      {items && items.length === 0 && <p>Henüz hizmet kartı yok. “Yeni stok kartı” formunda <b>Hizmet</b> türünü seçin.</p>}
      {items && items.length > 0 && (
        <table>
          <thead><tr><th>Kod</th><th>Ad</th><th>Birim</th><th>Satış fiyatı</th><th>Durum</th></tr></thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} tabIndex={0} onClick={() => onOpen(item)} onKeyDown={(e) => { if (e.key === "Enter") onOpen(item); }}>
                <td>{item.code}</td>
                <td>{item.name}</td>
                <td>{item.unitCode}</td>
                <td>{item.salesListPrice == null ? "—" : `${item.salesListPrice.toLocaleString("tr-TR")} ${item.priceCurrencyCode ?? ""}`}</td>
                <td>{item.isActive ? "Aktif" : "Pasif"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
