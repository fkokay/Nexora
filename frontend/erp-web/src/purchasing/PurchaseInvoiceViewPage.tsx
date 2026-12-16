import { useEffect, useState } from "react";
import { api } from "../erpApi";
import type { Warehouse } from "../erp-types";
import { openWorkspacePage, requestClosePage, usePageParams } from "../pageNavigation";
import { PurchaseInvoiceModal } from "../PurchaseInvoiceModal";

export default function PurchaseInvoiceViewPage({ token }: { token: string }) {
  const { id } = usePageParams("purchase-invoice-view");
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void api<Warehouse[]>("/api/warehouses", token, { signal: controller.signal }).then((items) => {
      if (!controller.signal.aborted && Array.isArray(items)) setWarehouses(items);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [token]);
  if (!id) return <p role="status">Görüntülemek için Satınalma Faturaları’ndan bir belge seçin.</p>;
  return <PurchaseInvoiceModal key={id} invoiceId={id} token={token} warehouses={warehouses}
    newCommand={{ run: () => openWorkspacePage({ page: "sales-purchase-invoice-entry", params: {}, replace: false, from: "purchase-invoice-view" }) }}
    onClose={() => requestClosePage("purchase-invoice-view")}
    onChanged={async () => undefined} />;
}